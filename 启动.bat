@echo off
chcp 65001 >nul
title APE 启动器
cd /d "%~dp0"

echo.
echo   ============================================
echo    APE - Absolute Presentation Editor
echo   ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [错误] 没有找到 Node.js，请先安装。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo   首次运行，正在安装依赖，可能需要 1-3 分钟...
  call npm install
  if errorlevel 1 goto fail
)

echo   正在构建（约 5 秒）...
call npm run build
if errorlevel 1 goto fail

echo.
echo   正在启动，浏览器会自动打开 http://localhost:4173
echo.
echo   注意：这个窗口不要关。关掉它服务就停了。
echo --------------------------------------------
call npm run preview -- --port 4173 --strictPort --open
goto done

:fail
echo.
echo   [失败] 上面有报错信息，整段截图发给开发者。
echo.
pause
exit /b 1

:done
echo.
echo   服务已停止。
pause
