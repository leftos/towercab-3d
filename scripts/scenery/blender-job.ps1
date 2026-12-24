#Requires -Version 7.0

<#
.SYNOPSIS
    Runs one headless Blender job for a scenery model, here or on the gate's builder.

.DESCRIPTION
    The first word is the Blender Python script to run, as a path relative to the repo root; every later word is
    forwarded to the script after Blender's --, unchanged.

.EXAMPLE
    pwsh -NoProfile -File scripts/scenery/blender-job.ps1 scripts/scenery/ksfo/tower.py --out .tmp/scenery/ksfo --views all
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# No param block: under pwsh -File a --name word binds to any parameter it prefixes (--out to -OutVariable), so every
# word is read from $args.
if ($args.Count -eq 0) {
    throw ('blender-job.ps1 takes <script> [script words...]; the gate runs it as ' +
        'pwsh -NoProfile -File scripts/scenery/blender-job.ps1 <script> ...')
}
$scriptPath = $args[0]
$scriptArgs = if ($args.Count -le 1) { @() } else { @($args[1..($args.Count - 1)]) }

# The runner sits two folders below the repo root: scenery, scripts.
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)

if (-not (Test-Path -LiteralPath $scriptPath -PathType Leaf)) {
    throw "no Blender script at $scriptPath (a path relative to the repo root)"
}

$blender = $env:BLENDER_EXE
if (-not $blender) {
    $blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
}
# MachineName, not COMPUTERNAME, which macOS does not set.
if (-not (Test-Path -LiteralPath $blender -PathType Leaf)) {
    throw "no Blender executable at ${blender} on $([System.Environment]::MachineName)"
}

# One array splatted into the native call, so the -- reaches Blender and its Python rather than this parser.
$words = @('--background', '--factory-startup', '--python-exit-code', '1', '--python', $scriptPath, '--') + $scriptArgs
& $blender @words
exit $LASTEXITCODE
