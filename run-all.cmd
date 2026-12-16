@echo off
start "LS Stocks API" cmd /k "%~dp0run-backend.cmd"
start "LS Stocks Web" cmd /k "%~dp0run-frontend.cmd"
timeout /t 4 >nul
start http://localhost:5191

