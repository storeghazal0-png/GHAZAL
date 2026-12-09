// GHAZAL POS local node — two-way sync between the cashier PC database and the
// cloud (website) database.
//
//   push:  local changes captured by triggers in ghazal_sync.outbox are upserted
//          into the cloud, parents before children (FK order).
//   pull:  each synced table is compared by checksums (table -> 256 buckets ->
//          rows) and only differing rows are copied down; rows deleted in the
//          cloud are deleted locally. Rows with unpushed local changes are left
//          alone until they have been pushed.
//   pool:  keeps a stock of invoice numbers reserved from the cloud sequence.
//
// Env: LOCAL_DATABASE_URL, CLOUD_DATABASE_URL, SYNC_INTERVAL_MS (default 20000),
//      GHAZAL_SYNC_ONCE=1 (single cycle, for tests).

import pg from 'pg';

const { Client } = pg;

// Tables that stay on the PC only (auth sessions, rate limits, telemetry, imports).
const LOCAL_ONLY = new Set([
  'Session', 'LoginAttempt', 'RateLimitEvent', 'PendingMfaChallenge',
  'SystemUsageSnapshot', 'SystemUsageAlert', 'ImportJob', 'ImportJobRow',
]);
// Cloud is the only source of truth for accounts and permissions: local
// changes (failed-login counters etc.) are never pushed and get overwritten.
const PULL_ONLY = new Set(['Employee', 'Role', 'Permission', 'RolePermission', 'EmployeePermission']);

const INTERVAL_MS = Math.max(5000, Number(process.env.SYNC_INTERVAL_MS || 20000));
const POOL_LOW_WATER = 150;
const POOL_BATCH = 300;
const ONCE = process.env.GHAZAL_SYNC_ONCE === '1';

const q = (ident) => '"' + String(ident).replace(/"/g, '""') + '"';
const log = (...args) => console.log(new Date().toISOString(), '[sync]', ...args);
const warn = (...args) => console.warn(new Date().toISOString(), '[sync]', ...args);

function cloudClient() {
  const url = process.env.CLOUD_DATABASE_URL;
  if (!url) return null;
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  return new Client({
    connectionString: url,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000,
    keepAlive: true,
    statement_timeout: 60000,
    application_name: 'ghazal-pos-sync',
  });
}

function localClient() {
  return new Client({
    connectionString: process.env.LOCAL_DATABASE_URL || 'postgresql://postgres@127.0.0.1:5433/ghazal',
    application_name: 'ghazal-pos-sync',
  });
}

async function prepareSession(client) {
  await client.query(`SET TimeZone = 'UTC'; SET DateStyle = 'ISO, YMD'; SET extra_float_digits = 1; SET search_path = public`);
}

// ---------------------------------------------------------------- metadata

async function readTables(client) {
  const cols = await client.query(`
    SELECT c.relname AS tbl, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS type, a.attnum
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
    ORDER BY c.relname, a.attnum`);
  const pks = await client.query(`
    SELECT c.relname AS tbl, a.attname AS col, array_position(i.indkey::int2[], a.attnum) AS pos
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
    WHERE n.nspname = 'public' AND i.indisprimary
    ORDER BY c.relname, pos`);
  const tables = new Map();
  for (const r of cols.rows) {
    if (!tables.has(r.tbl)) tables.set(r.tbl, { name: r.tbl, columns: [], types: {}, pk: [] });
    const t = tables.get(r.tbl);
    t.columns.push(r.col);
    t.types[r.col] = r.type;
  }
  for (const r of pks.rows) tables.get(r.tbl)?.pk.push(r.col);
  return tables;
}

async function readFkOrder(client, names) {
  const fks = await client.query(`
    SELECT c.relname AS child, p.relname AS parent
    FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid
    JOIN pg_class p ON p.oid = k.confrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE k.contype = 'f' AND n.nspname = 'public'`);
  const deps = new Map(names.map((n) => [n, new Set()]));
  for (const { child, parent } of fks.rows) {
    if (deps.has(child) && deps.has(parent) && child !== parent) deps.get(child).add(parent);
  }
  const order = [];
  const seen = new Set();
  const visit = (n, stack = new Set()) => {
    if (seen.has(n) || stack.has(n)) return;
    stack.add(n);
    for (const p of deps.get(n) || []) visit(p, stack);
    stack.delete(n);
    seen.add(n);
    order.push(n);
  };
  for (const n of [...names].sort()) visit(n);
  return order; // parents first
}

// Build the per-table sync plan from both catalogs. Columns missing locally
// (cloud schema moved ahead) are added as nullable so pulls keep working.
async function buildPlan(local, cloud) {
  let localTables = await readTables(local);
  const cloudTables = await readTables(cloud);

  for (const [name, ct] of cloudTables) {
    const lt = localTables.get(name);
    if (!lt || LOCAL_ONLY.has(name)) continue;
    for (const col of ct.columns) {
      if (!lt.columns.includes(col)) {
        warn(`schema drift: adding column ${name}.${col} (${ct.types[col]}) locally`);
        await local.query(`ALTER TABLE ${q(name)} ADD COLUMN IF NOT EXISTS ${q(col)} ${ct.types[col]}`);
      }
    }
  }
  localTables = await readTables(local);

  const plan = [];
  for (const [name, lt] of localTables) {
    if (LOCAL_ONLY.has(name)) continue;
    const ct = cloudTables.get(name);
    if (!ct) { warn(`table ${name} missing in cloud, skipped`); continue; }
    if (!lt.pk.length) { warn(`table ${name} has no primary key, skipped`); continue; }
    const columns = lt.columns.filter((c) => ct.columns.includes(c));
    plan.push({ name, pk: lt.pk, columns, types: lt.types, pullOnly: PULL_ONLY.has(name) });
  }
  const order = await readFkOrder(local, plan.map((t) => t.name));
  const byName = new Map(plan.map((t) => [t.name, t]));
  return order.map((n) => byName.get(n)).filter(Boolean);
}

async function ensureTriggers(local, plan) {
  for (const t of plan) {
    const trg = q(`ghazal_sync_${t.name}`.slice(0, 63));
    await local.query(`DROP TRIGGER IF EXISTS ${trg} ON ${q(t.name)}`);
    if (t.pullOnly) continue;
    const args = t.pk.map((c) => `'${c.replace(/'/g, "''")}'`).join(', ');
    await local.query(
      `CREATE TRIGGER ${trg} AFTER INSERT OR UPDATE OR DELETE ON ${q(t.name)}
       FOR EACH ROW EXECUTE FUNCTION ghazal_sync.capture(${args})`);
  }
}

// ---------------------------------------------------------------- SQL helpers

const pkExpr = (t) => (t.pk.length === 1
  ? `t.${q(t.pk[0])}::text`
  : `concat_ws('|', ${t.pk.map((c) => `t.${q(c)}::text`).join(', ')})`);
const rowHash = (t) => `md5(ROW(${t.columns.map((c) => `t.${q(c)}`).join(', ')})::text)`;
const bucketExpr = (t) => `substr(md5(${pkExpr(t)}), 1, 2)`;
const pkKey = (t, row) => JSON.stringify(t.pk.map((c) => (row[c] == null ? null : String(row[c]))));

async function tableHashes(client, plan) {
  const parts = plan.map((t, i) =>
    `SELECT ${i} AS i, count(*)::int AS n, md5(coalesce(string_agg(${rowHash(t)}, '' ORDER BY ${pkExpr(t)}), '')) AS h FROM ${q(t.name)} t`);
  const out = new Map();
  for (let i = 0; i < parts.length; i += 20) {
    const { rows } = await client.query(parts.slice(i, i + 20).join(' UNION ALL '));
    for (const r of rows) out.set(plan[r.i].name, `${r.n}:${r.h}`);
  }
  return out;
}

async function bucketHashes(client, t) {
  const { rows } = await client.query(
    `SELECT ${bucketExpr(t)} AS b, md5(string_agg(${rowHash(t)}, '' ORDER BY ${pkExpr(t)})) AS h
     FROM ${q(t.name)} t GROUP BY 1`);
  return new Map(rows.map((r) => [r.b, r.h]));
}

async function fetchRows(client, t, buckets, withData) {
  const select = withData
    ? t.columns.map((c) => `t.${q(c)}::text AS ${q(c)}`).join(', ')
    : t.pk.map((c) => `t.${q(c)}::text AS ${q(c)}`).join(', ');
  const { rows } = await client.query(
    `SELECT ${select}, ${rowHash(t)} AS __h FROM ${q(t.name)} t WHERE ${bucketExpr(t)} = ANY($1::text[])`,
    [buckets]);
  return rows;
}

// Local-only guard: true while the row has a change that is not pushed yet. A sale
// can be written between the moment pull reads the outbox and the moment it
// writes; re-checking here keeps pull from overwriting or removing it.
const notPendingLocally = (t, alias) => `NOT EXISTS (SELECT 1 FROM ghazal_sync.outbox o
  WHERE o.tbl = '${t.name.replace(/'/g, "''")}'
    AND o.pk = jsonb_build_object(${t.pk.map((c) => `'${c.replace(/'/g, "''")}', to_jsonb(${alias}.${q(c)})`).join(', ')}))`;

function upsertSql(t, rowCount, { guardLocal = false } = {}) {
  const cols = t.columns;
  const values = [];
  for (let r = 0; r < rowCount; r++) {
    values.push('(' + cols.map((c, i) => `$${r * cols.length + i + 1}::${t.types[c]}`).join(', ') + ')');
  }
  const nonPk = cols.filter((c) => !t.pk.includes(c));
  const conflict = nonPk.length
    ? `DO UPDATE SET ${nonPk.map((c) => `${q(c)} = EXCLUDED.${q(c)}`).join(', ')}${guardLocal ? ` WHERE ${notPendingLocally(t, 't')}` : ''}`
    : 'DO NOTHING';
  return `INSERT INTO ${q(t.name)} AS t (${cols.map(q).join(', ')}) VALUES ${values.join(', ')}
          ON CONFLICT (${t.pk.map(q).join(', ')}) ${conflict}`;
}

function deleteSql(t, { guardLocal = false } = {}) {
  return `DELETE FROM ${q(t.name)} AS t WHERE ${t.pk.map((c, i) => `t.${q(c)}::text = $${i + 1}`).join(' AND ')}${guardLocal ? ` AND ${notPendingLocally(t, 't')}` : ''}`;
}

// ---------------------------------------------------------------- push

async function push(local, cloud, plan) {
  const byName = new Map(plan.map((t) => [t.name, t]));
  const { rows: pending } = await local.query(`
    SELECT tbl, pk, max(id) AS max_id,
           (array_agg(op ORDER BY id DESC))[1] AS op
    FROM ghazal_sync.outbox GROUP BY tbl, pk`);
  if (!pending.length) return { pushed: 0, failed: 0 };

  const rank = new Map(plan.map((t, i) => [t.name, i]));
  const upserts = pending.filter((p) => p.op !== 'D').sort((a, b) => (rank.get(a.tbl) ?? 1e9) - (rank.get(b.tbl) ?? 1e9) || Number(a.max_id) - Number(b.max_id));
  const deletes = pending.filter((p) => p.op === 'D').sort((a, b) => (rank.get(b.tbl) ?? -1) - (rank.get(a.tbl) ?? -1));

  let pushed = 0;
  let failed = 0;
  const done = async (p) => {
    await local.query(`DELETE FROM ghazal_sync.outbox WHERE tbl = $1 AND pk = $2::jsonb AND id <= $3`, [p.tbl, JSON.stringify(p.pk), p.max_id]);
    pushed++;
  };
  const fail = async (p, err) => {
    failed++;
    await local.query(
      `UPDATE ghazal_sync.outbox SET attempts = attempts + 1, last_error = $4 WHERE tbl = $1 AND pk = $2::jsonb AND id <= $3`,
      [p.tbl, JSON.stringify(p.pk), p.max_id, String(err?.message || err).slice(0, 500)]);
  };

  for (const p of [...upserts, ...deletes]) {
    const t = byName.get(p.tbl);
    if (!t || t.pullOnly) { await done(p); continue; }
    const keyVals = t.pk.map((c) => (p.pk[c] == null ? null : String(p.pk[c])));
    try {
      if (p.op === 'D') {
        await cloud.query(deleteSql(t), keyVals);
      } else {
        const { rows } = await local.query(
          `SELECT ${t.columns.map((c) => `t.${q(c)}::text AS ${q(c)}`).join(', ')} FROM ${q(t.name)} t
           WHERE ${t.pk.map((c, i) => `t.${q(c)}::text = $${i + 1}`).join(' AND ')}`, keyVals);
        if (rows.length) {
          await cloud.query(upsertSql(t, 1), t.columns.map((c) => rows[0][c]));
        } else {
          await cloud.query(deleteSql(t), keyVals); // row vanished locally since the change
        }
      }
      await done(p);
    } catch (err) {
      if (isConnectionError(err)) throw err;
      warn(`push ${p.tbl} ${JSON.stringify(p.pk)} failed: ${err.message}`);
      await fail(p, err);
    }
  }
  return { pushed, failed };
}

// ---------------------------------------------------------------- pull

async function pull(local, cloud, plan) {
  const [cloudH, localH] = await Promise.all([tableHashes(cloud, plan), tableHashes(local, plan)]);
  const changed = plan.filter((t) => cloudH.get(t.name) !== localH.get(t.name));
  if (!changed.length) return { tables: 0, upserted: 0, deleted: 0 };

  const { rows: pendingRows } = await local.query(`SELECT DISTINCT tbl, pk FROM ghazal_sync.outbox`);
  let upserted = 0;
  let deleted = 0;

  for (const t of changed) {
    const pending = new Set(pendingRows.filter((r) => r.tbl === t.name).map((r) => pkKey(t, r.pk)));
    const [cb, lb] = await Promise.all([bucketHashes(cloud, t), bucketHashes(local, t)]);
    const buckets = [...new Set([...cb.keys(), ...lb.keys()])].filter((b) => cb.get(b) !== lb.get(b));
    if (!buckets.length) continue;

    const [cloudRows, localRows] = await Promise.all([fetchRows(cloud, t, buckets, true), fetchRows(local, t, buckets, false)]);
    const localByKey = new Map(localRows.map((r) => [pkKey(t, r), r.__h]));
    const cloudKeys = new Set();
    const toUpsert = [];
    for (const r of cloudRows) {
      const k = pkKey(t, r);
      cloudKeys.add(k);
      if (pending.has(k)) continue;
      if (localByKey.get(k) !== r.__h) toUpsert.push(r);
    }
    const toDelete = localRows.filter((r) => !cloudKeys.has(pkKey(t, r)) && !pending.has(pkKey(t, r)));
    if (!toUpsert.length && !toDelete.length) continue;

    await local.query('BEGIN');
    try {
      // replica role: skip FK checks and the capture triggers for mirrored rows
      await local.query(`SET LOCAL session_replication_role = replica`);
      for (const r of toDelete) await local.query(deleteSql(t, { guardLocal: true }), t.pk.map((c) => r[c]));
      // Postgres allows 65535 bind parameters per statement.
      const chunk = Math.max(1, Math.min(200, Math.floor(60000 / Math.max(1, t.columns.length))));
      for (let i = 0; i < toUpsert.length; i += chunk) {
        const slice = toUpsert.slice(i, i + chunk);
        await local.query(upsertSql(t, slice.length, { guardLocal: true }), slice.flatMap((r) => t.columns.map((c) => r[c])));
      }
      await local.query('COMMIT');
      upserted += toUpsert.length;
      deleted += toDelete.length;
      if (toUpsert.length || toDelete.length) log(`pulled ${t.name}: ${toUpsert.length} upserted, ${toDelete.length} deleted`);
    } catch (err) {
      await local.query('ROLLBACK').catch(() => {});
      if (isConnectionError(err)) throw err;
      warn(`pull ${t.name} failed: ${err.message}`);
    }
  }
  return { tables: changed.length, upserted, deleted };
}

// ---------------------------------------------------------------- invoice pool

async function refillInvoicePool(local, cloud) {
  const { rows } = await local.query(`SELECT count(*)::int AS n FROM ghazal_sync.invoice_pool`);
  if (rows[0].n >= POOL_LOW_WATER) return 0;
  await cloud.query(`CREATE SEQUENCE IF NOT EXISTS "invoice_number_seq" START WITH 1000 INCREMENT BY 1`);
  const res = await cloud.query(`SELECT nextval('invoice_number_seq')::bigint AS n FROM generate_series(1, $1)`, [POOL_BATCH]);
  const numbers = res.rows.map((r) => String(r.n)).filter((n) => Number(n) >= 1000);
  if (numbers.length) {
    await local.query(
      `INSERT INTO ghazal_sync.invoice_pool (number) SELECT unnest($1::bigint[]) ON CONFLICT DO NOTHING`, [numbers]);
  }
  log(`reserved ${numbers.length} invoice numbers (${numbers[0]}..${numbers[numbers.length - 1]})`);
  return numbers.length;
}

// ---------------------------------------------------------------- loop

function isConnectionError(err) {
  const msg = String(err?.message || '');
  return ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', '57P01', '08006', '08001', '08003']
    .some((c) => err?.code === c || msg.includes(c))
    || /Connection terminated|connection timeout|Client has encountered a connection error|not queryable/i.test(msg);
}

async function saveStatus(local, status) {
  await local.query(
    `INSERT INTO ghazal_sync.state (key, value, updated_at) VALUES ('status', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(status)]).catch(() => {});
}

async function main() {
  if (!process.env.CLOUD_DATABASE_URL) {
    warn('CLOUD_DATABASE_URL is not set: running fully offline, nothing will sync.');
    if (ONCE) return;
  }

  let local = null;
  let cloud = null;
  let plan = null;
  let planBuiltAt = 0;
  let lastOk = null;

  for (;;) {
    const started = Date.now();
    try {
      if (!local) { local = localClient(); local.on('error', () => {}); await local.connect(); await prepareSession(local); }
      if (!cloud) {
        cloud = cloudClient();
        if (!cloud) throw new Error('CLOUD_DATABASE_URL missing');
        cloud.on('error', () => {});
        await cloud.connect();
        await prepareSession(cloud);
        log('connected to cloud database');
      }
      if (!plan || Date.now() - planBuiltAt > 30 * 60 * 1000) {
        plan = await buildPlan(local, cloud);
        await ensureTriggers(local, plan);
        planBuiltAt = Date.now();
        log(`sync plan ready: ${plan.length} tables (${plan.filter((t) => t.pullOnly).length} pull-only)`);
      }
      const pushRes = await push(local, cloud, plan);
      const reserved = await refillInvoicePool(local, cloud);
      const pullRes = await pull(local, cloud, plan);
      const { rows } = await local.query(`SELECT count(*)::int AS n FROM ghazal_sync.outbox`);
      lastOk = new Date().toISOString();
      const status = { online: true, lastOk, ms: Date.now() - started, push: pushRes, pull: pullRes, reserved, pendingOutbox: rows[0].n };
      await saveStatus(local, status);
      if (pushRes.pushed || pushRes.failed || pullRes.upserted || pullRes.deleted) log(JSON.stringify(status));
    } catch (err) {
      warn(`cycle failed: ${err.message}`);
      if (local) await saveStatus(local, { online: false, lastOk, error: String(err.message).slice(0, 300), at: new Date().toISOString() });
      if (cloud && isConnectionError(err)) { cloud.end().catch(() => {}); cloud = null; }
      if (local && /5433|ECONNREFUSED.*127\.0\.0\.1/.test(String(err.message))) { local.end().catch(() => {}); local = null; }
      if (ONCE) { process.exitCode = 1; break; }
    }
    if (ONCE) break;
    await new Promise((r) => setTimeout(r, INTERVAL_MS));
  }
  await Promise.allSettled([local?.end(), cloud?.end()]);
}

// Tests import the helpers without starting the sync loop.
export { buildPlan, ensureTriggers, pull, push, upsertSql, deleteSql };
if (process.env.GHAZAL_SYNC_NO_MAIN !== '1') {
  main().catch((err) => { console.error(err); process.exit(1); });
}
