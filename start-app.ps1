$ErrorActionPreference = "Stop"
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $AppDir
$Url = if ($env:APP_URL) { $env:APP_URL } else { "http://localhost:3000" }

Write-Host "==> Iniciando Holy Course Bible en $Url"
Write-Host "    (presiona Ctrl+C para detener)"

Start-Job -ScriptBlock {
  param($u)
  for ($i=0; $i -lt 60; $i++) {
    try {
      Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 2 | Out-Null
      Start-Process $u
      break
    } catch { Start-Sleep -Seconds 1 }
  }
} -ArgumentList $Url | Out-Null

pnpm run dev
