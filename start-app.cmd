@echo off
setlocal
cd /d "%~dp0"
set "APP_URL=http://localhost:3000"

echo ==^> Iniciando Holy Course Bible en %APP_URL%
echo     (cierra esta ventana o presiona Ctrl+C para detener)
echo.

REM Abre el navegador tras unos segundos
start "" cmd /c "timeout /t 5 /nobreak >nul & start "" %APP_URL%"

pnpm run dev
if errorlevel 1 (
  echo.
  echo La app termino con error.
  pause
)
