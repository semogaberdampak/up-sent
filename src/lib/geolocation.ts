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

/**
 * Ambil koordinat GPS. Memakai plugin Capacitor di Android,
 * fallback ke navigator.geolocation di browser.
 */
export async function getCurrentPosition(): Promise<GpsFix> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await Geolocation.checkPermissions();
      if (perm.location !== 'granted') {
        const req = await Geolocation.requestPermissions();
        if (req.location !== 'granted') {
          throw new GpsError('permission', 'Izin lokasi ditolak. Aktifkan izin lokasi untuk aplikasi ini.');
        }
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      });
      const c = pos.coords as GeolocationCoordinates & { isFromMockProvider?: boolean };
      // Android: beberapa perangkat menyertakan flag mock (non-standar di typing).
      const mock =
        c.isFromMockProvider === true ||
        (pos as unknown as { mocked?: boolean }).mocked === true ||
        c.accuracy < 1; // akurasi tidak wajar = indikasi lokasi palsu
      return {
        latitude: c.latitude,
        longitude: c.longitude,
        accuracy: c.accuracy,
        timestamp: pos.timestamp,
        isMock: mock
      };
    } catch (err) {
      if (err instanceof GpsError) throw err;
      throw new GpsError('unavailable', 'Gagal mendapatkan lokasi. Pastikan GPS aktif.');
    }
  }

  if (!('geolocation' in navigator)) {
    throw new GpsError('unsupported', 'Perangkat tidak mendukung Geolocation.');
  }

  return new Promise<GpsFix>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c = pos.coords;
        const mock = (c as GeolocationCoordinates & { isFromMockProvider?: boolean }).isFromMockProvider === true || c.accuracy < 1;
        resolve({
          latitude: c.latitude,
          longitude: c.longitude,
          accuracy: c.accuracy,
          timestamp: pos.timestamp,
          isMock: mock
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new GpsError('permission', 'Izin lokasi ditolak. Aktifkan izin lokasi di browser.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new GpsError('timeout', 'GPS terlalu lama merespons. Coba lagi di area terbuka.'));
        } else {
          reject(new GpsError('unavailable', 'Lokasi tidak tersedia. Pastikan GPS aktif.'));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}
