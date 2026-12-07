import { dict } from './i18n';

/**
 * Длинная сторона после сжатия: больше API всё равно уменьшает изображение сам,
 * а файл в сотни КБ вместо мегабайт быстрее уходит с телефона.
 */
const MAX_SIDE = 1568;
const JPEG_QUALITY = 0.85;

/**
 * Уменьшает фото с камеры (часто 4000×3000 и 5–10 МБ) до JPEG и возвращает
 * base64 без префикса data:. Ориентацию по EXIF браузер учитывает сам
 * (createImageBitmap c imageOrientation: 'from-image').
 */
export async function prepareReceiptImage(file: File): Promise<{ mediaType: 'image/jpeg'; image: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(dict().newBill.imageFailed);
  ctx.fillStyle = '#fff'; // прозрачный PNG → белый фон, а не чёрный
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error(dict().newBill.imageFailed);
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < buffer.length; i += 0x8000) {
    binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  }
  return { mediaType: 'image/jpeg', image: btoa(binary) };
}
