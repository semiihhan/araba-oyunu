@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node "muzik\muzik-guncelle.mjs"
echo.
echo Simdi VS Code da Commit + Sync Changes yap.
goto son
:nonode
echo HATA: Node.js kurulu degil. https://nodejs.org adresinden LTS surumunu kur, bilgisayari yeniden baslat, tekrar dene.
:son
pause
