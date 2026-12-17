import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';

export function hasNativeCamera(): boolean {
  return Capacitor.isNativePlatform();
}

function dataUrlToFile(dataUrl: string, fileName: string): File {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const base64 = dataUrl.slice(comma + 1);
  const mime = /data:([^;]+);/.exec(header)?.[1] ?? 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], fileName, { type: mime });
}

/**
 * Ambil selfie dengan kamera native Android (plugin Capacitor Camera).
 * Mengembalikan null bila pengguna batal atau izin kamera ditolak.
 */
export async function takeSelfie(): Promise<File | null> {
  try {
    const photo = await Camera.getPhoto({
      quality: 70,
      width: 480,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Camera,
      promptLabelHeader: 'Ambil selfie',
      promptLabelPicture: 'Ambil foto',
      promptLabelCancel: 'Batal'
    });
    if (!photo.dataUrl) return null;
    return dataUrlToFile(photo.dataUrl, `selfie-${Date.now()}.jpeg`);
  } catch {
    return null;
  }
}
