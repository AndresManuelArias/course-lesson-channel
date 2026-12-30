#!/usr/bin/env bash
set -euo pipefail

# Inicia la app web local y abre el navegador (Linux/macOS)

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1090
  . "$NVM_DIR/nvm.sh"
  nvm use --silent "${NODE_VERSION:-22}" >/dev/null 2>&1 || true
fi

URL="${APP_URL:-http://localhost:3000}"

echo "==> Iniciando Holy Course Bible en $URL"
echo "    (presiona Ctrl+C para detener)"

# Abrir navegador cuando el server responda (en background)
(
  for i in $(seq 1 60); do
    if curl -fsS "$URL" >/dev/null 2>&1; then
      if command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$URL" >/dev/null 2>&1 || true
      elif command -v open >/dev/null 2>&1; then
        open "$URL" >/dev/null 2>&1 || true
      fi
      exit 0
    fi
    sleep 1
  done
) &

pnpm run dev
