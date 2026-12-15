/**
 * Kompresi gambar di sisi client (khusus HP spek rendah).
 * - Lebar maksimal 480px, rasio tetap.
 * - Output WebP (fallback JPEG) kualitas 0.6.
 */
const MAX_WIDTH = 480;
const QUALITY = 0.6;

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memuat gambar'));
    image.src = dataUrl;
  });

  const scale = Math.min(1, MAX_WIDTH / (img.naturalWidth || MAX_WIDTH));
  const width = Math.max(1, Math.round((img.naturalWidth || MAX_WIDTH) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || MAX_WIDTH) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung perangkat');

  ctx.drawImage(img, 0, 0, width, height);

  // Coba WebP dulu. Beberapa browser lama mengembalikan PNG, jadi cek blok.
  let blob = await canvasToBlob(canvas, 'image/webp', QUALITY);
  let ext = 'webp';
  let mime = 'image/webp';
  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', QUALITY);
    ext = 'jpg';
    mime = 'image/jpeg';
  }
  if (!blob) throw new Error('Gagal mengompres gambar');

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'foto';
  return new File([blob], `${baseName}-compressed.${ext}`, { type: mime, lastModified: Date.now() });
}

/** Ubah file menjadi data URL (untuk mode demo lokal). */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}
