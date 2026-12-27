<#
.SYNOPSIS
    Checks the comparison of an updater signature's key id with the app's public key, on made-up values.

.DESCRIPTION
    Run it with: pwsh -NoProfile -Command "Invoke-Pester -Path scripts/shipping/build/macos/updater-key.tests.ps1 -Output Detailed"
#>

BeforeAll {
    . (Join-Path $PSScriptRoot 'updater-key.ps1')
    function Get-MadeUpText([byte[]] $Id, [int] $Length) {
        $body = [Convert]::ToBase64String([byte[]] (@(0x45, 0x64) + $Id + @(7) * $Length))
        return [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("untrusted comment: made up`n$body`n"))
    }
}

Describe 'Assert-UpdaterKeyMatch' {
    It 'accepts a signature made with the trusted key' {
        { Assert-UpdaterKeyMatch (Get-MadeUpText (1..8) 64) (Get-MadeUpText (1..8) 32) } | Should -Not -Throw
    }

    It 'refuses a signature made with another key and names both' {
        { Assert-UpdaterKeyMatch (Get-MadeUpText (2..9) 64) (Get-MadeUpText (1..8) 32) } |
            Should -Throw '*made with key 0908070605040302*trusts key 0807060504030201*'
    }

    It 'refuses a text that holds no key id' {
        { Get-MinisignKeyId ([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('one line'))) } | Should -Throw '*no second line*'
        { Get-MinisignKeyId ([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("one`nAAAA"))) } | Should -Throw '*too short*'
    }
}
