@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title RoadMap - сборка установщика

rem Права администратора нужны сборщику установщика для распаковки собственных инструментов
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Запрашиваю права администратора, нажмите Да в окне Windows...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

echo.
echo ===== RoadMap: сборка установщика =====
echo Папка: %cd%
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ОШИБКА] Не найден Node.js. Установите Node.js 22 LTS с сайта nodejs.org и запустите этот файл ещё раз.
  goto :end
)
for /f %%v in ('node -v') do set NODEVER=%%v
echo Версия Node.js: %NODEVER%
echo.

if not exist "node_modules\electron\path.txt" (
  echo [1/3] Установка зависимостей. Это займёт несколько минут...
  call npm install
)
if not exist "node_modules\electron\path.txt" (
  echo.
  echo Electron не скачался, пробую через зеркало 1...
  set "ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/"
  if exist "node_modules\electron" rmdir /s /q "node_modules\electron"
  call npm install
)
if not exist "node_modules\electron\path.txt" (
  echo.
  echo Пробую через зеркало 2...
  set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
  if exist "node_modules\electron" rmdir /s /q "node_modules\electron"
  call npm install
)
if not exist "node_modules\electron\path.txt" (
  echo.
  echo [ОШИБКА] Не удалось скачать Electron. Сфотографируйте это окно целиком и отправьте.
  goto :end
)

echo.
echo [2/3] Сборка установщика. В первый раз сборщик докачивает свои инструменты, это тоже несколько минут...
call npm run dist
if errorlevel 1 (
  echo.
  echo Сборка не удалась, пробую через зеркало инструментов...
  set "ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/"
  set "ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/"
  call npm run dist
)
if errorlevel 1 (
  echo.
  echo [ОШИБКА] Сборка не удалась. Сфотографируйте это окно целиком и отправьте.
  goto :end
)

echo.
echo [3/3] Готовлю чистую папку с установщиком...
set "OUT=%~dp0INSTALLER"
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
copy /y "release\RoadMap-Setup-*.exe" "%OUT%\" >nul
if not exist "%OUT%\RoadMap-Setup-*.exe" (
  echo [ОШИБКА] Установщик не найден в папке release.
  goto :end
)
rmdir /s /q "release"
echo.
echo Готово! Файл установщика лежит в папке INSTALLER, она сейчас откроется.
echo Именно этот один файл можно отправлять друзьям, больше ничего не нужно.
explorer "%OUT%"

:end
echo.
pause
