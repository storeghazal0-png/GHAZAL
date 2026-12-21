import { afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { convertImageToWebp, ImageConversionError, readPlainWebpSize } from '@/lib/image-upload';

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

  it.each([{ quality: 80 }, { lossless: true }])('stores a WebP prepared by the browser unchanged (%o)', async (options) => {
    const input = await noise(200, 90).webp(options).toBuffer();
    expect(readPlainWebpSize(input)).toEqual({ width: 200, height: 90 });
    expect((await convertImageToWebp(input)).buffer).toBe(input);
  });

  it('does not trust oversized, truncated or fake WebP files', async () => {
    const big = await noise(1600, 100).webp().toBuffer();
    expect((await sharp((await convertImageToWebp(big)).buffer).metadata()).width).toBe(1240);
    const small = await noise(200, 90).webp().toBuffer();
    expect(readPlainWebpSize(small.subarray(0, 500))).toBeNull();
    expect(readPlainWebpSize(Buffer.from('RIFF0000WEBPVP8 not really an image at all'))).toBeNull();
  });

  describe('when the image library is missing', () => {
    afterEach(() => {
      vi.doUnmock('sharp');
      vi.resetModules();
    });

    it.each([['jpeg', '.jpg'], ['png', '.png'], ['gif', '.gif']] as const)('stores the original %s', async (format, extension) => {
      const input = await noise(64, 64).toFormat(format).toBuffer();
      vi.resetModules();
      vi.doMock('sharp', () => { throw new Error('libvips-cpp.so: cannot open shared object file'); });
      const { convertImageToWebp: convert } = await import('@/lib/image-upload');
      expect(await convert(input)).toEqual({ buffer: input, extension, contentType: `image/${format}` });
      await expect(convert(Buffer.from('<html><script>alert(1)</script></html>'))).rejects.toThrow('تعذر');
    });
  });

  it('rejects a file that is not an image', async () => {
    await expect(convertImageToWebp(Buffer.from('not an image'))).rejects.toBeInstanceOf(ImageConversionError);
  });
});
