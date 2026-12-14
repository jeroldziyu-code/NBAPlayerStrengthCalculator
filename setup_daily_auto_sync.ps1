<#
.SYNOPSIS
    Optional: Registers a Windows Scheduled Task that runs scripts/live_nba_sync.py automatically
    every day after NBA games conclude (15:00 & 18:00 local time), even when the app is closed.
.USAGE
    powershell -ExecutionPolicy Bypass -File .\setup_daily_auto_sync.ps1
#>

$WorkDir = $PSScriptRoot
$VenvPy = Join-Path $WorkDir ".venv\Scripts\python.exe"
$PythonExe = if (Test-Path $VenvPy) { $VenvPy } else { (Get-Command python).Source }
$ScriptPath = Join-Path $WorkDir "scripts\live_nba_sync.py"
$TaskName = "NBA_PSI_Live_AutoSync"

$Action = New-ScheduledTaskAction -Execute $PythonExe -Argument "`"$ScriptPath`"" -WorkingDirectory $WorkDir
$Trigger1 = New-ScheduledTaskTrigger -Daily -At "15:00"
$Trigger2 = New-ScheduledTaskTrigger -Daily -At "18:00"
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger @($Trigger1, $Trigger2) -Settings $Settings -Description "Auto-syncs official NBA season stats after daily games conclude and rebuilds the PSI database." -Force | Out-Null

Write-Host "Registered Windows Scheduled Task '$TaskName' (Daily at 15:00 & 18:00 local time)." -ForegroundColor Green
Write-Host "To remove it later, run: Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
