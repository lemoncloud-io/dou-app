# Registers the DoU engine as a Task Scheduler task with dou start, checks that it serves the profile
# hidden and comes back after it is killed, then removes it with dou stop. Run on a Windows runner:
#   pwsh apps/cli/scripts/windows-service-smoke.ps1 <path to dou.exe>
param([Parameter(Mandatory = $true)][string]$Dou)

$ErrorActionPreference = 'Stop'
$task = 'io.chatic.dou.prod'
$profileDir = Join-Path $env:RUNNER_TEMP 'dou smoke profile'
$failures = @()

function Step($name) { Write-Host "::group::$name" }
function EndStep { Write-Host '::endgroup::' }
function Fail($message) { $script:failures += $message; Write-Host "::error::$message" }

function Engines {
    @(Get-CimInstance Win32_Process | Where-Object {
            $_.Name -eq 'dou.exe' -and $_.CommandLine -and $_.CommandLine.Contains($profileDir) -and $_.CommandLine.Contains('--log-file') -and $_.CommandLine -match ' serve(\s|$)'
        })
}

function WaitFor([scriptblock]$check, [int]$seconds) {
    $end = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $end) {
        if (& $check) { return $true }
        Start-Sleep -Seconds 2
    }
    return $false
}

function PipeAnswers {
    $file = Join-Path $profileDir 'mcp.pipe'
    if (-not (Test-Path $file)) { return $false }
    $name = (Get-Content $file -Raw).Trim() -replace '^\\\\\.\\pipe\\', ''
    $client = New-Object System.IO.Pipes.NamedPipeClientStream('.', $name, [System.IO.Pipes.PipeDirection]::InOut)
    try { $client.Connect(2000); return $client.IsConnected } catch { return $false } finally { $client.Dispose() }
}

Step 'dou start'
& $Dou --profile $profileDir start
if ($LASTEXITCODE -ne 0) { Fail "dou start exited $LASTEXITCODE" }
EndStep

Step 'the task is registered'
schtasks.exe /Query /TN $task /V /FO LIST
if ($LASTEXITCODE -ne 0) { Fail 'schtasks /Query did not find the task' }
$xml = schtasks.exe /Query /TN $task /XML | Out-String
foreach ($want in @('<LogonTrigger>', '<RestartOnFailure>', 'conhost.exe', '--headless', '--log-file')) {
    if (-not $xml.Contains($want.Trim('<>')) ) { Fail "the registered task has no $want" }
}
if ($xml.Contains('HighestAvailable')) { Fail 'the task asks for administrator rights' }
$principal = (Get-ScheduledTask -TaskName $task).Principal
Write-Host "RunLevel: $($principal.RunLevel); LogonType: $($principal.LogonType)"
if ("$($principal.RunLevel)" -ne 'Limited') { Fail "the task runs at $($principal.RunLevel), not Limited (LeastPrivilege)" }
if ("$($principal.LogonType)" -ne 'Interactive') { Fail "the task logs on as $($principal.LogonType), not Interactive" }
EndStep

Step 'the engine serves the profile'
if (-not (WaitFor { PipeAnswers } 90)) { Fail 'mcp.pipe did not answer within 90 s' }
$engines = Engines
$engines | Format-Table ProcessId, ParentProcessId, Name, CommandLine -AutoSize -Wrap | Out-String -Width 400 | Write-Host
if ($engines.Count -ne 1) { Fail "expected one engine process, found $($engines.Count)" }
foreach ($engine in $engines) {
    $process = Get-Process -Id $engine.ProcessId -ErrorAction SilentlyContinue
    if ($process -and $process.MainWindowHandle -ne 0) { Fail "the engine $($engine.ProcessId) has a window" }
}
$log = Join-Path $profileDir 'logs\cli.log'
if (Test-Path $log) { Get-Content $log -Tail 40 } else { Fail 'logs\cli.log was not written' }
$pidFile = Join-Path $profileDir 'service.pid'
if (-not (Test-Path $pidFile)) { Fail 'the engine wrote no service.pid' }
elseif ($engines.Count -eq 1 -and (Get-Content $pidFile -Raw).Trim() -ne "$($engines[0].ProcessId)") { Fail 'service.pid names another process' }
EndStep

Step 'dou status'
& $Dou --profile $profileDir status
EndStep

Step 'the task brings a killed engine back'
$before = Get-Date
Engines | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
if (WaitFor { (Engines).Count -eq 1 -and (PipeAnswers) } 420) {
    Write-Host ("back after {0:N0} s" -f ((Get-Date) - $before).TotalSeconds)
} else {
    Fail 'the engine did not come back within 7 minutes'
}
EndStep

Step 'dou stop'
& $Dou --profile $profileDir stop
if ($LASTEXITCODE -ne 0) { Fail "dou stop exited $LASTEXITCODE" }
schtasks.exe /Query /TN $task *> $null
if ($LASTEXITCODE -eq 0) { Fail 'the task is still registered after dou stop' }
if (-not (WaitFor { (Engines).Count -eq 0 } 30)) { Fail 'the engine still runs after dou stop' }
if (-not (Test-Path (Join-Path $profileDir 'stopped'))) { Fail 'dou stop left no stopped marker' }
$run = reg.exe query 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run' /v $task 2>$null
if ($LASTEXITCODE -eq 0) { Fail 'the Run entry is still there after dou stop' }
EndStep

if ($failures.Count -gt 0) {
    Write-Host "Failed: $($failures -join '; ')"
    exit 1
}
Write-Host 'dou start, the task, its restart and dou stop work on this runner.'
exit 0
