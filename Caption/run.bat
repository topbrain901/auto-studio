@echo off
cd /d "%~dp0"
set PYTHONUNBUFFERED=1

echo Installing dependencies (first run only)...
py -m pip install -r requirements.txt -q

echo.
echo Starting Caption Clipper...
py -u caption_clipper.py

pause
