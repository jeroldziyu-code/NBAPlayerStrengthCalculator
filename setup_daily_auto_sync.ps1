<#
.SYNOPSIS
    Optional: Registers a Windows Scheduled Task that runs live_nba_sync.py automatically
    every day after NBA games conclude (15:00 Beijing / 02:00 ET and 18:00 Beijing / 05:00 ET),
    even when the web calculator app is not open.
.USAGE
    Right-click -> Run with PowerShell, or run in PowerShell:
    powershell -ExecutionPolicy Bypass -File "D:\Work\GWork\S011_NBAPlayerStrengthCalculator\setup_daily_auto_sync.ps1"
#>

$TaskName = "NBA_PSI_Live_AutoSync"
$PythonExe = "D:\Work\GWork\S011_NBAPlayerStrengthCalculator\.venv\Scripts\python.exe"
$ScriptPath = "D:\Work\GWork\S011_NBAPlayerStrengthCalculator\scripts\live_nba_sync.py"
$WorkDir = "D:\Work\GWork\S011_NBAPlayerStrengthCalculator"

$Action = New-ScheduledTaskAction -Execute $PythonExe -Argument "`"$ScriptPath`"" -WorkingDirectory $WorkDir
$Trigger1 = New-ScheduledTaskTrigger -Daily -At "15:00"
$Trigger2 = New-ScheduledTaskTrigger -Daily -At "18:00"
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger @($Trigger1, $Trigger2) -Settings $Settings -Description "Auto-syncs official NBA season stats after daily games conclude and rebuilds the PSI database." -Force | Out-Null

Write-Host "Registered Windows Scheduled Task '$TaskName' (Daily at 15:00 & 18:00 local time)." -ForegroundColor Green
Write-Host "To remove it later, run: Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
