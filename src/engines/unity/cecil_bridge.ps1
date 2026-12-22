param(
    [Parameter(Mandatory=$true)][string]$AssemblyPath,
    [Parameter(Mandatory=$true)][string]$Mode, # "extract" or "inject"
    [string]$OutputFile = "",
    [string]$PayloadFile = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$cecilPath = Join-Path $scriptDir "..\..\..\resources\unity\Mono.Cecil.dll"
$cecilRocksPath = Join-Path $scriptDir "..\..\..\resources\unity\Mono.Cecil.Rocks.dll"

if (-not (Test-Path $cecilPath)) {
    Write-Error "Mono.Cecil.dll not found at $cecilPath"
    exit 1
}

[System.Reflection.Assembly]::LoadFrom($cecilPath) | Out-Null
if (Test-Path $cecilRocksPath) {
    [System.Reflection.Assembly]::LoadFrom($cecilRocksPath) | Out-Null
}

$readerParams = New-Object Mono.Cecil.ReaderParameters
$resolver = New-Object Mono.Cecil.DefaultAssemblyResolver
$asmDir = Split-Path -Parent $AssemblyPath
$resolver.AddSearchDirectory($asmDir)
$readerParams.AssemblyResolver = $resolver

$assemblyBytes = [System.IO.File]::ReadAllBytes($AssemblyPath)
$assemblyStream = New-Object System.IO.MemoryStream(,$assemblyBytes)
$asmDef = [Mono.Cecil.AssemblyDefinition]::ReadAssembly($assemblyStream, $readerParams)
Add-Type -TypeDefinition ([System.IO.File]::ReadAllText((Join-Path $scriptDir "ManagedTextFlow.cs"))) -ReferencedAssemblies @($cecilPath, "System.Core")
$visible = [ManagedTextFlow]::Find($asmDef)
$allTypes = @($asmDef.Modules | ForEach-Object { [ManagedTextFlow]::Types($_.Types) })
$methodIds = @{}
function LiteralId($method, $index) {
    $key = $method.Module.Name + "|" + $method.FullName
    if (-not $methodIds.ContainsKey($key)) {
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            $digest = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($key))
            $methodIds[$key] = [BitConverter]::ToString($digest).Replace("-", "").ToLowerInvariant()
        } finally { $sha.Dispose() }
    }
    return "unity_mono_$($methodIds[$key])_i$index"
}

function IsTranslatableText([string]$s) {
    if ([string]::IsNullOrWhiteSpace($s)) { return $false }
    $t = $s.Trim()
    if ($t.Length -lt 2 -or $t.Length -gt 3000) { return $false }
    
    # Filter identifiers starting with underscore, symbol, or punctuation
    if ($t.StartsWith("_") -or $t.StartsWith("{") -or $t.StartsWith("[") -or $t.StartsWith("/*") -or $t.StartsWith("//") -or $t.StartsWith("<") -or $t.StartsWith("#") -or $t.StartsWith("$") -or $t.StartsWith("@")) {
        return $false
    }
    
    # Filter technical keywords
    $techWords = @("com.unity.", "UnityEngine", "System.", "PublicKeyToken", "Version=0.", "Assembly", "guid:", "m_Script:", "--- !u!", "http://", "https://")
    foreach ($tw in $techWords) {
        if ($t.Contains($tw)) { return $false }
    }
    
    # Filter file extensions
    if ($t.EndsWith(".png") -or $t.EndsWith(".jpg") -or $t.EndsWith(".wav") -or $t.EndsWith(".mp3") -or $t.EndsWith(".ogg") -or $t.EndsWith(".shader") -or $t.EndsWith(".dll") -or $t.EndsWith(".mat") -or $t.EndsWith(".asset")) {
        return $false
    }
    
    # Check if contains CJK characters
    $hasCjk = $false
    $hasLetter = $false
    foreach ($ch in $t.ToCharArray()) {
        $code = [int]$ch
        if ($code -ge 0x3000 -and $code -le 0x9fff) {
            $hasCjk = $true
            break
        }
        if ([char]::IsLetter($ch)) {
            $hasLetter = $true
        }
    }
    
    if ($hasCjk) { return $true }
    if (-not $hasLetter) { return $false }
    
    # For Latin / ASCII text:
    # Must have either spaces or punctuation to be user-facing text, OR be in the allowed UI words list
    if (-not ($t.Contains(" ") -or $t.Contains("!") -or $t.Contains("?") -or $t.Contains(":") -or $t.Contains(".") -or $t.Contains(","))) {
        if ($t -match "^[A-Za-z0-9_]+$") {
            $allowedUIWords = @("Start", "Exit", "Quit", "Options", "Settings", "Save", "Load", "Continue", "Retry", "Back", "Next", "Cancel", "Confirm", "Yes", "No", "Play", "Pause", "Menu", "Help", "Inventory", "Status", "Items", "Map", "Config", "Sound", "Music")
            if ($allowedUIWords -contains $t) { return $true }
            return $false
        }
    }
    
    return $true
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if ($Mode -eq "extract") {
    $items = [System.Collections.ArrayList]::new()
    foreach ($type in $allTypes) {
        foreach ($method in $type.Methods) {
            if (-not $method.HasBody) { continue }
            foreach ($index in $visible[$method.FullName]) {
                $instruction = $method.Body.Instructions[$index]
                $value = [string]$instruction.Operand
                if ($instruction.OpCode.Name -ne "ldstr" -or -not (IsTranslatableText $value)) { continue }
                [void]$items.Add([ordered]@{
                    id = (LiteralId $method $index)
                    typeName = $type.FullName
                    methodName = $method.Name
                    methodFullName = $method.FullName
                    assemblyMvid = $method.Module.Mvid.ToString()
                    instructionIndex = $index
                    original = $value
                    clean = $value
                    format = "managed_ldstr"
                    engine = "unity"
                })
            }
        }
    }
    $result = [ordered]@{ success = $true; count = $items.Count; texts = $items; displayFields = @([ManagedTextFlow]::ShownFields($asmDef)); keyFields = @([ManagedTextFlow]::KeyFields($asmDef)) }
    $json = ConvertTo-Json $result -Depth 10 -Compress
    if ($OutputFile) { [System.IO.File]::WriteAllText($OutputFile, $json, $utf8NoBom) }
    else { Write-Output $json }
    exit 0
}

if ($Mode -eq "inject") {
    $ErrorActionPreference = "Stop"
    if (-not (Test-Path -LiteralPath $PayloadFile)) { throw "Payload file not found" }
    if ($asmDef.Name.HasPublicKey) { throw "Signed Unity assemblies require a compatible signing workflow" }
    $payload = ConvertFrom-Json ([System.IO.File]::ReadAllText($PayloadFile))
    $edits = @{}
    foreach ($item in $payload.items) {
        if (-not $item.id -or $edits.ContainsKey($item.id) -or
            [string]::IsNullOrWhiteSpace($item.translation) -or $item.translation.Contains([char]0)) {
            throw "Invalid or duplicate Unity managed translation"
        }
        $edits[$item.id] = $item
    }
    $instructions = @{}
    $patched = 0
    foreach ($type in $allTypes) {
        foreach ($method in $type.Methods) {
            if (-not $method.HasBody) { continue }
            for ($index = 0; $index -lt $method.Body.Instructions.Count; $index++) {
                $instruction = $method.Body.Instructions[$index]
                $id = LiteralId $method $index
                if ($edits.ContainsKey($id)) {
                    $item = $edits[$id]
                    if ($instruction.OpCode.Name -ne "ldstr" -or
                        -not $visible[$method.FullName].Contains($index) -or
                        [string]$instruction.Operand -cne $item.original -or
                        $method.FullName -cne $item.methodFullName -or
                        $method.Module.Mvid.ToString() -cne $item.assemblyMvid) {
                        throw "Unity managed source or display context changed"
                    }
                    $instruction.Operand = [string]$item.translation
                    $patched++
                }
                $instructions[$id] = @($instruction.OpCode.Name, [string]$instruction.Operand)
            }
        }
    }
    if ($patched -ne $edits.Count) { throw "Some Unity managed translation positions were not found" }
    $target = if ($OutputFile) { [IO.Path]::GetFullPath($OutputFile) } else { [IO.Path]::GetFullPath($AssemblyPath) }
    $temporary = Join-Path (Split-Path -Parent $target) (".opent-managed-" + [guid]::NewGuid().ToString("N") + ".dll")
    try {
        $asmDef.Write($temporary)
        $verifyBytes = [System.IO.File]::ReadAllBytes($temporary)
        $verifyStream = New-Object System.IO.MemoryStream(,$verifyBytes)
        $verified = [Mono.Cecil.AssemblyDefinition]::ReadAssembly($verifyStream, $readerParams)
        $checked = 0
        foreach ($module in $verified.Modules) {
            foreach ($type in [ManagedTextFlow]::Types($module.Types)) {
                foreach ($method in $type.Methods) {
                    if (-not $method.HasBody) { continue }
                    for ($index = 0; $index -lt $method.Body.Instructions.Count; $index++) {
                        $id = LiteralId $method $index
                        $instruction = $method.Body.Instructions[$index]
                        $expected = $instructions[$id]
                        if (-not $expected -or $expected[0] -cne $instruction.OpCode.Name -or
                            $expected[1] -cne [string]$instruction.Operand) {
                            throw "Unity managed instruction verification failed at $id ($($expected[0]) / $($instruction.OpCode.Name))"
                        }
                        $checked++
                    }
                }
            }
        }
        if ($checked -ne $instructions.Count) { throw "Unity managed instruction count changed" }
        $currentBytes = [IO.File]::ReadAllBytes($AssemblyPath)
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            if ([Convert]::ToBase64String($sha.ComputeHash($currentBytes)) -cne
                [Convert]::ToBase64String($sha.ComputeHash($assemblyBytes))) {
                throw "Unity assembly changed during application"
            }
        } finally { $sha.Dispose() }
        if ([IO.File]::Exists($target)) {
            $replaced = $target + ".opent-replaced-" + [guid]::NewGuid().ToString("N")
            [IO.File]::Replace($temporary, $target, $replaced)
            Remove-Item -LiteralPath $replaced
        }
        else { [IO.File]::Move($temporary, $target) }
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
        $assemblyStream.Dispose()
    }
    Write-Output (ConvertTo-Json ([ordered]@{ success=$true; patchedCount=$patched; targetFile=$target }))
    exit 0
}
