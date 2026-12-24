@echo off
setlocal
cd /d "%~dp0"
title DM40 Web 1.2.0 - Local Preview
echo http://127.0.0.1:18441/
echo Press Ctrl+C to stop.
DM40Web.exe --port 18441
if errorlevel 1 pause
