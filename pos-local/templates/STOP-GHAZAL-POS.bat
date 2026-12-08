@echo off
cd /d "%~dp0"
echo Stopping GHAZAL POS local system...
rem Closing the window lets the launcher run a final sync and stop the database.
taskkill /IM "GHAZAL POS.exe" >nul 2>&1
timeout /t 45 >nul
taskkill /IM "GHAZAL POS.exe" /F >nul 2>&1
"%~dp0pgsql\bin\pg_ctl.exe" stop -m fast -D "%LOCALAPPDATA%\GhazalPOS\pgdata"
echo Done.
timeout /t 3 >nul
