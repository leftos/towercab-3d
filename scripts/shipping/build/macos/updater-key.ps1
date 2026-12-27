<#
.SYNOPSIS
    Tells whether an updater signature was made with the key the app trusts (pack-macos.ps1).

.DESCRIPTION
    The updater's public key and signatures are base64 of a minisign text, whose second line is
    base64 of two bytes of algorithm and eight bytes of key id, then the key or the signature.
#>

# The key id as minisign prints it: hexadecimal, the last byte first.
function Get-MinisignKeyId([string] $Encoded) {
    $lines = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Encoded.Trim())) -split '\r?\n'
    if ($lines.Count -lt 2) { throw 'not a minisign text: it has no second line' }
    $bytes = [Convert]::FromBase64String($lines[1].Trim())
    if ($bytes.Length -lt 10) { throw 'not a minisign text: its second line is too short to hold a key id' }
    return [Convert]::ToHexString($bytes[9..2])
}

function Assert-UpdaterKeyMatch([string] $Signature, [string] $PublicKey) {
    $signed = Get-MinisignKeyId $Signature
    $trusted = Get-MinisignKeyId $PublicKey
    if ($signed -ne $trusted) { throw "the updater signature was made with key $signed, but the app trusts key $trusted" }
}
