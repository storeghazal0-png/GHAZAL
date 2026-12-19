import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { convertImageToWebp, ImageConversionError } from '@/lib/image-upload';

// Random noise does not compress away, so the size comparison is meaningful.
function noise(width: number, height: number) {
  const data = Buffer.alloc(width * height * 3);
  for (let i = 0, seed = 1; i < data.length; i++) {
    seed = (seed * 48271) % 2147483647;
    data[i] = seed % 256;
  }
  return sharp(data, { raw: { width, height, channels: 3 } });
}

describe('convertImageToWebp', () => {
  it.each(['png', 'jpeg'] as const)('turns %s into a smaller WebP no larger than 1240px', async (format) => {
    const input = await noise(1600, 800).toFormat(format, format === 'jpeg' ? { quality: 100 } : {}).toBuffer();
    const result = await convertImageToWebp(input);
    const meta = await sharp(result.buffer).metadata();

    expect(result).toMatchObject({ extension: '.webp', contentType: 'image/webp' });
    expect(meta.format).toBe('webp');
    expect([meta.width, meta.height]).toEqual([1240, 620]);
    expect(result.buffer.length).toBeLessThan(input.length);
  });

  it('keeps small images at their size and applies EXIF rotation', async () => {
    const input = await noise(300, 100).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const meta = await sharp((await convertImageToWebp(input)).buffer).metadata();
    expect([meta.width, meta.height]).toEqual([100, 300]);
  });

  it.each(['gif', 'avif', 'tiff', 'webp'] as const)('accepts %s', async (format) => {
    const input = await noise(64, 64).toFormat(format).toBuffer();
    expect((await sharp((await convertImageToWebp(input)).buffer).metadata()).format).toBe('webp');
  });

  it('keeps every frame of an animated GIF', async () => {
    const frames = await Promise.all(
      ['#ff0000', '#0000ff'].map((background) =>
        sharp({ create: { width: 32, height: 32, channels: 3, background } }).png().toBuffer()
      )
    );
    const gif = await sharp(frames, { join: { animated: true } }).gif().toBuffer();
    const meta = await sharp((await convertImageToWebp(gif)).buffer, { animated: true }).metadata();
    expect(meta.pages).toBe(2);
  });

  it('rejects a file it cannot convert instead of returning the original', async () => {
    await expect(convertImageToWebp(Buffer.from('not an image'))).rejects.toBeInstanceOf(ImageConversionError);
  });
});
