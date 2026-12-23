@echo off
setlocal
cd /d "%~dp0"
title DM40 Web - Stop with Ctrl+C
set "LAN="
for /f "delims=" %%A in ('powershell.exe -NoProfile -Command "$p=Get-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue; Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceIndex -in $p.InterfaceIndex -and $_.IPv4DefaultGateway -and $_.NetAdapter.HardwareInterface } | ForEach-Object { $_.IPv4Address.IPAddress } | Where-Object { $_ -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } | Select-Object -First 1"') do set "LAN=%%A"
if not defined LAN (
  echo No private LAN found. Local access only.
  DM40Web.exe --port 18440
) else (
  DM40Web.exe --port 18440 --lan %LAN%
)
if errorlevel 1 pause

