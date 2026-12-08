// Turns a pg_dump of the Supabase `public` schema into a script that restores
// cleanly into a plain local PostgreSQL (no Supabase roles/event triggers).
export function sanitizeDump(sql) {
  let out = sql.replace(/\r\n/g, '\n');
  // Supabase helper that auto-enables RLS via an event trigger: irrelevant locally.
  out = out.replace(/--\n-- Name: rls_auto_enable\(\)[\s\S]*?\n\$\$;\n/, '\n');
  out = out.replace(/^CREATE EVENT TRIGGER[\s\S]*?;\n/gm, '');
  out = out.replace(/^ALTER TABLE [^\n]* ENABLE ROW LEVEL SECURITY;\n/gm, '');
  out = out.replace(/^CREATE POLICY[\s\S]*?;\n/gm, '');
  // Supabase-only per-column attribute option, rejected by stock PostgreSQL.
  out = out.replace(/^ALTER TABLE ONLY [^\n]* ALTER COLUMN [^\n]* SET \(pg_attver=\d+\);\n/gm, '');
  out = out.replace(/^CREATE SCHEMA public;$/m, 'CREATE SCHEMA IF NOT EXISTS public;');
  return out;
}

// Tables whose rows never leave the machine they were created on.
export const EXCLUDED_DATA_TABLES = [
  'Session', 'LoginAttempt', 'RateLimitEvent', 'PendingMfaChallenge',
  'SystemUsageSnapshot', 'SystemUsageAlert', 'ImportJob', 'ImportJobRow',
];
