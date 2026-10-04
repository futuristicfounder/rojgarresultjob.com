@echo off
rem Double-click to add the newest posts (facts only, official links) to the site.
rem Existing posts are never changed. Posts you deleted never come back.
cd /d "%~dp0"
echo.
echo  Checking for new posts... (takes 1-3 minutes)
echo.
call npm run import --silent
echo.
set /p PUSH= Publish these to the live site now? (y/n):
if /i not "%PUSH%"=="y" (
  echo  Not published. Check them at http://localhost:4321 or in /admin, then run this again.
  pause
  exit /b
)
git add src/content/posts scripts/import-seen.json
git commit -m "content: import new posts"
git push
echo.
echo  Done. The site updates in a few minutes.
pause
