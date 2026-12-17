@echo off
rem Yimaoguan - local dev server launcher (portable Node, no system install needed)
rem Double-click this file, then open http://localhost:5173 in your browser.
rem Keep this window open while using the site; press Ctrl+C to stop.

set "NODE_HOME=C:\Users\Mumuzi\.local\lib\node-v22.24.0-win-x64"
if not exist "%NODE_HOME%\node.exe" (
  echo [ERROR] Portable Node not found at %NODE_HOME%
  echo Edit NODE_HOME in this file so it points to the folder that contains node.exe.
  pause
  exit /b 1
)
set "PATH=%NODE_HOME%;%PATH%"
cd /d "%~dp0"
call npm run dev
pause
