@echo off
setlocal
chcp 65001 >nul
title GrønnBank brukerstøtte

where node >nul 2>&1
if errorlevel 1 (
    echo Fant ikke Node.js. Installer Node.js 24 LTS og åpne filen igjen.
    echo Trykk en tast for å lukke vinduet.
    pause >nul
    exit /b 1
)

node "%~dp0start-local.js" %*
if errorlevel 1 (
    echo.
    echo Trykk en tast for å lukke vinduet.
    pause >nul
    exit /b 1
)
