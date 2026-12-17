# Panduan Manual FCM (Firebase Cloud Messaging) — Fase 4 scaffold

Scaffold di Fase 4 belum mengirim notifikasi. Yang sudah ada:
- Tabel `public.push_tokens` di `supabase/migration_push_tokens.sql` (RLS: pengguna hanya mengelola token sendiri).
- File stub `src/lib/push.ts` (belum dipanggil dari UI).

Ikuti langkah di bawah saat siap mengaktifkan push notification.

## 1. Buat project Firebase
1. Buka https://console.firebase.google.com dan buat project (atau pakai yang sudah ada).
2. Tambah aplikasi Android dengan package name `id.presensi.karyawan` (harus sama dengan `appId` di `capacitor.config.ts`).
3. Unduh `google-services.json`.

## 2. Pasang plugin Capacitor push
```bash
npm install @capacitor/push-notifications@^6
```

Tambahkan `google-services.json` ke `android/app/google-services.json` secara lokal (jangan commit; file ini berisi ID Firebase).

Di `android/build.gradle` (root), tambahkan classpath plugin Google Services:
```gradle
buildscript {
  dependencies {
    classpath 'com.google.gms:google-services:4.4.2'
  }
}
```
Di `android/app/build.gradle`, tambahkan di bagian bawah:
```gradle
apply plugin: 'com.google.gms.google-services'
```

## 3. Siapkan CI (GitHub Actions)
Workflow `android-build.yml` selalu membuat ulang folder `android` lewat `npx cap add android`. Karena itu, konfigurasi Firebase harus ditambahkan sebagai langkah manual di workflow:
1. Buat secret `GOOGLE_SERVICES_JSON_BASE64` berisi isi `google-services.json` dalam base64.
2. Tambah langkah setelah `npx cap sync android` untuk menulis file tersebut ke `android/app/google-services.json`.
3. Tambah langkah untuk menambahkan classpath dan plugin Google Services di Gradle.

## 4. Jalankan migrasi tabel token
Jalankan `supabase/migration_push_tokens.sql` di SQL Editor Supabase (staging dulu).

## 5. Lengkapi kode aplikasi
1. Isi `initPushNotifications()` di `src/lib/push.ts`:
   - `PushNotifications.requestPermissions()`
   - `PushNotifications.register()`
   - Listener `registration` -> simpan `token` ke tabel `push_tokens` (upsert, `user_id` = user login, `platform` = `'android'`).
   - Listener `registrationError` -> catat ke log.
   - Listener `pushNotificationActionPerformed` -> arahkan ke halaman yang sesuai.
2. Panggil `initPushNotifications()` setelah user login (mis. di `AuthContext`), dan `unregisterPushNotifications()` saat logout.
3. Untuk mengirim notifikasi dari server, buat Edge Function Supabase yang memakai Firebase Admin SDK dan service account Firebase. Service account hanya boleh disimpan di server (Supabase secrets), bukan di aplikasi.

## 6. Izin Android
- `android.permission.POST_NOTIFICATIONS` sudah ditambahkan di workflow build (wajib Android 13+).
- Minta izin runtime lewat `PushNotifications.requestPermissions()`.

## 7. Uji manual
1. Build APK lewat workflow, pasang di HP.
2. Login, setujui izin notifikasi.
3. Kirim pesan uji dari Firebase Console ke token perangkat.
4. Pastikan token tersimpan di tabel `push_tokens` untuk user yang login.
