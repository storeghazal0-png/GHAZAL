import 'server-only';
import { createClient } from '@supabase/supabase-js';

/**
 * The cashier-PC local package (whole project + PostgreSQL + full store data +
 * cloud DB connection) lives in a PRIVATE storage bucket. It is only ever
 * handed out through short-lived signed URLs to signed-in admins.
 */
export const POS_LOCAL_BUCKET = 'pos-private';
export const POS_LOCAL_OBJECT = 'GHAZAL-POS-Local-latest.zip';

export function getStorageAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function getPOSLocalPackageInfo(): Promise<{ exists: boolean; size?: number; updatedAt?: string }> {
  try {
    const supabase = getStorageAdmin();
    if (!supabase) return { exists: false };
    const { data, error } = await supabase.storage.from(POS_LOCAL_BUCKET).list('', { search: POS_LOCAL_OBJECT, limit: 5 });
    if (error || !data) return { exists: false };
    const file = data.find((f) => f.name === POS_LOCAL_OBJECT);
    if (!file) return { exists: false };
    const meta = (file.metadata || {}) as { size?: number };
    return { exists: true, size: meta.size, updatedAt: file.updated_at || file.created_at || undefined };
  } catch {
    return { exists: false };
  }
}
