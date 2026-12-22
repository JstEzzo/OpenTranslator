# Runs inside Windows Sandbox (a clean Windows, thrown away when closed).
$out = 'C:\Result'; $report = [ordered]@{}
function Save { $report | ConvertTo-Json -Depth 5 | Set-Content "$out\report.json" -Encoding utf8 }
$report.windows = (Get-CimInstance Win32_OperatingSystem).Caption + ' ' + [Environment]::OSVersion.Version
$report.python = [bool](Get-Command python -ErrorAction SilentlyContinue | Where-Object { $_.Source -notlike '*WindowsApps*' })
$report.node = [bool](Get-Command node -ErrorAction SilentlyContinue)
$report.browsers = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" | Where-Object { Test-Path $_ })
$report.defaultBrowser = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice' -ErrorAction SilentlyContinue).ProgId
Save
Copy-Item 'C:\Package' 'C:\Test\OpenTranslator' -Recurse
Copy-Item 'C:\Kit\probe.js' 'C:\Test\probe.js'
Set-Location 'C:\Test\OpenTranslator'
$smoke = Start-Process '.\OpenTranslator.exe' '--smoke-test' -PassThru -RedirectStandardOutput "$out\smoke.txt"
$null = $smoke.Handle # without this ExitCode stays empty
if ($smoke.WaitForExit(120000)) { $report.smokeExit = $smoke.ExitCode } else { $report.smokeExit = 'timeout'; $smoke.Kill() }
Save
& '.\bin\node.exe' 'C:\Test\probe.js' 'C:\Test\OpenTranslator' "$out\probe.json" *> "$out\probe.txt"
$report.probeExit = $LASTEXITCODE; Save
Start-Process '.\OpenTranslator.exe'
for ($i = 0; $i -lt 60; $i++) { Start-Sleep 1; try { $h = Invoke-RestMethod 'http://127.0.0.1:8080/api/health' -TimeoutSec 2; $report.appHealth = 'answered after ' + $i + ' s'; break } catch { $report.appHealth = $_.Exception.Message } }
Save
Start-Sleep 12
$report.windowTitles = @(Get-Process | Where-Object MainWindowTitle | ForEach-Object { $_.ProcessName + ': ' + $_.MainWindowTitle })
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
[Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size); $bmp.Save("$out\screen.png")
$report.finished = $true; Save
