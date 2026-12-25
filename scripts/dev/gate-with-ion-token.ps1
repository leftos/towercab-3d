#requires -Version 7.3

<#
.SYNOPSIS
Runs a command through tools/gate.ps1 with the dev settings file's Cesium ion token forwarded to it as TC3D_ION_TOKEN.

.DESCRIPTION
Start it as `pwsh -NoProfile -File <this script> ...`; any other start (an open PowerShell session, a bare script path
without -File, another script calling it) is refused at once with exit 1 and the usage line, before the settings file is
read. It reads this PC's desktop dev settings file (TC3D_SETTINGS_FILE when set and not blank, else
%APPDATA%\com.towercab.viewer.dev\global-settings.json), puts its cesiumIonToken into the TC3D_ION_TOKEN variable of
this process only (removed again before the launcher exits), and hands every argument it was given to the gate:

    pwsh -NoProfile -File <repo>/tools/gate.ps1 run --env TC3D_ION_TOKEN <arguments...>

The owner's conditions: the gate is given a bare `--env NAME`, never `NAME=value`; the token is never stored in a file
under `.tmp/routed/` or anywhere the run writes; and it is never printed. The launcher exits with the gate's status,
Ctrl+C included.

Usage: pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log <log> --timeout <n> --slot heavy -- <command...>

A missing file, a file that is not JSON or a file with no token stops with exit 1 and one fixed line naming the file's
path. The file's text is never quoted, since a JSON parser's message quotes it and its first field is the token.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

$usage = 'usage: pwsh -NoProfile -File scripts/dev/gate-with-ion-token.ps1 --log <log> --timeout <n> --slot heavy -- <command...>'

# The words this call was given, read from the process argv after this script's own file argument when pwsh was started
# with -File and this script, so a -name:value word and a -- reach the gate whole; $null for any other start, which this
# launcher refuses.
function Get-RawWord {
    $argv = [Environment]::GetCommandLineArgs()
    $mine = [System.IO.Path]::GetFullPath($PSCommandPath)
    for ($at = 1; $at -lt $argv.Count; $at++) {
        if ([string]$argv[$at] -notmatch '^[-/]f(i(le?)?)?$' -or $at + 1 -ge $argv.Count) { continue }
        $full = $null
        try { $full = [System.IO.Path]::GetFullPath([string]$argv[$at + 1], [Environment]::CurrentDirectory) }
        catch { $full = $null }
        if ($full -and [string]::Equals($full, $mine, [System.StringComparison]::OrdinalIgnoreCase)) {
            return @{ Words = @($argv | Select-Object -Skip ($at + 2)) }
        }
    }
    return $null
}

# The settings file this launcher reads: TC3D_SETTINGS_FILE when set and not blank, else the desktop dev build's
# file in the roaming app data folder.
function Get-SettingsPath {
    if ($env:TC3D_SETTINGS_FILE) { return [System.IO.Path]::GetFullPath($env:TC3D_SETTINGS_FILE) }
    $appData = if ($env:APPDATA) { $env:APPDATA } else { [Environment]::GetFolderPath('ApplicationData') }
    return Join-Path $appData 'com.towercab.viewer.dev\global-settings.json'
}

# The trimmed cesiumIonToken string the settings file at $Path holds, or $null when the file cannot be read, is not
# a JSON object or holds no non-blank string there. Errors are dropped on purpose: a JSON parser's message quotes the
# file's text, whose first field is the token.
function Get-FileIonToken {
    param([string]$Path)
    try {
        $stored = [System.IO.File]::ReadAllText($Path) | ConvertFrom-Json -ErrorAction Stop
    }
    catch { return $null }
    if ($stored -isnot [System.Management.Automation.PSCustomObject]) { return $null }
    $property = $stored.PSObject.Properties['cesiumIonToken']
    if ($null -eq $property -or $property.Value -isnot [string]) { return $null }
    $token = $property.Value.Trim()
    if ($token -eq '') { return $null }
    return $token
}

# A Ctrl+C handler that cancels the break for this process, compiled from an expression tree as tools/gate.ps1 does:
# Ctrl+C runs it on a thread with no runspace, where a script block cannot run and takes pwsh down.
function New-BreakIgnorer {
    [Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSUseShouldProcessForStateChangingFunctions', '',
        Justification = 'It builds a handler and changes no state; the caller registers it.')]
    param()
    $breakArgs = [System.Linq.Expressions.Expression]::Parameter([ConsoleCancelEventArgs], 'e')
    $source = [System.Linq.Expressions.Expression]::Parameter([object], 'sender')
    $cancel = [System.Linq.Expressions.Expression]::Assign(
        [System.Linq.Expressions.Expression]::Property($breakArgs, 'Cancel'), [System.Linq.Expressions.Expression]::Constant($true))
    $parameters = [System.Linq.Expressions.ParameterExpression[]]@($source, $breakArgs)
    return [System.Linq.Expressions.Expression]::Lambda[ConsoleCancelEventHandler]($cancel, $parameters).Compile()
}

$call = Get-RawWord
if ($null -eq $call) {
    [Console]::Error.WriteLine($usage)
    exit 1
}
$words = @($call.Words)
$settingsPath = Get-SettingsPath
$token = Get-FileIonToken -Path $settingsPath
if ($null -eq $token) {
    [Console]::Error.WriteLine("gate-with-ion-token: could not read a Cesium ion token from $settingsPath")
    exit 1
}
$gate = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tools\gate.ps1'
$savedToken = [Environment]::GetEnvironmentVariable('TC3D_ION_TOKEN')
$env:TC3D_ION_TOKEN = $token
$ignoreBreak = New-BreakIgnorer
[Console]::add_CancelKeyPress($ignoreBreak)
$PSNativeCommandArgumentPassing = 'Standard'
try {
    & pwsh -NoProfile -File $gate run --env TC3D_ION_TOKEN @words
    $status = $LASTEXITCODE
}
finally {
    [Console]::remove_CancelKeyPress($ignoreBreak)
    [Environment]::SetEnvironmentVariable('TC3D_ION_TOKEN', $savedToken)
}
exit $status
