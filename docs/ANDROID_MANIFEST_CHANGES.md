# Catatan Perubahan AndroidManifest — Fase 4

Folder `android/` tidak disimpan di repo (di-gitignore). Workflow `.github/workflows/android-build.yml` membuatnya ulang setiap build lewat `npx cap add android`. Jadi perubahan AndroidManifest dilakukan otomatis oleh langkah workflow "Add Android permissions".

## Izin yang ditambahkan workflow
| Izin | Alasan |
|---|---|
| `android.permission.ACCESS_FINE_LOCATION` | GPS presensi (sudah ada) |
| `android.permission.ACCESS_COARSE_LOCATION` | Lokasi perkiraan (sudah ada) |
| `android.permission.INTERNET` | Akses Supabase (sudah ada) |
| `android.permission.CAMERA` | **Baru Fase 4** — plugin `@capacitor/camera` untuk selfie |
| `android.permission.POST_NOTIFICATIONS` | **Baru Fase 4** — izin notifikasi Android 13+ untuk FCM |

## Yang ditambahkan plugin lewat `npx cap sync android`
- `@capacitor/app`, `@capacitor/status-bar`, `@capacitor/splash-screen`, `@capacitor/keyboard`, `@capacitor/network`: tidak menambah izin khusus.
- `@capacitor/camera`: menambah FileProvider untuk pengambilan foto; izin `CAMERA` tetap ditambahkan lewat workflow.
- `@capacitor/geolocation`: sudah ada sejak sebelumnya.

## Catatan
- Untuk build lokal, setelah `npx cap add android` tambahkan izin di atas secara manual ke `android/app/src/main/AndroidManifest.xml`, atau jalankan langkah workflow yang sama.
- Saat FCM diaktifkan (lihat `docs/FCM_SETUP.md`), nanti perlu tambahan plugin Google Services dan `google-services.json`.
