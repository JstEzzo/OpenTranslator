$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class OpenTWindow {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, uint flags);
}
'@
$target = Get-Process -Id ([int]$env:OPENT_WINDOW_PID)
$expected = [DateTimeOffset]::Parse($env:OPENT_WINDOW_START).UtcDateTime
if ($target.Path -ne $env:OPENT_WINDOW_EXE -or [Math]::Abs(($target.StartTime.ToUniversalTime()-$expected).TotalMilliseconds) -gt 1) {
  throw 'Unexpected process identity.'
}
$window = $target.MainWindowHandle
if (!$window -or [OpenTWindow]::IsIconic($window)) { throw 'No visible main game window.' }
[uint32]$owner = 0
[void][OpenTWindow]::GetWindowThreadProcessId($window,[ref]$owner)
if ($owner -ne $target.Id) { throw 'Window ownership changed.' }
$rect = New-Object 'OpenTWindow+Rect'
$clientOnly = $env:OPENT_WINDOW_CLIENT_ONLY -eq '1'
$bounds = if ($clientOnly) { [OpenTWindow]::GetClientRect($window,[ref]$rect) } else { [OpenTWindow]::GetWindowRect($window,[ref]$rect) }
if (!$bounds) { throw 'Window bounds unavailable.' }
$flags = if ($clientOnly) { 3 } else { 2 }
$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top
if ($width -lt 1 -or $height -lt 1 -or ($width * [long]$height) -gt 16777216) { throw 'Invalid window size.' }
$image = New-Object System.Drawing.Bitmap($width,$height)
try {
  $graphics = [Drawing.Graphics]::FromImage($image)
  try {
    $dc = $graphics.GetHdc()
    try { $ok = [OpenTWindow]::PrintWindow($window,$dc,$flags) }
    finally { $graphics.ReleaseHdc($dc) }
  } finally { $graphics.Dispose() }
  [void][OpenTWindow]::GetWindowThreadProcessId($window,[ref]$owner)
  if (!$ok -or $target.HasExited -or $owner -ne $target.Id) { throw 'Window capture unavailable.' }
  $file = [IO.File]::Open($env:OPENT_WINDOW_PNG,[IO.FileMode]::CreateNew)
  try { $image.Save($file,[Drawing.Imaging.ImageFormat]::Png) } finally { $file.Dispose() }
  @{ width=$width; height=$height; window=$window.ToInt64().ToString(); method='PrintWindow' } | ConvertTo-Json -Compress
} finally { $image.Dispose() }
