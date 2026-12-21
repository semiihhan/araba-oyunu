@echo off
chcp 65001 >nul
cd /d "%~dp0"
if "%~1"=="" (
  echo Indirdigin araba dosyasini (.glb) bu ARABA-EKLE.bat dosyasinin USTUNE surukle birak.
  pause & exit /b
)
if not exist arac-ekle\node_modules (
  echo Ilk kurulum yapiliyor, 1-2 dakika surebilir...
  pushd arac-ekle & call npm install & popd
)
node arac-ekle\arac-ekle.mjs %*
echo.
pause
