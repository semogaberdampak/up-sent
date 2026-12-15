import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracy: number; // meter
  timestamp: number;
  isMock: boolean;
}

export type GpsErrorReason = 'permission' | 'unavailable' | 'timeout' | 'unsupported';

export class GpsError extends Error {
  reason: GpsErrorReason;
  constructor(reason: GpsErrorReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

interface RawPosition {
  coords: {
    latitude: number;
    longitude: number;
    accuracy: number;
  };
  timestamp?: number;
}

function toFix(pos: RawPosition): GpsFix {
  const c = pos.coords as RawPosition['coords'] & { isFromMockProvider?: boolean };
  // Android: beberapa perangkat menyertakan flag mock (non-standar di typing).
  const mock =
    c.isFromMockProvider === true ||
    (pos as unknown as { mocked?: boolean }).mocked === true ||
    c.accuracy < 1; // akurasi tidak wajar = indikasi lokasi palsu
  return {
    latitude: c.latitude,
    longitude: c.longitude,
    accuracy: c.accuracy,
    timestamp: pos.timestamp ?? Date.now(),
    isMock: mock
  };
}

function toNativeGpsError(err: unknown): GpsError {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const message = raw.toLowerCase();
  if (message.includes('denied') || message.includes('permission')) {
    return new GpsError('permission', 'Izin lokasi ditolak. Buka Pengaturan HP -> Aplikasi -> Presensi Karyawan -> Izin -> Lokasi -> Izinkan.');
  }
  if (message.includes('location disabled') || message.includes('provider')) {
    return new GpsError('unavailable', 'Lokasi (GPS) sedang mati. Aktifkan Lokasi di pengaturan HP lalu coba lagi.');
  }
  if (message.includes('timeout') || message.includes('waktu')) {
    return new GpsError('timeout', 'GPS terlalu lama merespons. Coba lagi di area terbuka atau dekat jendela.');
  }
  if (message.includes('play services')) {
    return new GpsError('unavailable', 'Google Play Services tidak tersedia di perangkat ini, jadi GPS aplikasi tidak bisa dipakai.');
  }
  return new GpsError('unavailable', 'Gagal mendapatkan lokasi. Pastikan GPS aktif dan izin lokasi diberikan.');
}

/**
 * Ambil koordinat GPS. Memakai plugin Capacitor di Android dengan fallback akurasi rendah,
 * lalu fallback ke navigator.geolocation di browser.
 */
export async function getCurrentPosition(): Promise<GpsFix> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted') {
      const req = await Geolocation.requestPermissions();
      if (req.location !== 'granted') {
        throw new GpsError(
          'permission',
          'Izin lokasi ditolak. Buka Pengaturan HP -> Aplikasi -> Presensi Karyawan -> Izin -> Lokasi -> Izinkan.'
        );
      }
    }

    // Coba akurasi tinggi dulu, lalu akurasi rendah (jaringan) untuk dalam ruangan.
    const attempts = [
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
    ];
    let lastError: unknown = null;
    for (const options of attempts) {
      try {
        const pos = await Geolocation.getCurrentPosition(options);
        return toFix(pos);
      } catch (err) {
        lastError = err;
      }
    }
    throw toNativeGpsError(lastError);
  }

  if (!('geolocation' in navigator)) {
    throw new GpsError('unsupported', 'Perangkat tidak mendukung Geolocation.');
  }

  const request = (highAccuracy: boolean) =>
    new Promise<GpsFix>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(toFix(pos)),
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(new GpsError('permission', 'Izin lokasi ditolak. Aktifkan izin lokasi di browser.'));
          } else if (err.code === err.TIMEOUT) {
            reject(new GpsError('timeout', 'GPS terlalu lama merespons. Coba lagi di area terbuka.'));
          } else {
            reject(new GpsError('unavailable', 'Lokasi tidak tersedia. Pastikan GPS aktif.'));
          }
        },
        { enableHighAccuracy: highAccuracy, timeout: 15000, maximumAge: 0 }
      );
    });

  try {
    return await request(true);
  } catch (err) {
    if (err instanceof GpsError && err.reason === 'permission') throw err;
    try {
      return await request(false);
    } catch (fallbackErr) {
      throw fallbackErr;
    }
  }
}
