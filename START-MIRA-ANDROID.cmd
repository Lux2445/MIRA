@echo off
cd /d "%~dp0"
node scripts\mobile-start.mjs
if errorlevel 1 pause
