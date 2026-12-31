#Requires -Version 7

<#
.SYNOPSIS
    Copies the shared web cache's service out of the checkout, registers the scheduled task that runs it from sign-in on,
    and starts it; -Remove stops and removes it.

.DESCRIPTION
    The files package.json lists beside this script go to %LOCALAPPDATA%\tc3d-web-cache-service\app, in a new folder named
    by the commit, so that no checkout, branch or pnpm install changes the running service. They have to be committed, and
    the commit has to be on main; the service names that commit in its status.

    The running service is stopped only once every file is in the new folder. Whatever fails after that, a service that
    gives no status within 60 seconds included, brings back the old task with its own folder, and so does an interruption
    such as Ctrl+C. After a good start the other folders are removed.

    The task starts the service at sign-in and again every minute; a start while it runs does nothing, so a service that
    ended for any reason is back within a minute. It is disabled while the service is replaced.

    Dot-sourced, the script only defines its functions, so a test can use them without touching the task.

    The script may be run again at any time. With -WhatIf it changes nothing, says what it would do, and turns what would
    stop it into warnings.

.PARAMETER Address
    The one address of this PC the service listens on, its tailnet address.

.PARAMETER Allow
    The addresses of the machines that may read and write.

.PARAMETER Port
    The port the service listens on. Default 48765.

.PARAMETER TaskName
    The task's name. Default "TC3D web cache service".

.PARAMETER Remove
    Stop the service, make sure that it has ended, and remove the task and the copied files. The log and the cache folder stay.

.EXAMPLE
    pwsh -NoProfile -File scripts/dev/webCache/shared/register.ps1 -Address 100.64.0.1 -Allow 100.64.0.2,100.64.0.3 -WhatIf
#>
[Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSReviewUnusedParameter', '', Justification = 'The functions below read them.')]
[CmdletBinding(SupportsShouldProcess, DefaultParameterSetName = 'Register')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Register')]
    [ValidatePattern('^\d{1,3}(\.\d{1,3}){3}$')]
    [string]$Address,
    # One text with commas as well: pwsh -File hands over a list as such.
    [Parameter(Mandatory, ParameterSetName = 'Register')]
    [ValidatePattern('^\d{1,3}(\.\d{1,3}){3}(,\d{1,3}(\.\d{1,3}){3})*$')]
    [string[]]$Allow,
    [Parameter(ParameterSetName = 'Register')]
    [ValidateRange(1, 65535)]
    [int]$Port = 48765,
    [string]$TaskName = 'TC3D web cache service',
    [Parameter(Mandatory, ParameterSetName = 'Remove')]
    [switch]$Remove
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$source = Split-Path -Parent $PSScriptRoot
$serviceHome = Join-Path $env:LOCALAPPDATA 'tc3d-web-cache-service'
$app = Join-Path $serviceHome 'app'
$log = Join-Path $serviceHome 'service.log'
$node = Join-Path $env:ProgramFiles 'nodejs\node.exe'

function Assert-Ready {
    <#
    .SYNOPSIS
        Throws what stands in the way, or warns of it in a dry run.
    #>
    param([Parameter(Mandatory)][bool]$IsMet, [Parameter(Mandatory)][string]$Problem)
    if ($IsMet) { return }
    if (-not $WhatIfPreference) { throw $Problem }
    Write-Warning $Problem
}

function Get-ServiceFile {
    <#
    .SYNOPSIS
        Returns what is copied: each file's path under the checkout and its path in the new folder.
    #>
    $manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'package.json') | ConvertFrom-Json
    [pscustomobject]@{ From = 'shared/package.json'; To = 'package.json' }
    foreach ($file in $manifest.files) { [pscustomobject]@{ From = $file; To = $file } }
}

function Get-SourceCommit {
    <#
    .SYNOPSIS
        Returns the commit the files are copied from, which has to hold them as they are and to be on main.
    #>
    param([Parameter(Mandatory)][string[]]$Path)
    $changes = @(git -C $source status --porcelain -- @Path)
    if ($LASTEXITCODE -ne 0) { throw "git status failed in $source" }
    Assert-Ready -IsMet ($changes.Count -eq 0) -Problem "These files have changes that are not committed: $($changes -join '; ')"
    $commit = git -C $source rev-parse HEAD
    if ($LASTEXITCODE -ne 0) { throw "git rev-parse failed in $source" }
    git -C $source merge-base --is-ancestor $commit main
    Assert-Ready -IsMet ($LASTEXITCODE -eq 0) -Problem "The commit $commit is not on main"
    return $commit
}

function Test-ServiceFolder {
    <#
    .SYNOPSIS
        Returns whether a folder has every file, each with the content of the checkout's.
    #>
    param([Parameter(Mandatory)][string]$Folder, [Parameter(Mandatory)][object[]]$File)
    foreach ($one in $File) {
        $copy = Join-Path $Folder $one.To
        if (-not (Test-Path -LiteralPath $copy -PathType Leaf)) { return $false }
        if ((Get-FileHash -LiteralPath $copy).Hash -ne (Get-FileHash -LiteralPath (Join-Path $source $one.From)).Hash) { return $false }
    }
    return $true
}

function Get-TargetFolder {
    <#
    .SYNOPSIS
        Returns the folder for a commit: the one that has all its files already, or a name no folder has.

    .DESCRIPTION
        A folder that is there but not whole was left by a run that was killed. It is never written to again.
    #>
    param([Parameter(Mandatory)][string]$Commit, [Parameter(Mandatory)][object[]]$File)
    $base = Join-Path $app $Commit.Substring(0, 12)
    $folder = $base
    for ($i = 1; (Test-Path -LiteralPath $folder) -and -not (Test-ServiceFolder -Folder $folder -File $File); $i++) { $folder = "$base-$i" }
    return $folder
}

function Copy-ServiceFile {
    <#
    .SYNOPSIS
        Copies one file and makes the folder it goes to.
    #>
    param([Parameter(Mandatory)][string]$From, [Parameter(Mandatory)][string]$To)
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $To) | Out-Null
    Copy-Item -LiteralPath $From -Destination $To
}

function Get-ServiceProcess {
    <#
    .SYNOPSIS
        Returns the Node processes that run a copied service. One that waits for its address holds no port yet.
    #>
    Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object {
        $_.CommandLine -and $_.CommandLine.Contains("$app\", [StringComparison]::OrdinalIgnoreCase)
    }
}

function Invoke-ProcessEnd {
    <#
    .SYNOPSIS
        Ends one process and waits up to 20 s until it is gone.
    #>
    param([Parameter(Mandatory)][int]$Id)
    Stop-Process -Id $Id -Force -ErrorAction SilentlyContinue
    Wait-Process -Id $Id -Timeout 20 -ErrorAction SilentlyContinue
}

function Invoke-ServiceEnd {
    <#
    .SYNOPSIS
        Stops the task and ends the service's processes; throws when one is still there.

    .DESCRIPTION
        The task is disabled first, or its trigger could start the service again meanwhile. Stopping it ends conhost only;
        Node lives on.
    #>
    if (Get-ServiceTask) { Invoke-TaskStop }
    foreach ($process in @(Get-ServiceProcess)) { Invoke-ProcessEnd -Id $process.ProcessId }
    $left = @(Get-ServiceProcess | Select-Object -ExpandProperty ProcessId)
    if ($left.Count) { throw "The service did not end; pid $($left -join ', ') still runs" }
}

function Get-PortHolder {
    <#
    .SYNOPSIS
        Returns the pids that listen on the port, but for the service's own.
    #>
    $own = @(Get-ServiceProcess | Select-Object -ExpandProperty ProcessId)
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in $Address, '0.0.0.0', '::' -and $_.OwningProcess -notin $own } |
        Select-Object -ExpandProperty OwningProcess -Unique
}

function Get-ServiceTask {
    <#
    .SYNOPSIS
        Returns the registered task, or nothing.
    #>
    Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
}

function Get-OldTask {
    <#
    .SYNOPSIS
        Returns what brings the registered task back as it is now, or nothing without one.
    #>
    $task = Get-ServiceTask
    if ($task) { [pscustomobject]@{ Xml = Export-ScheduledTask -TaskName $TaskName; IsEnabled = "$($task.State)" -ne 'Disabled' } }
}

function Invoke-TaskStop {
    <#
    .SYNOPSIS
        Disables the task and stops it.
    #>
    Disable-ScheduledTask -TaskName $TaskName | Out-Null
    Stop-ScheduledTask -TaskName $TaskName
}

function Invoke-TaskStart {
    <#
    .SYNOPSIS
        Starts the task.
    #>
    Start-ScheduledTask -TaskName $TaskName
}

function Get-TaskDefinition {
    <#
    .SYNOPSIS
        Returns the parts of the task for Register-ScheduledTask.
    #>
    param([Parameter(Mandatory)][string]$Folder, [Parameter(Mandatory)][string]$Build, [Parameter(Mandatory)][string[]]$Caller)
    $main = Join-Path $Folder 'shared\main.ts'
    $callers = ($Caller -split ',' | ForEach-Object { "--allow $_" }) -join ' '
    $arguments = "--address $Address --port $Port $callers --build $Build --log `"$log`""
    # conhost --headless runs a console program without a window.
    $conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
    $user = "$env:USERDOMAIN\$env:USERNAME"
    # Priority 4 is Normal, with normal disk priority; the default 7 is starved while the PC is busy. Without a time limit
    # of zero the task would be stopped after three days.
    $settings = @{
        AllowStartIfOnBatteries    = $true
        DontStopIfGoingOnBatteries = $true
        ExecutionTimeLimit         = [TimeSpan]::Zero
        MultipleInstances          = 'IgnoreNew'
        Priority                   = 4
    }
    return @{
        Action    = New-ScheduledTaskAction -Execute $conhost -Argument "--headless `"$node`" `"$main`" $arguments"
        # A repetition without a duration has no end.
        Trigger   = @(
            New-ScheduledTaskTrigger -AtLogOn -User $user
            New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
        )
        Principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
        Settings  = New-ScheduledTaskSettingsSet @settings
    }
}

function Register-ServiceTask {
    <#
    .SYNOPSIS
        Registers the task over the one there is.
    #>
    param([Parameter(Mandatory)][hashtable]$Definition)
    Register-ScheduledTask -TaskName $TaskName @Definition -Force | Out-Null
}

function Register-OldTask {
    <#
    .SYNOPSIS
        Puts the task back that Get-OldTask returned: registers it again when another took its place, else enables it.
    #>
    param([Parameter(Mandatory)]$Old, [Parameter(Mandatory)][bool]$IsReplaced)
    if ($IsReplaced) { Register-ScheduledTask -TaskName $TaskName -Xml $Old.Xml -Force | Out-Null }
    elseif ($Old.IsEnabled) { Enable-ScheduledTask -TaskName $TaskName | Out-Null }
}

function Wait-Status {
    <#
    .SYNOPSIS
        Waits until the service of this build gives its status; returns the status, or nothing after the time is up.
    #>
    param([Parameter(Mandatory)][string]$Build, [Parameter(Mandatory)][int]$TimeoutSeconds)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $request = @{ Uri = "http://${Address}:$Port/v1/status"; Headers = @{ 'X-TC3D-Web-Cache' = '1' }; TimeoutSec = 5; NoProxy = $true }
    while ((Get-Date) -lt $deadline) {
        try {
            $status = Invoke-RestMethod @request
            if ($status.build -eq $Build) { return $status }
        }
        catch { Write-Verbose "No status yet: $($_.Exception.Message)" }
        Start-Sleep -Milliseconds 250
    }
}

function Clear-ServiceFolder {
    <#
    .SYNOPSIS
        Removes folders of the service; one that cannot be removed costs a warning, since the next good run removes it.
    #>
    param([string[]]$Folder)
    foreach ($one in $Folder) {
        try { Remove-Item -LiteralPath $one -Recurse -Force }
        catch { Write-Warning "Could not remove ${one}: $($_.Exception.Message)" }
    }
}

function Undo-Install {
    <#
    .SYNOPSIS
        Brings back what ran before a registration that did not finish; returns what is there now, in words.
    #>
    param([Parameter(Mandatory)][hashtable]$Done)
    $old = $Done.Old
    if ($Done.IsRegistered -and -not $old -and (Get-ServiceTask)) {
        return 'There was no service before, so the new task stays: it starts the service again every minute'
    }
    if ($Done.IsRegistered) { Invoke-ServiceEnd }
    if ($Done.IsStopped -and $old) {
        Register-OldTask -Old $old -IsReplaced $Done.IsRegistered
        if ($old.IsEnabled) { Invoke-TaskStart }
    }
    if ($Done.IsNewFolder -and (Test-Path -LiteralPath $Done.Folder)) { Clear-ServiceFolder -Folder $Done.Folder }
    if (-not $old) { return 'There is no service, as before' }
    if ($Done.IsStopped -and $old.IsEnabled) { return 'The old service was started again from its own folder' }
    if ($Done.IsStopped) { return 'The old task is back, disabled as it was' }
    return 'The old service was not touched'
}

function Install-Service {
    <#
    .SYNOPSIS
        Copies the files, puts the task on them, waits for the status and removes the older folders; undoes it on a failure
        or an interruption.
    #>
    [CmdletBinding(SupportsShouldProcess)]
    param([Parameter(Mandatory)][string]$Commit, [Parameter(Mandatory)][object[]]$File, [Parameter(Mandatory)][string[]]$Caller)
    $folder = Get-TargetFolder -Commit $Commit -File $File
    $done = @{
        Old          = Get-OldTask
        Folder       = $folder
        IsNewFolder  = -not (Test-Path -LiteralPath $folder)
        IsStopped    = $false
        IsRegistered = $false
    }
    $definition = Get-TaskDefinition -Folder $folder -Build $Commit -Caller $Caller
    $problem = $null
    $isAnswered = $false
    $isUndone = $false
    try {
        if ($done.IsNewFolder -and $PSCmdlet.ShouldProcess($folder, "Copy $($File.Count) files of commit $Commit")) {
            foreach ($one in $File) { Copy-ServiceFile -From (Join-Path $source $one.From) -To (Join-Path $folder $one.To) }
            if (-not (Test-ServiceFolder -Folder $folder -File $File)) { throw "The copy in $folder is not whole" }
        }
        $holders = @(Get-PortHolder)
        Assert-Ready -IsMet ($holders.Count -eq 0) -Problem "Port $Port is held by pid $($holders -join ', ')"
        if ($PSCmdlet.ShouldProcess($TaskName, 'Stop the task and the service, where there are any')) {
            $done.IsStopped = $true
            Invoke-ServiceEnd
        }
        $action = $definition.Action
        if ($PSCmdlet.ShouldProcess($TaskName, "Register the task: $($action.Execute) $($action.Arguments)")) {
            # Set before the call: an interruption inside it may leave the new task there. An error leaves the old one.
            $done.IsRegistered = $true
            try { Register-ServiceTask -Definition $definition }
            catch {
                $done.IsRegistered = $false
                throw
            }
        }
        if ($PSCmdlet.ShouldProcess($TaskName, 'Start the task and wait for the status')) {
            Invoke-TaskStart
            $status = Wait-Status -Build $Commit -TimeoutSeconds 60
            if (-not $status) { throw "The service gave no status within 60 s; without Tailscale it waits for $Address. See $log" }
            $isAnswered = $true
            Write-Output "Running build $($status.build) on ${Address}:$Port since $($status.startedAt), from $folder. Log: $log"
        }
    }
    catch { $problem = $_.Exception.Message.TrimEnd('.') }
    finally {
        # Ctrl+C runs this block and nothing after it, and shows nothing that is sent down the pipeline from here.
        $isBegun = $done.IsStopped -or $done.IsRegistered -or ($done.IsNewFolder -and (Test-Path -LiteralPath $folder))
        if (-not $isAnswered -and ($null -ne $problem -or $isBegun)) {
            $isUndone = $true
            try { $state = Undo-Install -Done $done }
            catch { $state = "Going back failed too: $($_.Exception.Message.TrimEnd('.'))" }
            if ($null -eq $problem) { Write-Host "Not finished. $state." }
        }
    }
    if ($null -ne $problem) { throw "$problem. $state." }
    if ($isUndone) { return }
    $others = @(Get-ChildItem -LiteralPath $app -Directory -ErrorAction SilentlyContinue |
            Where-Object FullName -NE $folder | Select-Object -ExpandProperty FullName)
    if ($others.Count -and $PSCmdlet.ShouldProcess($others -join ', ', 'Remove the older folders')) { Clear-ServiceFolder -Folder $others }
}

function Uninstall-Service {
    <#
    .SYNOPSIS
        Ends the service, then removes the task and every copied file.
    #>
    [CmdletBinding(SupportsShouldProcess)]
    param()
    if ($PSCmdlet.ShouldProcess($TaskName, 'Stop the task and the service, where there are any')) {
        try { Invoke-ServiceEnd }
        catch { throw "$($_.Exception.Message). Nothing was removed; the task is disabled" }
    }
    if ((Get-ServiceTask) -and $PSCmdlet.ShouldProcess($TaskName, 'Remove the task')) {
        Unregister-ServiceTask
    }
    if ((Test-Path -LiteralPath $app) -and $PSCmdlet.ShouldProcess($app, 'Remove the copied files')) {
        Remove-Item -LiteralPath $app -Recurse -Force
    }
    if (-not $WhatIfPreference) { Write-Output "The service has ended and is removed. The log stays: $log" }
}

function Unregister-ServiceTask {
    <#
    .SYNOPSIS
        Removes the task.
    #>
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

if ($MyInvocation.InvocationName -eq '.') { return }

if ($Remove) {
    Uninstall-Service
    exit 0
}
Assert-Ready -IsMet (Test-Path -LiteralPath $node -PathType Leaf) -Problem "There is no Node at $node"
$files = @(Get-ServiceFile)
Install-Service -Commit (Get-SourceCommit -Path $files.From) -File $files -Caller $Allow
exit 0
