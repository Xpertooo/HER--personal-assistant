@echo off
setlocal EnableExtensions
title HER. - Build Installable App (Android APK / iOS Preview)

echo ============================================================
echo   HER. Cloud Build Assistant (EAS Build)
echo ============================================================
echo.

cd /d "%~dp0apps\mobile"
if errorlevel 1 (
  echo [ERROR] Could not find apps\mobile folder.
  goto :HOLD
)

echo [1/4] Checking node_modules...
if not exist "node_modules\expo-router\package.json" (
  echo       Installing mobile dependencies first...
  call npm install
  if errorlevel 1 goto :ERR_NPM
)

echo [2/4] Checking EAS CLI...
where eas >nul 2>nul
if errorlevel 1 (
  echo       Installing EAS CLI globally...
  call npm install -g eas-cli
  if errorlevel 1 goto :ERR_EAS
)

echo [3/4] Checking Expo login status...
call eas whoami >nul 2>nul
if errorlevel 1 (
  echo.
  echo       Please log in to your free Expo account:
  call eas login
  if errorlevel 1 goto :HOLD
)

echo.
echo [4/4] Choose which platform to build:
echo   [1] Android APK (install directly on any Android phone)
echo   [2] iOS Preview / Simulator build
echo.
set /p "CHOICE=Enter choice (1 or 2): "

set "EAS_NO_VCS=1"

if "%CHOICE%"=="1" (
  echo.
  echo Starting Android APK cloud build...
  call eas build -p android --profile preview --non-interactive
) else if "%CHOICE%"=="2" (
  echo.
  echo Starting iOS cloud build...
  call eas build -p ios --profile preview --non-interactive
) else (
  echo Invalid choice.
)

:HOLD
echo.
echo ============================================================
echo Press any key to close this window...
pause >nul
exit /b 0

:ERR_NPM
echo.
echo [ERROR] Failed to run 'npm install'. Check your internet connection.
goto :HOLD

:ERR_EAS
echo.
echo [ERROR] Failed to install EAS CLI.
goto :HOLD
