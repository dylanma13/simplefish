@echo off
setlocal
cd /d "%~dp0"
for /d %%D in ("%USERPROFILE%\.jdks\*21*") do if exist "%%D\bin\java.exe" set "PATH=%%D\bin;%PATH%"
where fnm >nul 2>nul
if not errorlevel 1 (
  for /f "delims=" %%I in ('fnm env --shell cmd') do call %%I
  call fnm use 26
)
where npm >nul 2>nul || goto setup
where java >nul 2>nul || goto setup
if not exist node_modules\vite\package.json (
  call npm ci --ignore-scripts
  if errorlevel 1 goto setup
)
call npm start
if errorlevel 1 goto setup
exit /b
:setup
echo Verify Java 21 and Node 22 or newer. See README.md for setup.
pause
