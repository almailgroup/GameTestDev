# Runs tools\unreal\export_gasp.py inside Unreal Editor (no window) on the Game Animation Sample.
#   .\tools\unreal\run-export.ps1 -Steps meshes,anims,data [-Only Traversal/Mantle] [-Limit 6] [-Detach]
# -Detach: start it and return at once (follow unreal-sample\export\export-log.txt).
param(
  [string]$Steps = 'meshes,anims,data',
  [string]$Only = '',
  [int]$Limit = 0,
  [switch]$Detach,
  [string]$Engine = 'C:\UE\UE_5.9\Engine\Binaries\Win64\UnrealEditor-Cmd.exe',
  [string]$Project = 'C:\GameDev\unreal-sample\GameAnimationSample\GameAnimationSample.uproject'
)
$env:GASP_STEPS = $Steps
$env:GASP_ONLY = $Only
$env:GASP_LIMIT = "$Limit"
$script = Join-Path $PSScriptRoot 'export_gasp.py'
$logDir = Split-Path $Project -Parent | Split-Path -Parent
$ueArgs = @("`"$Project`"", '-run=pythonscript', "-script=`"$script`"", '-unattended', '-nosplash', '-nullrhi', '-nop4', '-stdout')
$p = Start-Process -FilePath $Engine -ArgumentList $ueArgs -RedirectStandardOutput (Join-Path $logDir 'ue-run.log') -RedirectStandardError (Join-Path $logDir 'ue-run.err') -WindowStyle Hidden -PassThru -Wait:(-not $Detach)
if ($Detach) { Write-Output "started Unreal, process $($p.Id)"; return }
Write-Output "Unreal finished, exit code $($p.ExitCode)"
Get-Content (Join-Path $logDir 'export\export-log.txt') -Tail 8
