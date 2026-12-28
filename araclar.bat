@echo off
chcp 65001 >nul
cd /d "%~dp0"
start "Hexplan Panel" /min node araclar.mjs panel
