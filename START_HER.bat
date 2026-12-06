@echo off
setlocal EnableExtensions
title HER. - Start Android App (Expo Go)

echo ============================================================
echo   HER. Mobile App Launcher for Windows + Android (Expo Go)
echo ============================================================
echo.

cd /d "%~dp0"
if not exist "apps\mobile\package.json" (
  echo [ERROR] Could not find "apps\mobile\package.json".
  echo Make sure START_HER.bat is in the root project folder right next to "apps".
  goto :HOLD
)

cd /d "%~dp0apps\mobile"

echo [1/4] Checking Node.js and npm...
where node >nul 2>nul
if errorlevel 1 goto :ERR_NODE

where npm >nul 2>nul
if errorlevel 1 goto :ERR_NODE

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
for /f "delims=" %%v in ('npm -v') do set "NPM_VER=%%v"
echo       Found Node.js %NODE_VER% and npm %NPM_VER%.
echo.

echo [2/4] Checking apps\mobile\.env configuration...
if exist ".env" goto :CHECK_ENV

if exist ".env.txt" (
  echo       Found ".env.txt" - renaming to ".env"...
  ren ".env.txt" ".env"
  goto :CHECK_ENV
)

echo       apps\mobile\.env does not exist on this PC yet.
echo       Let us create it right here (find both in Supabase - Project Settings - API):
echo.
set "INPUT_URL="
set "INPUT_KEY="
set /p "INPUT_URL=      1. Paste Supabase Project URL (https://YOUR-REF.supabase.co): "
set /p "INPUT_KEY=      2. Paste Supabase Publishable Key (sb_publishable_...): "
echo.

node -e "const fs=require('fs');const clean=s=>String(s||'').trim().split(String.fromCharCode(34)).join('').split(String.fromCharCode(39)).join('');const url=clean(process.env.INPUT_URL),key=clean(process.env.INPUT_KEY);if(url.slice(0,8)!=='https://'||url.indexOf('supabase.com/dashboard')>=0||url.indexOf('your-project-ref')>=0){console.error('[ERROR] Invalid URL. Use your API URL like https://xxxxx.supabase.co');process.exit(1);}if(key.length<10||key.slice(0,10)==='sb_secret_'||key.indexOf('your-supabase')>=0){console.error('[ERROR] Invalid key. Use your public sb_publishable_... key only.');process.exit(1);}fs.writeFileSync('.env','EXPO_PUBLIC_SUPABASE_URL='+url+'\nEXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='+key+'\n','utf8');console.log('      Created apps\\mobile\\.env successfully!');"
if errorlevel 1 goto :HOLD

:CHECK_ENV
echo       Found apps\mobile\.env.
echo.

echo [3/4] Checking mobile packages...
if not exist "node_modules\expo\package.json" goto :INSTALL_DEPS
if not exist "node_modules\@expo\ngrok\package.json" goto :INSTALL_DEPS
echo       Dependencies already installed.
echo.
goto :START_EXPO

:INSTALL_DEPS
echo       Installing mobile packages (this may take 1-3 minutes)...
call npm install
if errorlevel 1 goto :ERR_NPM
echo       Packages installed successfully.
echo.

:START_EXPO
set "EXPO_NO_TELEMETRY=1"
echo [4/4] Starting Expo development server with tunnel mode...
echo.
echo   HOW TO OPEN HER. ON YOUR ANDROID PHONE:
echo   1. Install "Expo Go" from Google Play Store on your phone.
echo   2. Wait for the QR code to appear below (10-30 seconds).
echo   3. Open Expo Go on Android and tap "Scan QR code".
echo   4. Keep THIS window open while using the app.
echo.
echo   Starting Metro + tunnel now...
echo ============================================================
echo.

call npx expo start --tunnel ngrok
if not errorlevel 1 goto :DONE

echo.
echo [Notice] Tunnel mode did not connect. Trying standard Wi-Fi mode...
call npx expo start
goto :DONE

:ERR_NODE
echo.
echo [ERROR] Node.js is not installed or not in your Windows PATH.
echo Please install Node.js LTS from https://nodejs.org and try again.
goto :HOLD

:ERR_NPM
echo.
echo [ERROR] Failed to npm install packages. Check your internet connection.
goto :HOLD

:DONE
echo.
echo Expo server stopped.

:HOLD
echo.
echo ============================================================
echo Press any key to close this window...
pause >nul
exit /b 0
