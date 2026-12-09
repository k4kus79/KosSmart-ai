@echo off
title Upload KosSmart AI ke GitHub
cd /d "%~dp0"
echo ====================================================
echo   Mengirim KosSmart AI ke GitHub (k4kus79/KosSmart-ai)
echo   Jika muncul jendela login GitHub, klik Sign in!
echo ====================================================
git push -u origin main
echo.
if %errorlevel% equ 0 (
  echo [BERHASIL] Semua kode sudah ter-upload ke GitHub!
  echo Silakan cek: https://github.com/k4kus79/KosSmart-ai
) else (
  echo [GAGAL] Pastikan Anda sudah login ke akun GitHub k4kus79.
)
pause
