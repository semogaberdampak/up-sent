// Scaffold FCM (Firebase Cloud Messaging).
// File ini BELUM terhubung ke UI atau plugin native. Lihat docs/FCM_SETUP.md untuk langkah manual.
// Setelah plugin @capacitor/push-notifications terpasang dan google-services.json masuk,
// lengkapi fungsi di bawah dan panggil initPushNotifications() setelah user login.

export interface PushRegistration {
  token: string;
  platform: 'android' | 'ios' | 'web';
  deviceLabel?: string;
}

export async function initPushNotifications(): Promise<PushRegistration | null> {
  // TODO Fase berikutnya: minta izin, ambil token FCM, kirim ke tabel public.push_tokens.
  return null;
}

export async function unregisterPushNotifications(): Promise<void> {
  // TODO Fase berikutnya: hapus token perangkat saat logout.
}
