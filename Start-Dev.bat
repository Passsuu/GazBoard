@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="

title GazBoard - Modalita Sviluppo (Hot Reload)

echo ==================================================
echo   GazBoard - Modalita Sviluppo (Hot Reload)
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERRORE] Node.js non e stato trovato nel PATH di sistema.
    echo Installa Node.js ^(versione LTS consigliata^) da: https://nodejs.org/
    echo Poi riavvia questo file con doppio clic.
    echo.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERRORE] npm non e stato trovato nel PATH di sistema.
    echo Reinstalla Node.js ^(include npm^) da: https://nodejs.org/
    echo.
    pause
    exit /b 1
)

if not exist "%~dp0node_modules\electron\package.json" (
    echo Dipendenze mancanti: installazione automatica in corso ^(npm install^)...
    echo.
    call npm install
    if errorlevel 1 (
        echo.
        echo [ERRORE] Installazione delle dipendenze fallita.
        echo Controlla la connessione internet e i messaggi sopra.
        echo.
        pause
        exit /b 1
    )
    echo.
)

call npm run dev:watch
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERRORE] La sessione di sviluppo e terminata con codice %EXIT_CODE%.
    echo.
    pause
)

exit /b %EXIT_CODE%
