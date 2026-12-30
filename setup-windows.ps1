# Setup para Windows (PowerShell)
# Instala Node LTS + pnpm si faltan (usa winget si está disponible), luego instala deps y DB.

$ErrorActionPreference = "Stop"
$NodeVersion = if ($env:NODE_VERSION) { $env:NODE_VERSION } else { "22" }
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $AppDir

Write-Host "==> Holy Course Bible - setup (Windows)"
Write-Host "    Directorio: $AppDir"

function Has-Cmd($name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }

if (-not (Has-Cmd "node")) {
  Write-Host "==> Node no encontrado. Intentando instalar Node.js LTS..."
  if (Has-Cmd "winget") {
    winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
  } elseif (Has-Cmd "choco") {
    choco install nodejs-lts -y
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
  } else {
    Write-Error "No se encontró Node ni winget/choco. Instala Node.js LTS ($NodeVersion+) desde https://nodejs.org y vuelve a ejecutar este script."
  }
}

if (-not (Has-Cmd "node")) {
  Write-Error "Node sigue sin estar disponible en PATH. Cierra y abre PowerShell, luego reintenta."
}

Write-Host "==> Node version: $(node -v)"

if (-not (Has-Cmd "pnpm")) {
  Write-Host "==> Instalando pnpm..."
  if (Has-Cmd "corepack") {
    try { corepack enable } catch {}
    try { corepack prepare pnpm@latest --activate } catch {}
  }
  if (-not (Has-Cmd "pnpm")) {
    npm install -g pnpm
  }
}

Write-Host "==> pnpm version: $(pnpm -v)"
Write-Host "==> Instalando dependencias..."
pnpm install --allow-build=@prisma/client --allow-build=@prisma/engines --allow-build=@whiskeysockets/baileys --allow-build=esbuild --allow-build=prisma --allow-build=protobufjs --allow-build=electron

if (-not (Test-Path ".env")) {
  Write-Host "==> Creando .env desde .env.example..."
  Copy-Item ".env.example" ".env"
} else {
  Write-Host "==> .env ya existe (no se modifica)"
}

Write-Host "==> Generando Prisma Client..."
pnpm run db:generate

Write-Host "==> Aplicando migraciones DB..."
pnpm run db:migrate

Write-Host ""
Write-Host "✅ Setup completo."
Write-Host "Siguiente paso: .\start-app.cmd (o .\start-app.ps1)"
