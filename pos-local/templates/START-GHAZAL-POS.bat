@echo off
chcp 65001 > nul
title GHAZAL POS - Local System
cd /d "%~dp0"
echo ===================================================
echo   GHAZAL POS - starting the local cashier system
echo   (database + app + sync). Keep this window open.
echo ===================================================
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" "%~dp0system\launcher.mjs"
) else (
  set ELECTRON_RUN_AS_NODE=1
  "%~dp0pos-app\GHAZAL POS.exe" "%~dp0system\launcher.mjs"
)
if errorlevel 1 (
  echo.
  echo Startup failed. Logs: %LOCALAPPDATA%\GhazalPOS\logs
  pause
)
