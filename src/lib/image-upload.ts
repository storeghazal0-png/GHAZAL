// One conversion for every image stored in Supabase Storage: auto-rotated,
// at most 1240px on the long side, WebP. If the conversion fails, a real JPG, PNG,
// WebP or GIF is stored as it is, so an upload never depends on the library.

import { IMAGE_MAX_DIMENSION } from './prepare-image';

export const IMAGE_WEBP_QUALITY = 80;
const MAX_READY_WEBP_BYTES = 600 * 1024;
export const IMAGE_CACHE_SECONDS = '31536000';

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tiff', '.heic', '.heif', '.avif'];

export class ImageConversionError extends Error {}

export function isImageUpload(mimeType: string, extension: string) {
  return mimeType.startsWith('image/') || IMAGE_EXTENSIONS.includes(extension.toLowerCase());
}

// Reads the size of a plain WebP file (no animation, no EXIF). Returns null for anything else.
export function readPlainWebpSize(b: Buffer): { width: number; height: number } | null {
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
  if (b.readUInt32LE(4) + 8 > b.length) return null; // truncated upload
  const chunk = b.toString('latin1', 12, 16);
  if (chunk === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a) {
    return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L' && b[20] === 0x2f) {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X' && (b[20] & 0b1010) === 0) {
    return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  }
  return null;
}

// Recognised by content, not by file name: only formats every browser displays.
function detectOriginalFormat(b: Buffer): { extension: string; contentType: string } | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { extension: '.jpg', contentType: 'image/jpeg' };
  if (b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n') return { extension: '.png', contentType: 'image/png' };
  if (/^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return { extension: '.gif', contentType: 'image/gif' };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    return { extension: '.webp', contentType: 'image/webp' };
  }
  return null;
}

export async function convertImageToWebp(input: Buffer): Promise<{ buffer: Buffer; extension: string; contentType: string }> {
  // Already prepared by the browser (see prepare-image.ts): encoding it again would only lose quality.
  const size = readPlainWebpSize(input);
  if (size && Math.max(size.width, size.height) <= IMAGE_MAX_DIMENSION && input.length <= MAX_READY_WEBP_BYTES) {
    return { buffer: input, extension: '.webp', contentType: 'image/webp' };
  }

  try {
    // Loaded on demand so a runtime without libvips fails the upload, not the whole route.
    const mod: any = await import('sharp');
    const sharp = mod.default || mod;

    // animated: true keeps every frame of animated GIF and WebP files.
    const image = sharp(input, { animated: true });
    const { pages = 1 } = await image.metadata();
    // EXIF rotation applies to photos; sharp cannot rotate multi-frame images.
    if (pages === 1) image.rotate();

    const buffer: Buffer = await image
      .resize({ width: IMAGE_MAX_DIMENSION, height: IMAGE_MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: IMAGE_WEBP_QUALITY, effort: 4 })
      .toBuffer();

    return { buffer, extension: '.webp', contentType: 'image/webp' };
  } catch (error: any) {
    const original = detectOriginalFormat(input);
    console.error(`Image conversion failed, ${original ? 'storing the original' : 'upload rejected'}:`, error?.message || error);
    if (original) return { buffer: input, ...original };
    throw new ImageConversionError(
      'تعذر تحويل الصورة إلى WebP فلم يتم رفعها. استخدم صورة JPG أو PNG أو WebP أو GIF أو AVIF (صور HEIC من الآيفون غير مدعومة: حوّلها إلى JPG أولاً).'
    );
  }
}
