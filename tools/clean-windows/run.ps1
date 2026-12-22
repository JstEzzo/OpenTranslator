# Tests a portable package in Windows Sandbox (needs that Windows feature).
#   node tools/package_release.js --output <new folder>
#   pwsh tools/clean-windows/run.ps1 -Package <new folder> -Result <empty folder>
param([Parameter(Mandatory)][string]$Package, [Parameter(Mandatory)][string]$Result)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path "$env:SystemRoot\System32\WindowsSandbox.exe")) { throw 'Windows Sandbox is not enabled on this computer.' }
$Package = (Resolve-Path $Package).Path
New-Item -ItemType Directory -Force $Result | Out-Null; $Result = (Resolve-Path $Result).Path
$e = { param($v) [Security.SecurityElement]::Escape($v) }
$config = Join-Path $Result 'clean-windows.wsb'
@"
<Configuration>
  <Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection>
  <MappedFolders>
    <MappedFolder><HostFolder>$(& $e $Package)</HostFolder><SandboxFolder>C:\Package</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$(& $e $PSScriptRoot)</HostFolder><SandboxFolder>C:\Kit</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$(& $e $Result)</HostFolder><SandboxFolder>C:\Result</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand><Command>powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\Kit\inside.ps1</Command></LogonCommand>
</Configuration>
"@ | Set-Content $config -Encoding utf8
Start-Process "$env:SystemRoot\System32\WindowsSandbox.exe" -ArgumentList "`"$config`""
"Sandbox started. The result is written to $Result\report.json (finished = true at the end)."
