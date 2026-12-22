@echo off
chcp 65001 >nul
cd /d "%~dp0"
node muzik\muzik-guncelle.mjs
echo.
echo Simdi VS Code'da Commit + Sync Changes yap.
pause
