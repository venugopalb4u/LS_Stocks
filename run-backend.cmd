@echo off
cd /d "%~dp0backend"
.venv\Scripts\uvicorn app.main:app --reload --port 8201

