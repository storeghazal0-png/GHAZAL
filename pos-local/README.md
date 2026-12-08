# GHAZAL POS — local node (cashier PC)

Runs the **whole project** on the cashier PC against a local PostgreSQL, with
two-way sync to the website database. Pages and checkouts no longer cross the
internet, which removes the network latency that made the cloud-hosted cashier slow.

```
 cashier PC                                          website (Vercel + Supabase)
 ┌──────────────────────────────────────────┐        ┌──────────────────────┐
 │ GHAZAL POS.exe ──► Next.js app :3000      │        │                      │
 │                     │                     │ push   │  cloud PostgreSQL    │
 │                     ▼                     │ ─────► │  (source of truth    │
 │               PostgreSQL :5433 ◄── sync ──┼─────── │   for catalog/staff) │
 │               (outbox triggers)   agent   │  pull  │                      │
 └──────────────────────────────────────────┘        └──────────────────────┘
```

## Files

| File | Role |
|---|---|
| `launcher.mjs` | Starts PostgreSQL (first run: initdb + restore `ghazal-full.sql`), the sync agent, the Next.js server and the POS window; shuts down with a final sync. |
| `sync-agent.mjs` | Push: `ghazal_sync.outbox` rows → cloud upserts in FK order. Pull: table → 256-bucket → row checksums, copies only differences (including deletes). Reserves invoice numbers. |
| `sql/sync-setup.sql` | Local-only schema `ghazal_sync` (outbox, state, invoice pool, capture trigger). |
| `sql-sanitize.mjs` | Strips Supabase-only objects (RLS helper, `pg_attver`) from the dump. |
| `flatten-modules.mjs` | Makes `.next/standalone` node_modules symlink-free; replaces Next's external-package aliases with forwarding shims (prevents a second `pg` instance). |
| `build-package.mjs` | Assembles and zips the package into `pos-local-build/` (git-ignored). |
| `upload-package.mjs` | Uploads the ZIP to the private `pos-private` bucket used by `/admin/pos/download`. |

## Sync rules

- **Local-only** (never synced): Session, LoginAttempt, RateLimitEvent, PendingMfaChallenge, SystemUsage*, ImportJob*.
- **Pull-only** (cloud wins): Employee, Role, Permission, RolePermission, EmployeePermission.
- **Everything else is two-way.** A row with an unpushed local change is not overwritten by pull; once pushed, the local version overwrites the cloud row (last writer wins per row).
- **Invoice numbers**: `src/lib/invoice-numbers.ts` with `GHAZAL_LOCAL_NODE=1` takes numbers from `ghazal_sync.invoice_pool`, which the agent fills with `nextval('invoice_number_seq')` from the cloud (300 at a time, refilled below 150). Empty pool during a long outage → `T1-000001` style numbers.
- New cloud columns are added locally automatically; new tables need a new package.

## Build a new package

```bash
GHAZAL_LOCAL_BUILD=1 npx next build                 # .next/standalone
cd desktop && npx electron-builder --win dir && cd ..  # POS window
node pos-local/build-package.mjs                      # dump cloud DB + zip
node pos-local/upload-package.mjs pos-local-build/GHAZAL-POS-Local-<date>.zip
```

PostgreSQL 17 Windows binaries must be extracted to `pos-local-build/pg-extract/pgsql`
(from get.enterprisedb.com, "binaries" zip; only `bin`, `lib`, `share` are packaged).

The ZIP contains store data and the cloud DB connection string: keep it out of
`public/`, git and any public host. Use `--no-credentials` to leave the
connection string empty and enter it on the PC in `config/local.env`.
