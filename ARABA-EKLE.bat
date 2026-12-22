@echo off
cd /d "%~dp0"
if "%~1"=="" goto bos
where node >nul 2>nul
if errorlevel 1 goto nonode
if exist "arac-ekle\node_modules" goto hazir
echo Ilk kurulum yapiliyor, 1-2 dakika surebilir. Pencereyi kapatma...
cd arac-ekle
call npm install
cd ..
:hazir
node "arac-ekle\arac-ekle.mjs" %*
goto son
:bos
echo Indirdigin araba dosyasini (.glb) bu ARABA-EKLE.bat dosyasinin USTUNE surukle birak.
goto son
:nonode
echo HATA: Node.js kurulu degil. https://nodejs.org adresinden LTS surumunu kur, bilgisayari yeniden baslat, tekrar dene.
:son
echo.
pause
