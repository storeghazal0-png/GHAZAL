// Browser side of image uploads: shrink and encode the photo as WebP before
// sending it, so uploads are small and do not depend on the server alone.
// Anything the browser cannot handle is sent as is; the server converts it.

// Kept here, not in image-upload.ts, so the browser bundle never pulls in sharp.
export const IMAGE_MAX_DIMENSION = 1240;

// GIF and WebP may be animated (a canvas keeps only one frame).
const SKIP = /^image\/(gif|webp|svg)/;

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export async function prepareImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || SKIP.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, IMAGE_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    let blob = await encode(canvas, 'image/webp', 0.85);
    // Safari cannot encode WebP and returns PNG. Photos go as JPEG; PNG keeps its transparency.
    if (blob && blob.type !== 'image/webp' && file.type !== 'image/png') {
      blob = await encode(canvas, 'image/jpeg', 0.92);
    }
    if (!blob) return file;

    const extension = blob.type === 'image/webp' ? '.webp' : blob.type === 'image/jpeg' ? '.jpg' : '.png';
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + extension, { type: blob.type });
  } catch {
    return file;
  }
}

/** Prepares the `image` field of a form, when one was chosen. */
export async function prepareFormImage(formData: FormData) {
  const image = formData.get('image');
  if (image instanceof File && image.size > 0) formData.set('image', await prepareImage(image));
}
