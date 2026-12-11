#!/usr/bin/env node
'use strict';
/*
 * Development runner for GazBoard with automatic hot reload:
 *   - Changes in src/ are handled live inside main.js (--dev): CSS files
 *     hot-swap in place without reloading the page; JS/HTML/locale edits
 *     reload the renderer ignoring cache while keeping Electron running.
 *   - Changes in main-process files (main.js, preload.js, updater.js,
 *     storage-location.js, soffice.js, msoffice.js, zsync.js, package.json,
 *     sync/**) automatically restart Electron.
 *   - Typing "rs" + Enter forces a manual restart at any time.
 *
 * Uses only Node's built-in modules — zero extra dependencies.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MAIN_FILES = new Set([
  'main.js',
  'preload.js',
  'storage-location.js',
  'updater.js',
  'soffice.js',
  'msoffice.js',
  'zsync.js',
  'package.json'
]);

let electronBin;
try {
  electronBin = require('electron');
} catch {
  console.error('[dev] Electron non trovato. Esegui "npm install" prima di avviare la modalita sviluppo.');
  process.exit(1);
}

const extraArgs = process.argv.slice(2);
let child = null;
let restarting = false;
let shuttingDown = false;
let restartTimer = null;
const watchers = [];

function killTree(proc) {
  if (!proc || proc.exitCode !== null || proc.killed) return;
  try { proc.kill(); } catch {}
  if (process.platform === 'win32' && proc.pid) {
    setTimeout(() => {
      if (proc.exitCode === null) {
        try { spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
      }
    }, 1500).unref();
  }
}

function startElectron() {
  if (shuttingDown) return;
  const env = { ...process.env, GAZBOARD_DEV_WATCH: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = ['.', '--dev', ...extraArgs];
  console.log('[dev] Avvio GazBoard in modalita sviluppo (hot reload attivo)...');
  console.log('[dev] Modifiche in src/ -> ricaricamento rapido | File main/sync -> riavvio automatico Electron');
  console.log('[dev] Scrivi "rs" + Invio per forzare un riavvio, oppure Ctrl+C per terminare.\n');

  child = spawn(electronBin, args, {
    cwd: ROOT,
    stdio: 'inherit',
    env
  });

  const current = child;
  current.on('error', (err) => {
    console.error('[dev] Errore durante l\'avvio di Electron:', err.message);
  });

  current.on('exit', (code, signal) => {
    if (child === current) child = null;
    if (shuttingDown) {
      cleanup();
      process.exit(0);
    }
    if (restarting) {
      restarting = false;
      startElectron();
      return;
    }
    if (code === 0 || signal === 'SIGINT' || signal === 'SIGTERM') {
      console.log('\n[dev] GazBoard chiuso.');
      cleanup();
      process.exit(0);
    }
    // Keep the dev watcher alive after a crash (e.g. a syntax error while editing)
    // so saving a fix automatically restarts Electron.
    console.error(`\n[dev] Electron terminato con codice ${code ?? signal}. In attesa di modifiche ai file per riavviare... (Ctrl+C per uscire)`);
  });
}

function scheduleRestart(reason) {
  if (shuttingDown) return;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    console.log(`\n[dev] Modifica rilevata (${reason}) — riavvio Electron...`);
    if (child && child.exitCode === null) {
      restarting = true;
      killTree(child);
    } else {
      startElectron();
    }
  }, 250);
}

function watchMainProcess() {
  // Watch root directory (non-recursive) for changes to main-process files
  try {
    const rootWatcher = fs.watch(ROOT, { persistent: true }, (_event, filename) => {
      if (!filename) return;
      const name = String(filename);
      if (MAIN_FILES.has(name)) scheduleRestart(name);
    });
    rootWatcher.on('error', (err) => console.warn('[dev] Watcher root:', err.message));
    watchers.push(rootWatcher);
  } catch (err) {
    console.warn('[dev] Impossibile osservare la cartella principale:', err.message);
  }

  // Watch sync/ directory for changes to LAN sync modules
  const syncDir = path.join(ROOT, 'sync');
  if (fs.existsSync(syncDir)) {
    try {
      const syncWatcher = fs.watch(syncDir, { recursive: true, persistent: true }, (_event, filename) => {
        if (!filename) return;
        const name = String(filename);
        if (name.endsWith('.js')) scheduleRestart(`sync/${name.replace(/\\/g, '/')}`);
      });
      syncWatcher.on('error', (err) => console.warn('[dev] Watcher sync/:', err.message));
      watchers.push(syncWatcher);
    } catch (err) {
      console.warn('[dev] Impossibile osservare sync/:', err.message);
    }
  }
}

function cleanup() {
  clearTimeout(restartTimer);
  for (const w of watchers) { try { w.close(); } catch {} }
  watchers.length = 0;
}

if (process.stdin && process.stdin.isTTY) {
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    if (String(chunk).trim().toLowerCase() === 'rs') scheduleRestart('riavvio manuale');
  });
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    shuttingDown = true;
    cleanup();
    if (child && child.exitCode === null) killTree(child);
    else process.exit(0);
  });
}

watchMainProcess();
startElectron();
