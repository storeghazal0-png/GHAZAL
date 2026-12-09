// Real sync agent code against two DISPOSABLE local databases cloned from the
// SYNC_TEST_DB template (a database with the Prisma schema; run apart from other DB tests):
//   SYNC_TEST_DB=postgresql://postgres@127.0.0.1:55439/acct npx vitest run sync-agent
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const url = process.env.SYNC_TEST_DB || '';
const isLocal = /@(127\.0\.0\.1|localhost)[:/]/.test(url);
process.env.GHAZAL_SYNC_NO_MAIN = '1';

describe.skipIf(!isLocal)('POS sync agent', () => {
  const server = url.replace(/\/[^/]*$/, '');
  const template = url.slice(url.lastIndexOf('/') + 1);
  let admin: pg.Client;
  let local: pg.Client;
  let cloud: pg.Client;
  let agent: any;
  let plan: any[];
  const category = () => plan.find((t) => t.name === 'Category');
  const sync = async () => {
    await agent.push(local, cloud, plan);
    await agent.pull(local, cloud, plan);
  };
  const names = async (c: pg.Client) =>
    (await c.query(`SELECT name FROM "Category" ORDER BY name`)).rows.map((r) => r.name);

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: `${server}/postgres` });
    await admin.connect();
    for (const db of ['sync_cloud', 'sync_local']) {
      await admin.query(`DROP DATABASE IF EXISTS ${db}`);
      // The template is busy while the other database test file runs in parallel.
      for (let attempt = 0; ; attempt++) {
        try {
          await admin.query(`CREATE DATABASE ${db} TEMPLATE ${template}`);
          break;
        } catch (err: any) {
          if (attempt > 120 || !/being accessed by other users/.test(err.message)) throw err;
          await new Promise((r) => setTimeout(r, 500));
        }
      }
    }
    local = new pg.Client({ connectionString: `${server}/sync_local` });
    cloud = new pg.Client({ connectionString: `${server}/sync_cloud` });
    await local.connect();
    await cloud.connect();
    await local.query(fs.readFileSync(path.join(import.meta.dirname, '..', 'sql', 'sync-setup.sql'), 'utf8'));
    for (const c of [local, cloud]) {
      await c.query(`SET TimeZone = 'UTC'`);
      await c.query(`DELETE FROM "Category" WHERE NOT EXISTS (SELECT 1 FROM "Product" p WHERE p."categoryId" = "Category".id)`);
    }
    // @ts-expect-error plain ESM module without types
    agent = await import('../sync-agent.mjs');
    plan = await agent.buildPlan(local, cloud);
    await agent.ensureTriggers(local, plan);
    await sync();
  }, 90_000);

  afterAll(async () => {
    await Promise.allSettled([local?.end(), cloud?.end()]);
    if (admin) {
      for (const db of ['sync_cloud', 'sync_local']) await admin.query(`DROP DATABASE IF EXISTS ${db}`).catch(() => {});
      await admin.end();
    }
  });

  it('pushes a local row to the website and pulls a website row to the cashier', async () => {
    await local.query(`INSERT INTO "Category" (id, slug, name) VALUES ('c-local', 'c-local', 'local')`);
    await cloud.query(`INSERT INTO "Category" (id, slug, name) VALUES ('c-cloud', 'c-cloud', 'cloud')`);
    await sync();
    expect(await names(cloud)).toEqual(expect.arrayContaining(['local', 'cloud']));
    expect(await names(local)).toEqual(expect.arrayContaining(['local', 'cloud']));
  });

  it('mirrors a website deletion to the cashier', async () => {
    await cloud.query(`DELETE FROM "Category" WHERE id = 'c-cloud'`);
    await sync();
    expect(await names(local)).not.toContain('cloud');
  });

  it('never removes or overwrites a cashier row that is not pushed yet', async () => {
    // A sale written after pull read the outbox: the row and its outbox entry exist.
    await local.query(`INSERT INTO "Category" (id, slug, name) VALUES ('c-new', 'c-new', 'new sale')`);
    const t = category();
    await local.query('BEGIN');
    await local.query(`SET LOCAL session_replication_role = replica`);
    await local.query(agent.deleteSql(t, { guardLocal: true }), ['c-new']);
    const values = t.columns.map((c: string) => ({ id: 'c-new', slug: 'c-new', name: 'stale website copy' } as any)[c] ?? null);
    await local.query(agent.upsertSql(t, 1, { guardLocal: true }), values.map((v: any, i: number) =>
      v ?? (t.columns[i] === 'channel' ? 'SHARED' : t.columns[i] === 'isActive' ? 'true' : t.columns[i] === 'sortOrder' ? '0' : null)));
    await local.query('COMMIT');
    expect(await names(local)).toContain('new sale');
    expect(await names(local)).not.toContain('stale website copy');

    await sync();
    expect(await names(cloud)).toContain('new sale');

    // Control: without the guard the same statement does remove the pending row.
    await local.query(`INSERT INTO "Category" (id, slug, name) VALUES ('c-ctrl', 'c-ctrl', 'control')`);
    await local.query(agent.deleteSql(t), ['c-ctrl']);
    expect(await names(local)).not.toContain('control');
  });
});
