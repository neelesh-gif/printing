@echo off
title Davalath Printers - Customer & Admin Websites
cd /d "%~dp0"
set "PY_EXE=python"
if exist "..\printing website\.venv\Scripts\python.exe" set "PY_EXE=..\printing website\.venv\Scripts\python.exe"
if exist ".venv\Scripts\python.exe" set "PY_EXE=.venv\Scripts\python.exe"
echo Starting Davalath Printers Customer Portal (http://127.0.0.1:5000) & Admin Portal (http://127.0.0.1:5001)...
"%PY_EXE%" run_all.py
pause
