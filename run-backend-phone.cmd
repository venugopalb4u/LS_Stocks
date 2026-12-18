@echo off
rem Listens on every network address so a phone on the same Wi-Fi can reach the API (the LS Stocks Android app)
cd /d "%~dp0backend"
.venv\Scripts\uvicorn app.main:app --host 0.0.0.0 --port 8201
