// Runs after `next build` on Linux (Vercel). Stops the deployment when the image
// library would be missing from the deployed functions, instead of letting every
// image upload fail on the live site. sharp >= 0.35 renamed its native file and
// Next.js 16.2 no longer packages libvips with it, hence the pinned version.
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || '.next/server';

if (process.platform !== 'linux' && !process.argv[2]) process.exit(0);

let withSharp = 0;
const broken = [];
for (const entry of fs.readdirSync(root, { recursive: true })) {
  if (!String(entry).endsWith('.nft.json')) continue;
  const file = path.join(root, String(entry));
  const files = JSON.parse(fs.readFileSync(file, 'utf8')).files;
  if (!files.some((f) => /sharp-linux[^/]*\.node$/.test(f))) continue;
  withSharp++;
  const library = files.find((f) => /libvips-cpp\.so/.test(f));
  if (!library || !fs.existsSync(path.resolve(path.dirname(file), library))) broken.push(entry);
}

if (withSharp === 0 || broken.length > 0) {
  console.error(`Image library check failed (functions with sharp: ${withSharp}, missing libvips: ${broken.join(', ') || '-'}).`);
  process.exit(1);
}

if (!process.argv[2]) {
  const { default: sharp } = await import('sharp');
  await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } }).webp().toBuffer();
}
console.log(`Image library check passed (${withSharp} functions).`);
