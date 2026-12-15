import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.presensi.karyawan',
  appName: 'Presensi Karyawan',
  webDir: 'dist',
  server: process.env.CAPACITOR_SERVER_URL
    ? { url: process.env.CAPACITOR_SERVER_URL, cleartext: true }
    : undefined,
  plugins: {
    Geolocation: {
      // izin diatur lewat AndroidManifest saat build
    }
  }
};

export default config;
