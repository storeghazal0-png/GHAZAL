// GHAZAL POS local node launcher (runs with the bundled runtime\node.exe).
//
// 1. PostgreSQL in %LOCALAPPDATA%\GhazalPOS\pgdata (first run: initdb + restore database\ghazal-full.sql)
// 2. Sync agent  (two-way sync with the website database)
// 3. Next.js app (the whole project) on http://127.0.0.1:<port>
// 4. The GHAZAL POS window, pointed at the local app
// Closing the POS window shuts everything down cleanly.

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_FILE = path.join(ROOT, 'config', 'local.env');
if (fs.existsSync(CONFIG_FILE)) process.loadEnvFile(CONFIG_FILE);

const DATA_DIR = process.env.GHAZAL_DATA_DIR || path.join(process.env.LOCALAPPDATA || ROOT, 'GhazalPOS');
const PGDATA = path.join(DATA_DIR, 'pgdata');
const LOG_DIR = path.join(DATA_DIR, 'logs');
const PG_BIN = path.join(ROOT, 'pgsql', 'bin');
// Either runtime\node.exe or the POS window's Electron binary started with
// ELECTRON_RUN_AS_NODE=1 (the package ships only Electron to save ~90 MB).
// Children inherit ELECTRON_RUN_AS_NODE, so they run as plain Node too.
const NODE = process.execPath;
const PG_PORT = Number(process.env.GHAZAL_DB_PORT || 5433);
const APP_PORT = Number(process.env.GHAZAL_APP_PORT || 3000);
const DB_NAME = 'ghazal';
const APP_URL = `http://127.0.0.1:${APP_PORT}`;
const POS_EXE = path.join(ROOT, 'pos-app', 'GHAZAL POS.exe');
const LOCK_FILE = path.join(DATA_DIR, 'launcher.lock');

fs.mkdirSync(LOG_DIR, { recursive: true });
const launcherLog = fs.createWriteStream(path.join(LOG_DIR, 'launcher.log'), { flags: 'a' });
function log(msg) {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  launcherLog.write(line + '\n');
}

function pgExe(name) { return path.join(PG_BIN, `${name}.exe`); }

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, ...opts });
  if (r.error) throw r.error;
  return r;
}

function dbPassword() {
  const file = path.join(DATA_DIR, 'db-password.txt');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(24).toString('base64url'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

function localDbUrl(db = DB_NAME) {
  return `postgresql://postgres:${encodeURIComponent(dbPassword())}@127.0.0.1:${PG_PORT}/${db}`;
}

const pgEnv = () => ({ ...process.env, PGPASSWORD: dbPassword(), PGHOST: '127.0.0.1', PGPORT: String(PG_PORT), PGUSER: 'postgres' });

function psql(args, db = 'postgres') {
  return run(pgExe('psql'), ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', db, ...args], { env: pgEnv(), maxBuffer: 64 * 1024 * 1024 });
}

// ----------------------------------------------------------------- PostgreSQL

function initCluster() {
  if (fs.existsSync(path.join(PGDATA, 'PG_VERSION'))) return;
  log('first run: creating the local database cluster…');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const pwFile = path.join(DATA_DIR, 'initdb-pw.tmp');
  fs.writeFileSync(pwFile, dbPassword());
  try {
    const r = run(pgExe('initdb'), ['-D', PGDATA, '-U', 'postgres', '--pwfile', pwFile, '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C']);
    if (r.status !== 0) throw new Error(`initdb failed: ${r.stderr || r.stdout}`);
  } finally {
    fs.rmSync(pwFile, { force: true });
  }
  fs.appendFileSync(path.join(PGDATA, 'postgresql.conf'), [
    '', '# GHAZAL POS local node',
    `port = ${PG_PORT}`,
    "listen_addresses = '127.0.0.1'",
    'max_connections = 60',
    'shared_buffers = 128MB',
    'work_mem = 8MB',
    "timezone = 'UTC'",
    "log_timezone = 'UTC'",
    '',
  ].join('\n'));
}

function pgRunning() {
  return run(pgExe('pg_ctl'), ['status', '-D', PGDATA]).status === 0;
}

function startPostgres() {
  if (pgRunning()) { log('PostgreSQL already running'); return; }
  log('starting PostgreSQL…');
  // stdio must be 'ignore': postgres inherits pg_ctl's handles and keeps them
  // open for its whole life, so piped output would never reach EOF.
  const r = run(pgExe('pg_ctl'), ['start', '-w', '-t', '60', '-D', PGDATA, '-l', path.join(LOG_DIR, 'postgres.log')], { stdio: 'ignore' });
  if (r.status !== 0 || !pgRunning()) throw new Error(`PostgreSQL did not start (see ${path.join(LOG_DIR, 'postgres.log')})`);
}

function stopPostgres() {
  if (!pgRunning()) return;
  log('stopping PostgreSQL…');
  run(pgExe('pg_ctl'), ['stop', '-m', 'fast', '-w', '-D', PGDATA]);
}

function ensureDatabase() {
  const exists = psql(['-tAc', `SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'`]).stdout.trim() === '1';
  const marker = path.join(DATA_DIR, 'database-restored.ok');
  if (!exists || !fs.existsSync(marker)) {
    const dump = path.join(ROOT, 'database', 'ghazal-full.sql');
    log(`restoring the store database from ${dump} …`);
    psql(['-c', `DROP DATABASE IF EXISTS ${DB_NAME}`]);
    const c = psql(['-c', `CREATE DATABASE ${DB_NAME}`]);
    if (c.status !== 0) throw new Error(`CREATE DATABASE failed: ${c.stderr}`);
    const r = psql(['-f', dump], DB_NAME);
    if (r.status !== 0) {
      psql(['-c', `DROP DATABASE IF EXISTS ${DB_NAME}`]);
      throw new Error(`restoring ghazal-full.sql failed: ${r.stderr.slice(0, 2000)}`);
    }
    fs.writeFileSync(marker, new Date().toISOString());
    log('database restored');
  }
  const s = psql(['-f', path.join(ROOT, 'system', 'sync-setup.sql')], DB_NAME);
  if (s.status !== 0) throw new Error(`sync-setup.sql failed: ${s.stderr}`);
}

// ----------------------------------------------------------------- services

const children = new Set();
let shuttingDown = false;

function supervise(name, args, env, cwd) {
  const out = fs.createWriteStream(path.join(LOG_DIR, `${name}.log`), { flags: 'a' });
  let restarts = 0;
  const start = () => {
    const child = spawn(NODE, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    child.on('exit', (code) => {
      children.delete(child);
      if (shuttingDown) return;
      restarts++;
      const delay = Math.min(30000, 1000 * restarts);
      log(`${name} exited (code ${code}), restarting in ${delay / 1000}s`);
      setTimeout(start, delay);
    });
  };
  start();
}

function appEnv() {
  return {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(APP_PORT),
    HOSTNAME: '127.0.0.1',
    DATABASE_URL: localDbUrl(),
    DIRECT_URL: localDbUrl(),
    DB_POOL_MAX: '10',
    GHAZAL_LOCAL_NODE: '1',
    NEXT_TELEMETRY_DISABLED: '1',
  };
}

function httpStatus(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 3000 }, (res) => { res.resume(); resolve(res.statusCode || 0); });
    req.on('timeout', () => { req.destroy(); resolve(0); });
    req.on('error', () => resolve(0));
  });
}

async function waitForApp(timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const code = await httpStatus(`${APP_URL}/pos/login`);
    if (code && code < 500) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('shutting down…');
  for (const c of children) c.kill();
  try {
    // Last push so the day's sales reach the website before the database stops.
    const r = run(NODE, [path.join(ROOT, 'system', 'sync-agent.mjs')], {
      cwd: path.join(ROOT, 'system'),
      env: { ...process.env, LOCAL_DATABASE_URL: localDbUrl(), GHAZAL_SYNC_ONCE: '1' },
      timeout: 45000,
    });
    log(`final sync ${r.status === 0 ? 'done' : 'did not finish (will continue on next start)'}`);
  } catch (e) { log(`final sync: ${e.message}`); }
  try { stopPostgres(); } catch (e) { log(`stop PostgreSQL: ${e.message}`); }
  fs.rmSync(LOCK_FILE, { force: true });
  setTimeout(() => process.exit(code), 500);
}

function otherLauncherAlive() {
  try {
    const pid = Number(fs.readFileSync(LOCK_FILE, 'utf8'));
    if (pid && pid !== process.pid) { process.kill(pid, 0); return true; }
  } catch { /* no lock or dead pid */ }
  return false;
}

function openPosWindow() {
  if (fs.existsSync(POS_EXE)) {
    return spawn(POS_EXE, [], {
      cwd: path.dirname(POS_EXE),
      env: (() => {
        const env = { ...process.env, GHAZAL_POS_URL: `${APP_URL}/pos/cashier` };
        delete env.ELECTRON_RUN_AS_NODE; // the window must start as a real Electron app
        return env;
      })(),
      detached: false,
      stdio: 'ignore',
    });
  }
  log(`POS window not found at ${POS_EXE}; opening the default browser instead`);
  spawn('cmd', ['/c', 'start', '', `${APP_URL}/pos/cashier`], { windowsHide: true, stdio: 'ignore' });
  return null;
}

// ----------------------------------------------------------------- main

async function main() {
  log(`GHAZAL POS local node — package ${ROOT}`);
  if (otherLauncherAlive()) {
    log('local system already running: opening another POS window');
    openPosWindow();
    return;
  }
  fs.writeFileSync(LOCK_FILE, String(process.pid));
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  initCluster();
  startPostgres();
  ensureDatabase();

  supervise('sync', [path.join(ROOT, 'system', 'sync-agent.mjs')], {
    ...process.env,
    LOCAL_DATABASE_URL: localDbUrl(),
  }, path.join(ROOT, 'system'));

  supervise('app', [path.join(ROOT, 'app', 'server.js')], appEnv(), path.join(ROOT, 'app'));

  log(`waiting for the local app at ${APP_URL} …`);
  if (!(await waitForApp())) {
    log(`the local app did not answer; see ${path.join(LOG_DIR, 'app.log')}`);
  } else {
    log('local app ready');
  }

  if (process.env.GHAZAL_NO_WINDOW === '1') {
    log('GHAZAL_NO_WINDOW=1: services running without a POS window (Ctrl+C to stop)');
    return;
  }
  const win = openPosWindow();
  if (win) {
    win.on('exit', () => { log('POS window closed'); shutdown(0); });
  } else {
    log('press Ctrl+C in this window to stop the local system');
  }
}

main().catch((err) => {
  log(`FATAL: ${err.stack || err.message}`);
  shutdown(1);
});
