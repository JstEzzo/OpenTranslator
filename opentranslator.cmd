@echo off
setlocal
if exist "%~dp0bin\node.exe" (
    "%~dp0bin\node.exe" "%~dp0src\cli\main.js" %*
) else (
    node "%~dp0src\cli\main.js" %*
)
exit /b %errorlevel%
