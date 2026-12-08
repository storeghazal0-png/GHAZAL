// Builds the cashier-PC package: GHAZAL-POS-Local-<date>.zip
//
// Prerequisites (see pos-local/README.md):
//   1. GHAZAL_LOCAL_BUILD=1 next build        -> .next/standalone
//   2. desktop: electron-builder --win dir    -> desktop/release/win-unpacked
//   3. PostgreSQL 17 Windows binaries extracted to pos-local-build/pg-extract/pgsql
//
// Usage: node pos-local/build-package.mjs [--no-dump] [--no-credentials]
//   --no-dump         reuse pos-local-build/sql/cloud-full.sql instead of dumping the cloud DB
//   --no-credentials  leave CLOUD_DATABASE_URL empty (set it on the cashier PC by hand)
//
// The output contains the store's data and (unless --no-credentials) the cloud
// database connection string. It is written to pos-local-build/ (git-ignored),
// never to public/. Do not upload it anywhere public.

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { sanitizeDump, EXCLUDED_DATA_TABLES } from './sql-sanitize.mjs';
import { flattenStandaloneModules, shimNextExternalAliases } from './flatten-modules.mjs';

const REPO = path.resolve(import.meta.dirname, '..');
const WORK = path.join(REPO, 'pos-local-build');
const PG_SRC = path.join(WORK, 'pg-extract', 'pgsql');
const STAMP = new Date().toISOString().slice(0, 10);
const NAME = `GHAZAL-POS-Local-${STAMP}`;
const OUT = path.join(WORK, NAME);
const ZIP = path.join(WORK, `${NAME}.zip`);
const args = new Set(process.argv.slice(2));

const step = (msg) => console.log(`\n== ${msg}`);
function must(cond, msg) { if (!cond) { console.error(`ERROR: ${msg}`); process.exit(1); } }
function copy(src, dest, filter) { fs.cpSync(src, dest, { recursive: true, dereference: true, filter }); }

try { process.loadEnvFile(path.join(REPO, '.env.local')); } catch { /* optional */ }
try { process.loadEnvFile(path.join(REPO, '.env')); } catch { /* optional */ }
const cloudUrl = process.env.DIRECT_URL || process.env.DATABASE_URL || '';

// ------------------------------------------------------------ checks
step('checking inputs');
const standalone = path.join(REPO, '.next', 'standalone');
const electronDir = path.join(REPO, 'desktop', 'release', 'win-unpacked');
must(fs.existsSync(path.join(standalone, 'server.js')), 'missing .next/standalone/server.js — run: GHAZAL_LOCAL_BUILD=1 npx next build');
must(fs.existsSync(path.join(PG_SRC, 'bin', 'postgres.exe')), `missing PostgreSQL binaries in ${PG_SRC}`);
must(fs.existsSync(path.join(electronDir, 'GHAZAL POS.exe')), 'missing desktop/release/win-unpacked — run electron-builder --win dir in desktop/');
fs.rmSync(OUT, { recursive: true, force: true, maxRetries: 10, retryDelay: 1000 });
fs.mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------ app (whole Next.js project)
step('copying the Next.js standalone app');
const standaloneNm = path.join(standalone, 'node_modules');
copy(standalone, path.join(OUT, 'app'), (src) => !/[\\/]\.env[^\\/]*$/.test(src) && !/\.bat$/i.test(src) && !src.startsWith(standaloneNm));
flattenStandaloneModules(standaloneNm, path.join(OUT, 'app', 'node_modules'), console.log);
shimNextExternalAliases(path.join(OUT, 'app', '.next', 'node_modules'), console.log);
copy(path.join(REPO, '.next', 'static'), path.join(OUT, 'app', '.next', 'static'));
copy(path.join(REPO, 'public'), path.join(OUT, 'app', 'public'), (src) => !src.includes(`${path.sep}downloads`) && !/\.(zip|exe|sql)$/i.test(src));
for (const f of fs.readdirSync(path.join(OUT, 'app'))) {
  if (f.startsWith('.env')) fs.rmSync(path.join(OUT, 'app', f), { force: true });
}
// Website installers under public/downloads (100+ MB) are not needed on the PC;
// the standalone output carries its own copy of public/, so remove it here.
fs.rmSync(path.join(OUT, 'app', 'public', 'downloads'), { recursive: true, force: true });

// ------------------------------------------------------------ database engine
// No separate Node.js: START-GHAZAL-POS.bat runs the launcher with the POS
// window's Electron binary in ELECTRON_RUN_AS_NODE mode (saves ~90 MB).
step('copying PostgreSQL (server, psql, pg_dump only)');
const PG_SKIP_BIN = new Set([
  'stackbuilder.exe', 'ecpg.exe', 'pgbench.exe', 'pg_upgrade.exe', 'pg_rewind.exe', 'pg_receivewal.exe',
  'pg_basebackup.exe', 'pg_recvlogical.exe', 'pg_combinebackup.exe', 'pg_walsummary.exe', 'pg_waldump.exe',
  'pg_amcheck.exe', 'clusterdb.exe', 'vacuumdb.exe', 'reindexdb.exe', 'pg_checksums.exe',
  'pg_test_fsync.exe', 'pg_test_timing.exe', 'libcurl.dll', 'libxslt.dll',
]);
for (const dir of ['bin', 'lib', 'share']) {
  copy(path.join(PG_SRC, dir), path.join(OUT, 'pgsql', dir), (src) => {
    const rel = path.relative(PG_SRC, src).toLowerCase();
    const base = path.basename(src).toLowerCase();
    if (dir === 'bin' && (PG_SKIP_BIN.has(base) || base.startsWith('wx'))) return false; // StackBuilder GUI
    if (base.endsWith('.lib') || base.endsWith('.a')) return false;                     // link-time libraries
    if (rel.startsWith(path.join('lib', 'pgxs'))) return false;                          // extension build kit
    if (rel.startsWith(path.join('share', 'locale'))) return false;                      // message translations
    return true;
  });
}

// ------------------------------------------------------------ launcher + sync agent
step('bundling launcher and sync agent');
const esbuildDir = fs.readdirSync(path.join(REPO, 'node_modules', '.pnpm')).find((d) => /^esbuild@\d/.test(d));
must(esbuildDir, 'esbuild not found in node_modules/.pnpm');
const esbuild = await import(pathToFileURL(path.join(REPO, 'node_modules', '.pnpm', esbuildDir, 'node_modules', 'esbuild', 'lib', 'main.js')).href);
fs.mkdirSync(path.join(OUT, 'system'));
await esbuild.build({
  entryPoints: [path.join(import.meta.dirname, 'sync-agent.mjs')],
  outfile: path.join(OUT, 'system', 'sync-agent.mjs'),
  bundle: true, platform: 'node', format: 'esm', target: 'node20',
  nodePaths: [path.join(REPO, 'node_modules')],
  external: ['pg-native'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});
fs.copyFileSync(path.join(import.meta.dirname, 'launcher.mjs'), path.join(OUT, 'system', 'launcher.mjs'));
fs.copyFileSync(path.join(import.meta.dirname, 'sql', 'sync-setup.sql'), path.join(OUT, 'system', 'sync-setup.sql'));

// ------------------------------------------------------------ SQL file
step('preparing database/ghazal-full.sql');
const rawDump = path.join(WORK, 'sql', 'cloud-full.sql');
if (!args.has('--no-dump')) {
  must(cloudUrl, 'DIRECT_URL / DATABASE_URL not set in .env.local or .env');
  fs.mkdirSync(path.dirname(rawDump), { recursive: true });
  const u = new URL(cloudUrl);
  const r = spawnSync(path.join(PG_SRC, 'bin', 'pg_dump.exe'), [
    '--schema=public', '--no-owner', '--no-privileges', '--no-comments',
    ...EXCLUDED_DATA_TABLES.map((t) => `--exclude-table-data=public."${t}"`),
    '-f', rawDump,
  ], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env, PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username),
      PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1) || 'postgres', PGSSLMODE: 'require',
    },
  });
  must(r.status === 0, 'pg_dump of the cloud database failed');
}
must(fs.existsSync(rawDump), `missing ${rawDump}`);
fs.mkdirSync(path.join(OUT, 'database'));
fs.writeFileSync(path.join(OUT, 'database', 'ghazal-full.sql'), sanitizeDump(fs.readFileSync(rawDump, 'utf8')));
fs.copyFileSync(path.join(import.meta.dirname, 'sql', 'sync-setup.sql'), path.join(OUT, 'database', 'sync-setup.sql'));

// ------------------------------------------------------------ config
step('writing config/local.env');
fs.mkdirSync(path.join(OUT, 'config'));
const includeCreds = !args.has('--no-credentials');
fs.writeFileSync(path.join(OUT, 'config', 'local.env'), [
  '# GHAZAL POS local node configuration. Keep this file private.',
  '# Website (cloud) database used for two-way sync. Leave empty to run fully offline.',
  `CLOUD_DATABASE_URL=${includeCreds ? cloudUrl : ''}`,
  '# Seconds between sync cycles = SYNC_INTERVAL_MS / 1000',
  'SYNC_INTERVAL_MS=20000',
  '# Session signing secret for the local app (unique per package).',
  `SESSION_SECRET=${crypto.randomBytes(48).toString('base64url')}`,
  'PUBLIC_APP_URL=https://www.ghazal-mackup.com',
  'GHAZAL_TERMINAL_CODE=T1',
  'GHAZAL_APP_PORT=3000',
  'GHAZAL_DB_PORT=5433',
  '',
].join('\r\n'));

// ------------------------------------------------------------ POS window + start files
step('copying the GHAZAL POS window (Electron)');
// Keep only Arabic and English Chromium UI locales (saves ~40 MB).
copy(electronDir, path.join(OUT, 'pos-app'), (src) => {
  const parent = path.basename(path.dirname(src)).toLowerCase();
  const base = path.basename(src).toLowerCase();
  return !(parent === 'locales' && base.endsWith('.pak') && !['ar.pak', 'en-us.pak'].includes(base));
});
for (const f of ['START-GHAZAL-POS.bat', 'STOP-GHAZAL-POS.bat', 'README-AR.txt']) {
  fs.copyFileSync(path.join(import.meta.dirname, 'templates', f), path.join(OUT, f));
}

// ------------------------------------------------------------ zip
step(`creating ${path.basename(ZIP)}`);
fs.rmSync(ZIP, { force: true });
// 7-Zip's max-level deflate is noticeably smaller than Windows tar; the result
// is still a normal .zip that Windows Explorer opens. Fall back to tar.
const sevenZip = path.join(process.env.ProgramFiles || 'C:\\Program Files', '7-Zip', '7z.exe');
const z = fs.existsSync(sevenZip)
  ? spawnSync(sevenZip, ['a', '-tzip', '-mx=9', '-mmt=on', ZIP, NAME], { cwd: WORK, stdio: ['ignore', 'ignore', 'inherit'] })
  : spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', ZIP, '-C', WORK, NAME], { stdio: 'inherit' });
must(z.status === 0, 'zip creation failed');
const mb = (fs.statSync(ZIP).size / 1024 / 1024).toFixed(1);
console.log(`\nDone: ${ZIP} (${mb} MB)`);
