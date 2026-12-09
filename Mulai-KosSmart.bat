@echo off
title KosSmart AI Server
cd /d "%~dp0"
echo ====================================================
echo   Menyalakan KosSmart AI (Backend + Frontend)...
echo   Jangan tutup jendela ini selama memakai aplikasi.
echo ====================================================
start "" http://localhost:3000
node backend\server.js
pause
