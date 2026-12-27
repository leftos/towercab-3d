<#
.SYNOPSIS
    Puts an environment variable back to its earlier value (pack-macos.ps1).
#>

# Value is untyped, since a [string] parameter would turn $null, a variable that was not set, into ''.
# SetEnvironmentVariable called from PowerShell turns it into '' as well, so the variable is removed here.
function Restore-EnvironmentVariable([string] $Name, $Value) {
    if ($null -eq $Value) { Remove-Item -LiteralPath "Env:$Name" -ErrorAction SilentlyContinue }
    else { [Environment]::SetEnvironmentVariable($Name, $Value) }
}
