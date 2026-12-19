@echo off
rem Abre o Narrador (Google AI Studio TTS): painel local + Chrome da ferramenta.
cd /d "%~dp0"
set "NODE_EXE=node"
if exist "%~dp0runtime\node.exe" set "NODE_EXE=%~dp0runtime\node.exe"
"%NODE_EXE%" "%~dp0painel.mjs"
if errorlevel 1 pause
