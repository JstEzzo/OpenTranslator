# Walking speed with Ctrl for Unity Mono games (see installSpeed.js).
# Reads the assembly, sends the player's movement calls through
# OpenTranslatorSpeed.dll (compiled here against the game's own DLLs) and
# writes both to -OutputDir. It never writes to the game.
param(
    [Parameter(Mandatory=$true)][string]$AssemblyPath,
    [string]$OutputDir = ""
)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
function Finish($value) { $value | ConvertTo-Json -Compress -Depth 4; exit 0 }

$resources = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "..\..\..\resources\unity"
[System.Reflection.Assembly]::LoadFrom((Resolve-Path (Join-Path $resources "Mono.Cecil.dll"))) | Out-Null
$managed = Split-Path -Parent $AssemblyPath

function Read-Definition([string]$file, [string[]]$folders) {
    $resolver = New-Object Mono.Cecil.DefaultAssemblyResolver
    foreach ($folder in $folders) { $resolver.AddSearchDirectory($folder) }
    $settings = New-Object Mono.Cecil.ReaderParameters
    $settings.AssemblyResolver = $resolver
    $stream = New-Object System.IO.MemoryStream(,[System.IO.File]::ReadAllBytes($file))
    return [Mono.Cecil.AssemblyDefinition]::ReadAssembly($stream, $settings)
}
function All-Types($types) { foreach ($type in $types) { $type; if ($type.HasNestedTypes) { All-Types $type.NestedTypes } } }
function Owner($type) { while ($type.DeclaringType) { $type = $type.DeclaringType }; return $type.FullName }

$assembly = Read-Definition $AssemblyPath @($managed)
$player = 'Player|Protagonist|Hero(?!in)|MainChar'
$sites = @(); $users = @{}
foreach ($type in @(All-Types $assembly.MainModule.Types)) {
    foreach ($method in $type.Methods) {
        if (-not $method.HasBody) { continue }
        foreach ($instruction in $method.Body.Instructions) {
            $called = $instruction.Operand -as [Mono.Cecil.MethodReference]
            if (-not $called) { continue }
            $on = $called.DeclaringType.FullName
            if (-not $users.ContainsKey($on)) { $users[$on] = New-Object 'System.Collections.Generic.HashSet[string]' }
            $users[$on].Add((Owner $type)) | Out-Null
            $moves = ($called.Name -eq 'MovePosition' -and $called.Parameters.Count -eq 1 -and $on -in 'UnityEngine.Rigidbody2D', 'UnityEngine.Rigidbody') -or
                     ($called.Name -eq 'Move' -and $on -eq 'UnityEngine.CharacterController')
            if ($moves -and (Owner $type) -notmatch '(^|\.)(Demo|Demos|Example|Examples|Sample|Samples)\.') {
                $sites += [pscustomobject]@{ Type = $type; Method = $method; Instruction = $instruction; On = $on; Owner = (Owner $type) }
            }
        }
    }
}
# Several classes move things: keep the player's, by its name or by who uses it.
$owners = @($sites | ForEach-Object { $_.Owner } | Select-Object -Unique)
if ($owners.Count -gt 1) {
    $sites = @($sites | Where-Object { $_.Owner -match $player -or ($users[$_.Owner] -and @($users[$_.Owner] | Where-Object { $_ -match $player }).Count) })
}
if (-not $sites.Count) { Finish @{ ok = $false; status = 'NO_PLAYER_MOVEMENT'; candidates = $owners } }
$names = @($sites | ForEach-Object { "$($_.Type.FullName)::$($_.Method.Name)" })
if (-not $OutputDir) { Finish @{ ok = $true; sites = $names } }

# The helper, with only the modules this game's movement needs.
$kinds = @($sites | ForEach-Object { $_.On } | Select-Object -Unique)
$defines = @(); $references = @('mscorlib.dll', 'netstandard.dll', 'UnityEngine.dll', 'UnityEngine.CoreModule.dll')
if ($kinds -contains 'UnityEngine.Rigidbody2D') { $defines += 'OT_2D'; $references += 'UnityEngine.Physics2DModule.dll' }
if ($kinds -contains 'UnityEngine.Rigidbody' -or $kinds -contains 'UnityEngine.CharacterController') { $defines += 'OT_3D'; $references += 'UnityEngine.PhysicsModule.dll' }
$compiler = @("Framework64", "Framework") | ForEach-Object { Join-Path $env:WINDIR "Microsoft.NET\$_\v4.0.30319\csc.exe" } | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $compiler) { Finish @{ ok = $false; status = 'NO_COMPILER' } }
$helper = Join-Path $OutputDir 'OpenTranslatorSpeed.dll'
$options = @('/nologo', '/noconfig', '/nostdlib', '/optimize', '/nowarn:1701,1702', '/target:library', "/define:$($defines -join ';')", "/out:$helper")
foreach ($name in $references) { $file = Join-Path $managed $name; if (Test-Path $file) { $options += "/r:$file" } }
$said = & $compiler $options (Resolve-Path (Join-Path $resources 'OpenTranslatorSpeed.cs')).Path 2>&1
if ($LASTEXITCODE -ne 0) { Finish @{ ok = $false; status = 'COMPILE_FAILED'; error = (($said | Select-Object -First 3) -join ' ') } }

$speed = (Read-Definition $helper @($managed)).MainModule.GetType('OpenTranslatorSpeed')
foreach ($site in $sites) {
    $name = ([Mono.Cecil.MethodReference]$site.Instruction.Operand).Name
    $target = $speed.Methods | Where-Object { $_.Name -eq $name -and $_.Parameters[0].ParameterType.FullName -eq $site.On } | Select-Object -First 1
    if (-not $target) { throw "No helper for $($site.On).$name" }
    $site.Instruction.OpCode = [Mono.Cecil.Cil.OpCodes]::Call
    $site.Instruction.Operand = $assembly.MainModule.Import($target)
}
$written = Join-Path $OutputDir (Split-Path -Leaf $AssemblyPath)
$assembly.Write($written)

# Read it back: an unresolved helper would stop the character.
$check = Read-Definition $written @($OutputDir, $managed)
$found = 0
foreach ($type in @(All-Types $check.MainModule.Types)) {
    foreach ($method in $type.Methods) {
        if (-not $method.HasBody) { continue }
        foreach ($instruction in $method.Body.Instructions) {
            $called = $instruction.Operand -as [Mono.Cecil.MethodReference]
            if ($called -and $called.DeclaringType.FullName -eq 'OpenTranslatorSpeed') {
                if (-not $called.Resolve()) { throw 'The speed helper does not resolve' }
                $found++
            }
        }
    }
}
if ($found -ne $sites.Count) { throw "Expected $($sites.Count) movement calls, found $found" }
Finish @{ ok = $true; sites = $names; patched = $found }
