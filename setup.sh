#!/usr/bin/env bash
set -euo pipefail

# Setup para Linux/macOS (usuario final)
# Instala NVM + Node + pnpm (si faltan), dependencias y DB local.

NODE_VERSION="${NODE_VERSION:-22}"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

echo "==> Holy Course Bible - setup (Linux/macOS)"
echo "    Directorio: $APP_DIR"

if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
  echo "ERROR: necesitas curl o wget instalado." >&2
  exit 1
fi

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ ! -s "$NVM_DIR/nvm.sh" ]; then
  echo "==> Instalando NVM..."
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
  else
    wget -qO- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
  fi
fi

# Cargar NVM
# shellcheck disable=SC1090
. "$NVM_DIR/nvm.sh"

echo "==> Instalando/seleccionando Node ${NODE_VERSION}..."
nvm install "$NODE_VERSION"
nvm use "$NODE_VERSION"

echo "==> Habilitando pnpm (corepack)..."
if command -v corepack >/dev/null 2>&1; then
  corepack enable || true
  corepack prepare pnpm@latest --activate || true
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "==> Instalando pnpm con npm..."
  npm install -g pnpm
fi

echo "==> Instalando dependencias..."
pnpm install --allow-build=@prisma/client --allow-build=@prisma/engines --allow-build=@whiskeysockets/baileys --allow-build=esbuild --allow-build=prisma --allow-build=protobufjs --allow-build=electron

if [ ! -f .env ]; then
  echo "==> Creando .env desde .env.example..."
  cp .env.example .env
else
  echo "==> .env ya existe (no se modifica)"
fi

echo "==> Generando Prisma Client..."
pnpm run db:generate

echo "==> Aplicando migraciones DB..."
pnpm run db:migrate

echo ""
echo "✅ Setup completo."
echo "Siguiente paso: ./start-app.sh"
