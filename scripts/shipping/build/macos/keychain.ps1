<#
.SYNOPSIS
    The temporary signing keychain of scripts/shipping/build/macos/pack-macos.ps1, which dot-sources
    this file: made, added to the user's keychain search list, and taken out again.

.DESCRIPTION
    A signing run first clears what a killed run left behind, then adds its own keychain first in
    the user search list, dropping any entry that lies in another towercab-3d-pack-* folder. Signed
    runs exclude one another through the gate's mac-signing lock, so such an entry is always stale;
    every other entry stays, even one whose file cannot be found. At the end the run removes its own
    entry alone. The cleanup only warns: a failure there never replaces the error that ended the run.

    Every secret reaches `security` on its standard input, never on a command line, where any
    process on the Mac could read it.

    ConvertTo-SecurityLine, Test-PackEntry, Get-KeychainListWithOurs and Get-KeychainListWithoutOurs
    work on plain values (keychain.tests.ps1, beside this file); the others run only on a Mac.
#>

# Every list is an array, even of one keychain: a lone string splatted into `security list-keychains -s`
# would pass each character as a keychain path and wreck the user's search list.

$signingKeychainName = 'signing.keychain-db'
$certificateName = 'application.p12'
$notaryKeyName = 'notary-key.p8'

# Whether a search list entry lies in the work folder of a pack-macos.ps1 run.
function Test-PackEntry([string] $Entry) {
    return $Entry -cmatch '/towercab-3d-pack-[^/]+/[^/]+$'
}

# Ours first, then each entry of Current outside a run's work folder, in its order; the rest are Pruned.
function Get-KeychainListWithOurs {
    [Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSUseSingularNouns', '', Justification = "'Ours' names our keychain, one entry")]
    param([string[]] $Current, [string] $Ours)
    $list = [Collections.Generic.List[string]]::new()
    $pruned = [Collections.Generic.List[string]]::new()
    $list.Add($Ours)
    foreach ($entry in $Current) {
        if ($entry -eq $Ours) { continue }
        if (Test-PackEntry $entry) { $pruned.Add($entry) } else { $list.Add($entry) }
    }
    return @{ List = [string[]] $list.ToArray(); Pruned = [string[]] $pruned.ToArray() }
}

# Current less every entry equal to Ours, in its order.
function Get-KeychainListWithoutOurs {
    [Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSUseSingularNouns', '', Justification = "'Ours' names our keychain, one entry")]
    param([string[]] $Current, [string] $Ours)
    $kept = [Collections.Generic.List[string]]::new()
    foreach ($entry in $Current) {
        if ($entry -ne $Ours) { $kept.Add($entry) }
    }
    return , ([string[]] $kept.ToArray())
}

function Assert-SecurityExit([string] $What) {
    if ($LASTEXITCODE -ne 0) { throw "security $What failed (exit $LASTEXITCODE)" }
}

# A command line as `security -i` reads it: within double quotes a backslash escapes the next character.
function ConvertTo-SecurityLine([string[]] $Arguments) {
    $quoted = foreach ($argument in $Arguments) {
        if ($argument -match '[\r\n\0]') { throw "an argument of security $($Arguments[0]) holds a line break, which security -i cannot read" }
        '"' + $argument.Replace('\', '\\').Replace('"', '\"') + '"'
    }
    return $quoted -join ' '
}

# One `security` command read from standard input, for a command that takes a secret. One command a
# call: `security -i` exits with the status of its last line alone, so an earlier failure would be lost.
function Invoke-SecurityInput([string[]] $Arguments) {
    ConvertTo-SecurityLine $Arguments | security -i | Out-Null
    Assert-SecurityExit $Arguments[0]
}

function Initialize-PrivateFolder([string] $Path) {
    $mode = [IO.UnixFileMode] 'UserRead, UserWrite, UserExecute'
    [IO.Directory]::CreateDirectory($Path, $mode) | Out-Null
    [IO.File]::SetUnixFileMode($Path, $mode)
}

function Write-PrivateFile([string] $Path, [byte[]] $Bytes) {
    $mode = [IO.UnixFileMode] 'UserRead, UserWrite'
    $options = [IO.FileStreamOptions]::new()
    $options.Mode = [IO.FileMode]::CreateNew
    $options.Access = [IO.FileAccess]::Write
    $options.UnixCreateMode = $mode
    $stream = [IO.FileStream]::new($Path, $options)
    try {
        [IO.File]::SetUnixFileMode($Path, $mode)
        $stream.Write($Bytes, 0, $Bytes.Length)
    }
    finally { $stream.Dispose() }
}

# The path with every symbolic link resolved (the Mac's temp folder sits under /var, a link to
# /private/var), so the keychain is listed, and found again in the list, under one spelling.
function Resolve-RealPath([string] $Path) {
    $real = @(& /bin/realpath $Path)
    if (($LASTEXITCODE -ne 0) -or ($real.Count -ne 1)) { throw "realpath $Path failed (exit $LASTEXITCODE)" }
    return "$($real[0])".Trim()
}

function Read-UserKeychainList {
    $lines = @(security list-keychains -d user)
    Assert-SecurityExit 'list-keychains -d user'
    $list = [string[]] @($lines | ForEach-Object { "$_".Trim().Trim('"') } | Where-Object { $_ })
    return , $list
}

function Write-UserKeychainList([string[]] $List) {
    security list-keychains -d user -s @List
    Assert-SecurityExit 'list-keychains -d user -s'
}

# A new keychain, unlocked, that stays open while the Mac sleeps and locks after two idle hours,
# longer than a signed run may take.
function Initialize-SigningKeychain([string] $Keychain, [string] $Secret) {
    Invoke-SecurityInput 'create-keychain', '-p', $Secret, $Keychain
    security set-keychain-settings -u -t 7200 $Keychain
    Assert-SecurityExit 'set-keychain-settings'
    Invoke-SecurityInput 'unlock-keychain', '-p', $Secret, $Keychain
}

# The Application .p12 into a new keychain in WorkDir, added first in the user's search list.
function Import-SigningIdentity {
    [Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSAvoidUsingPlainTextForPassword', '',
        Justification = 'security reads plain text, and .NET keeps no SecureString encrypted on macOS')]
    param([string] $WorkDir, [string] $P12Base64, [string] $P12Password, [string] $Identity)
    $keychain = Join-Path $WorkDir $signingKeychainName
    $secret = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    $cert = Join-Path $WorkDir $certificateName
    try {
        Write-PrivateFile $cert ([Convert]::FromBase64String($P12Base64))
        Initialize-SigningKeychain $keychain $secret
        Invoke-SecurityInput 'import', $cert, '-P', $P12Password, '-A', '-t', 'cert', '-f', 'pkcs12', '-k', $keychain
        $listed = @(security find-identity -p codesigning $keychain) -join "`n"
        Assert-SecurityExit 'find-identity'
        if (-not $listed.Contains($Identity)) { throw 'the imported certificate does not hold the signing identity' }
        Invoke-SecurityInput 'set-key-partition-list', '-S', 'apple-tool:,apple:', '-k', $secret, $keychain
        Add-SigningKeychain $keychain
    }
    finally {
        Remove-Item -LiteralPath $cert -Force -ErrorAction SilentlyContinue
    }
}

# Ours first in the user search list, each entry a killed run left there dropped with a warning.
function Add-SigningKeychain([string] $Keychain) {
    $next = Get-KeychainListWithOurs -Current (Read-UserKeychainList) -Ours $Keychain
    # create-keychain has already listed ours, so an otherwise empty list holds only our entry.
    if ($next.List.Count -lt 2) { throw 'unexpected user keychain search list (empty); fix it before signing' }
    foreach ($gone in $next.Pruned) {
        Write-Warning "dropped $gone from the user keychain search list: an earlier run left it there"
    }
    Write-UserKeychainList $next.List
}

# Our entry out of the user search list, our keychain deleted and the work folder removed; each
# step tolerates what was never made, and a failure warns instead of throwing. Only a path outside a
# run's own work folder throws, before anything is touched: it would delete somebody's own files.
function Clear-SigningKeychain([string] $Keychain, [string] $WorkDir) {
    if ($WorkDir -and ((Split-Path -Leaf $WorkDir) -cnotmatch '^towercab-3d-pack-.')) {
        throw "not removing ${WorkDir}: not a work folder of pack-macos.ps1"
    }
    if ($Keychain -and -not (Test-PackEntry $Keychain)) { throw "not deleting ${Keychain}: not in a work folder of pack-macos.ps1" }
    if ($Keychain) {
        try {
            $current = Read-UserKeychainList
            $kept = Get-KeychainListWithoutOurs -Current $current -Ours $Keychain
            if ($kept.Count -ne $current.Count) { Write-UserKeychainList $kept }
        }
        catch { Write-Warning "could not take $Keychain out of the user keychain search list: $_" }
        try {
            if (Test-Path -LiteralPath $Keychain) {
                security delete-keychain $Keychain
                Assert-SecurityExit 'delete-keychain'
            }
        }
        catch { Write-Warning "could not delete the keychain ${Keychain}: $_" }
    }
    try {
        if ($WorkDir -and (Test-Path -LiteralPath $WorkDir)) { Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction Stop }
    }
    catch { Write-Warning "could not remove ${WorkDir}: $_" }
}

# What killed signed runs left: each towercab-3d-pack-* folder that holds a keychain or a key, in
# TempFolder, in another gate run's or named by the user search list, goes, and so does its entry in
# that list.
function Clear-StaleSigningRun([string] $TempFolder) {
    $secretNames = $signingKeychainName, $certificateName, $notaryKeyName
    # Each routed gate run has a temporary folder of its own, /tmp/gate.<random>, so a killed run's
    # folder is not in this run's. Another user's cannot be read, and is not ours to clear.
    $places = (Join-Path $TempFolder 'towercab-3d-pack-*'), '/tmp/gate.*/towercab-3d-pack-*'
    $folders = @(Get-Item -Path $places -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.PSIsContainer -and -not $_.LinkType } | ForEach-Object { Resolve-RealPath $_.FullName })
    # Read into a variable first: piped straight from the call, the whole list arrives as one item.
    $listed = Read-UserKeychainList
    $folders += @($listed | Where-Object { Test-PackEntry $_ } | ForEach-Object { $_.Substring(0, $_.LastIndexOf('/')) })
    foreach ($folder in $folders | Select-Object -Unique) {
        $held = @($secretNames | Where-Object { Test-Path -LiteralPath (Join-Path $folder $_) })
        if ($held.Count -eq 0) { continue }
        Write-Warning "removing $folder, which an earlier signed run left behind"
        Clear-SigningKeychain "$folder/$signingKeychainName" $folder
    }
}
