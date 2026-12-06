# 每日热点推送 —— Windows 任务计划程序安装脚本
#
# 用法（在 PowerShell 中运行，无需管理员权限）：
#   .\scripts\install-schedule.ps1
#
# 卸载：
#   .\scripts\install-schedule.ps1 -Uninstall

param(
  [ValidatePattern('^(?:[01]\d|2[0-3]):[0-5]\d$')]
  [string]$Time = "09:00",
  [string]$TaskName = "RepoInsight-DailyHot",
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$scriptPath = Join-Path $repoRoot "scripts\daily-report.mjs"
$nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source

if ($Uninstall) {
  $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($existing) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "已删除计划任务：$TaskName" -ForegroundColor Yellow
  } else {
    Write-Host "计划任务不存在：$TaskName" -ForegroundColor Yellow
  }
  exit 0
}

if (-not $nodeExe) {
  Write-Error "找不到 node，请先安装 Node.js 并确保在 PATH 中"
}
if (-not (Test-Path $scriptPath)) {
  Write-Error "找不到脚本：$scriptPath"
}

# 解析时间为今天的目标时刻（用于生成触发器）
$parts = $Time -split ":"
$hour = [int]$parts[0]
$minute = [int]$parts[1]

Write-Host "配置每日热点任务" -ForegroundColor Cyan
Write-Host "  脚本：$scriptPath"
Write-Host "  Node：$nodeExe"
Write-Host "  时间：每天 $Time"
Write-Host ""

# 动作：直接调用 node 运行脚本（不经过 shell，避免引号问题）
$action = New-ScheduledTaskAction `
  -Execute $nodeExe `
  -Argument "`"$scriptPath`"" `
  -WorkingDirectory $repoRoot

# 触发器：每天定时
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours($hour).AddMinutes($minute))

# 设置：允许按需运行、失败重试、不在电池时限制
$settings = New-ScheduledTaskSettingsSet `
  -MultipleInstances IgnoreNew `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RunOnlyIfNetworkAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 20) `
  -RestartCount 2 `
  -RestartInterval (New-TimeSpan -Minutes 5)

# 以当前用户身份运行（不需要管理员，也不需要密码）
$principal = New-ScheduledTaskPrincipal `
  -UserId "$env:USERDOMAIN\$env:USERNAME" `
  -LogonType Interactive `
  -RunLevel Limited

Register-ScheduledTask -Force `
  -TaskName $TaskName `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Principal $principal `
  -Description "每天 $Time 抓取 GitHub 技术趋势并推送飞书（Repo Insight）" | Out-Null

Write-Host "✓ 计划任务已创建：$TaskName" -ForegroundColor Green
Write-Host ""
Write-Host "常用操作：" -ForegroundColor Cyan
Write-Host "  查看：  Get-ScheduledTask -TaskName $TaskName"
Write-Host "  立即跑：Start-ScheduledTask -TaskName $TaskName"
Write-Host "  改时间：.\scripts\install-schedule.ps1 -Time 08:30"
Write-Host "  卸载：  .\scripts\install-schedule.ps1 -Uninstall"
Write-Host ""
Write-Host "注意：任务以当前用户身份运行，需要登录状态。" -ForegroundColor Yellow
