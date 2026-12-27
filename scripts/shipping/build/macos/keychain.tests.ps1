<#
.SYNOPSIS
    Checks the keychain search list that scripts/shipping/build/macos/keychain.ps1 writes when a
    signing run adds its temporary keychain and when it takes it out again, and the quoting of the
    lines it feeds to `security -i`.

.DESCRIPTION
    Each case calls a pure function with plain values, so no case runs `security` or needs a Mac.

    Run it with: pwsh -NoProfile -Command "Invoke-Pester -Path scripts/shipping/build/macos/keychain.tests.ps1 -Output Detailed"
#>
[Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSUseDeclaredVarsMoreThanAssignments', '',
    Justification = 'Pester shares BeforeAll variables with each It')]
param()

BeforeAll {
    . (Join-Path $PSScriptRoot 'keychain.ps1')
    $ours = '/t/towercab-3d-pack-0a/signing.keychain-db'
    $login = '/k/login.keychain-db'
    $other = '/o/other-temp.keychain-db'
    $stale = '/t/towercab-3d-pack-9f/signing.keychain-db'
}

Describe 'Get-KeychainListWithOurs' {
    It 'puts ours first before the login keychain and prunes nothing' {
        $r = Get-KeychainListWithOurs -Current @($login) -Ours $ours
        $r.List | Should -Be @($ours, $login)
        $r.Pruned -is [array] | Should -BeTrue
        $r.Pruned.Count | Should -Be 0
    }

    It 'prunes an entry in the work folder of an earlier run' {
        $r = Get-KeychainListWithOurs -Current @($login, $stale) -Ours $ours
        $r.List | Should -Be @($ours, $login)
        $r.Pruned -is [array] | Should -BeTrue
        $r.Pruned | Should -Be @($stale)
    }

    It 'returns an array of ours alone when the list is empty' {
        $r = Get-KeychainListWithOurs -Current @() -Ours $ours
        $r.List -is [array] | Should -BeTrue
        $r.List.Count | Should -Be 1
        $r.List[0] | Should -Be $ours
    }

    It 'lists ours once, first, when the list already holds it' {
        $r = Get-KeychainListWithOurs -Current @($login, $ours) -Ours $ours
        $r.List | Should -Be @($ours, $login)
    }

    It 'keeps an entry whose keychain file cannot be found' {
        $missing = '/Volumes/unmounted/work.keychain-db'
        $r = Get-KeychainListWithOurs -Current @($login, $missing) -Ours $ours
        $r.List | Should -Be @($ours, $login, $missing)
        $r.Pruned.Count | Should -Be 0
    }

    It 'keeps a keychain that only resembles one of ours by name' {
        $alike = '/k/towercab-3d-pack-9f.keychain-db'
        (Get-KeychainListWithOurs -Current @($login, $alike) -Ours $ours).List | Should -Be @($ours, $login, $alike)
    }

    It "keeps another program's keychain in its place" {
        $r = Get-KeychainListWithOurs -Current @($login, $other) -Ours $ours
        $r.List | Should -Be @($ours, $login, $other)
        $r.Pruned.Count | Should -Be 0
    }
}

Describe 'Get-KeychainListWithoutOurs' {
    It 'removes ours and keeps the rest in order' {
        $r = Get-KeychainListWithoutOurs -Current @($ours, $login, $other) -Ours $ours
        $r | Should -Be @($login, $other)
    }

    It 'leaves the list unchanged when ours is absent' {
        $r = Get-KeychainListWithoutOurs -Current @($login, $other) -Ours $ours
        $r | Should -Be @($login, $other)
    }

    It 'returns an array of one, or an empty array, when that is what is left' {
        $one = Get-KeychainListWithoutOurs -Current @($ours, $login) -Ours $ours
        $one -is [array] | Should -BeTrue
        $one.Count | Should -Be 1
        $one[0] | Should -Be $login
        $none = Get-KeychainListWithoutOurs -Current @($ours) -Ours $ours
        $none -is [array] | Should -BeTrue
        $none.Count | Should -Be 0
    }
}

Describe 'ConvertTo-SecurityLine' {
    It 'quotes each argument' {
        ConvertTo-SecurityLine 'unlock-keychain', '-p', 'a b', '/t/k' | Should -BeExactly '"unlock-keychain" "-p" "a b" "/t/k"'
    }

    It 'escapes backslashes and double quotes and leaves the rest alone' {
        ConvertTo-SecurityLine 'x', 'a"b\c''d$e' | Should -BeExactly '"x" "a\"b\\c''d$e"'
    }

    It 'keeps an empty argument' {
        ConvertTo-SecurityLine 'x', '' | Should -BeExactly '"x" ""'
    }

    It 'refuses a line break without showing the argument' {
        $thrown = { ConvertTo-SecurityLine 'x', "made-up`nsecret" } | Should -Throw '*line break*' -PassThru
        $thrown.Exception.Message | Should -Not -Match 'made-up|secret'
    }
}

Describe 'Clearing what a run left' {
    BeforeAll {
        # Stands in for the Mac's command: the search list is $script:listed, and deleting removes the file.
        function security {
            $global:LASTEXITCODE = 0
            if ($args[0] -eq 'delete-keychain') { Remove-Item -LiteralPath $args[1] }
            elseif ($args -contains '-s') { $script:listed = @($args | Select-Object -Skip 4) }
            else { $script:listed | ForEach-Object { "    `"$_`"" } }
        }
        Mock Resolve-RealPath { $Path }
    }

    BeforeEach {
        $base = "$TestDrive/$([guid]::NewGuid().ToString('N'))".Replace('\', '/')
        $logins = "$base/Library/Keychains"
        $staleFolder = "$base/elsewhere/towercab-3d-pack-old"
        New-Item -ItemType Directory -Force -Path $logins, $staleFolder, "$base/temp" | Out-Null
        # The login folder holds a file of our name too, the case in which a mix-up would delete it.
        foreach ($path in "$logins/login.keychain-db", "$logins/signing.keychain-db", "$staleFolder/signing.keychain-db") {
            [IO.File]::WriteAllText($path, 'made up')
        }
        $loginEntry = "$logins/login.keychain-db"
        $staleEntry = "$staleFolder/signing.keychain-db"
    }

    It 'removes a stale folder and its entry, listed <Where>' -ForEach @(
        @{ Where = 'before the login keychain'; Order = 'stale', 'login' }
        @{ Where = 'after the login keychain'; Order = 'login', 'stale' }
        @{ Where = 'alone'; Order = @('stale') }
    ) {
        $script:listed = @($Order | ForEach-Object { if ($_ -eq 'stale') { $staleEntry } else { $loginEntry } })
        Clear-StaleSigningRun "$base/temp" 3> $null
        Test-Path -LiteralPath $staleFolder | Should -BeFalse
        Test-Path -LiteralPath $loginEntry | Should -BeTrue
        Test-Path -LiteralPath "$logins/signing.keychain-db" | Should -BeTrue
        $script:listed | Should -Be @(if ($Order -contains 'login') { $loginEntry })
    }

    It 'refuses to remove the login keychain folder' {
        $script:listed = @($loginEntry)
        { Clear-SigningKeychain $null $logins 3> $null } | Should -Throw '*not a work folder*'
        { Clear-SigningKeychain $loginEntry $staleFolder 3> $null } | Should -Throw '*not in a work folder*'
        Test-Path -LiteralPath $loginEntry | Should -BeTrue
        $script:listed | Should -Be @($loginEntry)
    }

    It "removes the current run's folder" {
        $script:listed = @($staleEntry, $loginEntry)
        Clear-SigningKeychain $staleEntry $staleFolder
        Test-Path -LiteralPath $staleFolder | Should -BeFalse
        $script:listed | Should -Be @($loginEntry)
    }
}
