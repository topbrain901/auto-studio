@echo off
cd /d "%~dp0"
set PYTHONUNBUFFERED=1

echo Installing dependencies...
py -m pip install -r requirements.txt -q

echo.
echo Starting Caption Stream server...
echo Load chrome-extension folder in Chrome: chrome://extensions
echo.
py caption_stream.py

pause
