@echo off
REM NEXA S7.3 - duplo clique. Usa PowerShell apenas para esta execucao; nao altera a politica de execucao do computador.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Run-NEXA-S73.ps1" %*
if errorlevel 1 (
  echo.
  echo O executor terminou com erro ou foi bloqueado por politica do computador ^(codigo %errorlevel%^).
  echo Nao altere politicas nem desative antivirus. Envie ao responsavel a mensagem acima.
)
pause
