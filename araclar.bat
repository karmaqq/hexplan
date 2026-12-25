@echo off
chcp 65001 >nul
cd /d "%~dp0"
if "%~1"=="" (
  start "Hexplan Panel" /min node araclar.mjs panel
) else (
  node araclar.mjs %*
  pause
)
