@echo off
setlocal
cd /d "%~dp0"
echo ==^> Holy Course Bible - setup (Windows)
powershell -ExecutionPolicy Bypass -File "%~dp0setup-windows.ps1"
if errorlevel 1 (
  echo.
  echo Setup fallo. Revisa el mensaje anterior.
  pause
  exit /b 1
)
echo.
pause
