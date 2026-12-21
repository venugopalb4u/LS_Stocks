@echo off
rem Creates a sign-in account (or resets a password with: create-user.cmd password <name>)
cd /d "%~dp0backend"
if "%~1"=="" (set /p NAME=Username: ) else (set NAME=%~1)
if /i "%~1"=="password" (set MODE=password& set /p NAME=Username: ) else (set MODE=create)
.venv\Scripts\python.exe -m app.users %MODE% %NAME%
pause
