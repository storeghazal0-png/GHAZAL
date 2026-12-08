// Uploads the local package ZIP to the PRIVATE Supabase Storage bucket used by
// /admin/pos/download (served only as 10-minute signed URLs to admins).
//
// Usage: node pos-local/upload-package.mjs <path-to-zip>
// Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SECRET_KEY in .env.local / .env.
// Uses the TUS resumable endpoint (6 MB chunks), required for files over ~50 MB.

import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '..');
try { process.loadEnvFile(path.join(REPO, '.env.local')); } catch { /* optional */ }
try { process.loadEnvFile(path.join(REPO, '.env')); } catch { /* optional */ }

const BUCKET = 'pos-private';
const OBJECT = 'GHAZAL-POS-Local-latest.zip';
const CHUNK = 6 * 1024 * 1024; // Supabase TUS requires exactly 6 MB chunks

const file = process.argv[2];
const base = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const key = process.env.SUPABASE_SECRET_KEY;
if (!file || !fs.existsSync(file)) { console.error('usage: node pos-local/upload-package.mjs <zip>'); process.exit(1); }
if (!base || !key) { console.error('SUPABASE_URL and SUPABASE_SECRET_KEY are required'); process.exit(1); }

const auth = { Authorization: `Bearer ${key}`, apikey: key };

async function ensurePrivateBucket() {
  const res = await fetch(`${base}/storage/v1/bucket/${BUCKET}`, { headers: auth });
  if (res.ok) {
    const b = await res.json();
    if (b.public) throw new Error(`bucket ${BUCKET} exists but is PUBLIC — refusing to upload`);
    return;
  }
  const created = await fetch(`${base}/storage/v1/bucket`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  });
  if (!created.ok) throw new Error(`create bucket failed: ${created.status} ${await created.text()}`);
  console.log(`created private bucket ${BUCKET}`);
}

const b64 = (s) => Buffer.from(s).toString('base64');

async function upload() {
  const size = fs.statSync(file).size;
  const create = await fetch(`${base}/storage/v1/upload/resumable`, {
    method: 'POST',
    headers: {
      ...auth,
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(size),
      'x-upsert': 'true',
      'Upload-Metadata': [
        `bucketName ${b64(BUCKET)}`, `objectName ${b64(OBJECT)}`,
        `contentType ${b64('application/zip')}`, `cacheControl ${b64('0')}`,
      ].join(','),
    },
  });
  if (create.status !== 201) throw new Error(`start upload failed: ${create.status} ${await create.text()}`);
  const location = create.headers.get('location');

  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(CHUNK);
  let offset = 0;
  try {
    while (offset < size) {
      const n = fs.readSync(fd, buf, 0, Math.min(CHUNK, size - offset), offset);
      let ok = false;
      for (let attempt = 1; attempt <= 5 && !ok; attempt++) {
        const res = await fetch(location, {
          method: 'PATCH',
          headers: { ...auth, 'Tus-Resumable': '1.0.0', 'Upload-Offset': String(offset), 'Content-Type': 'application/offset+octet-stream' },
          body: buf.subarray(0, n),
        }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
        if (res.status === 204) ok = true;
        else {
          console.warn(`chunk at ${offset} failed (${res.status}): ${(await res.text()).slice(0, 200)} — retry ${attempt}`);
          await new Promise((r) => setTimeout(r, 2000 * attempt));
        }
      }
      if (!ok) throw new Error('upload aborted after retries');
      offset += n;
      process.stdout.write(`\r${((offset / size) * 100).toFixed(1)}%  (${(offset / 1048576).toFixed(0)}/${(size / 1048576).toFixed(0)} MB)`);
    }
  } finally {
    fs.closeSync(fd);
  }
  console.log(`\nuploaded to ${BUCKET}/${OBJECT}`);
}

await ensurePrivateBucket();
await upload();
