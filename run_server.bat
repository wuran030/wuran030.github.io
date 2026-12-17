@echo off
cd /d "%~dp0"
py -3 -m http.server 4000 --bind 127.0.0.1
