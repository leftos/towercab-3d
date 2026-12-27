<#
.SYNOPSIS
    Checks that an environment variable gets its earlier value back, or goes when it had none.

.DESCRIPTION
    Run it with: pwsh -NoProfile -Command "Invoke-Pester -Path scripts/shipping/build/macos/environment.tests.ps1 -Output Detailed"
#>

BeforeAll {
    . (Join-Path $PSScriptRoot 'environment.ps1')
}

Describe 'Restore-EnvironmentVariable' {
    BeforeEach { $env:TC3D_MADE_UP = 'changed' }
    AfterEach { Remove-Item -Path Env:TC3D_MADE_UP -ErrorAction SilentlyContinue }

    It 'removes a variable that was not set' {
        Restore-EnvironmentVariable 'TC3D_MADE_UP' $null
        Test-Path -Path Env:TC3D_MADE_UP | Should -BeFalse
    }

    It 'accepts a variable that is already gone' {
        Remove-Item -Path Env:TC3D_MADE_UP
        { Restore-EnvironmentVariable 'TC3D_MADE_UP' $null } | Should -Not -Throw
    }

    It 'puts an earlier value back' {
        Restore-EnvironmentVariable 'TC3D_MADE_UP' 'before'
        $env:TC3D_MADE_UP | Should -BeExactly 'before'
    }
}
