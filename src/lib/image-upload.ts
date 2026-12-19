// One conversion for every image stored in Supabase Storage: auto-rotated,
// at most 1240px on the long side, WebP. An image that cannot be converted is
// rejected; the original is never stored.

export const IMAGE_MAX_DIMENSION = 1240;
export const IMAGE_WEBP_QUALITY = 80;
export const IMAGE_CACHE_SECONDS = '31536000';

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tiff', '.heic', '.heif', '.avif'];

export class ImageConversionError extends Error {}

export function isImageUpload(mimeType: string, extension: string) {
  return mimeType.startsWith('image/') || IMAGE_EXTENSIONS.includes(extension.toLowerCase());
}

export async function convertImageToWebp(input: Buffer): Promise<{ buffer: Buffer; extension: '.webp'; contentType: 'image/webp' }> {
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
    console.warn('Image conversion failed:', error?.message || error);
    throw new ImageConversionError(
      'تعذر تحويل الصورة إلى WebP فلم يتم رفعها. استخدم صورة JPG أو PNG أو WebP أو GIF أو AVIF (صور HEIC من الآيفون غير مدعومة: حوّلها إلى JPG أولاً).'
    );
  }
}
