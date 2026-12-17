# Presensi Karyawan (Web / PWA / Android)

Aplikasi presensi dan manajemen kehadiran karyawan.
Frontend: React 18 + Vite + TypeScript + Tailwind CSS.
Backend: Supabase (PostgreSQL, Auth, Storage, Realtime, RLS).
Siap dibungkus menjadi APK dengan Capacitor 6.

## Status

- Skema database: lengkap (`supabase/schema.sql`) + migrasi bertahap di `supabase/migration_*.sql`.
- Frontend: lengkap, `npm run build` berhasil, unit test Vitest tersedia (`npm test`).
- Mode demo: berjalan tanpa Supabase. Data disimpan di `localStorage`. Realtime dilewati.
- Mode produksi: isi `.env` dengan URL dan publishable key Supabase (`sb_publishable_...`).
- APK: build release bertanda tangan lewat GitHub Actions (`.github/workflows/android-build.yml`).

## Fitur

1. Presensi GPS dengan rumus Haversine dan geofencing radius kantor.
2. Deteksi akurasi GPS rendah dan indikasi mock location.
3. Status otomatis: Hadir Tepat Waktu, Terlambat, Pulang Cepat, Dinas Luar.
4. Selfie opsional, dikompres di client (maks. 480px, kualitas 0.6, WebP/JPEG).
5. Pengajuan Cuti, Izin, Lembur, dan Koreksi Presensi.
6. Approval berjenjang: `pending_kabag` -> `pending_hrd` -> `approved` / `rejected`.
7. HRD override dan alasan penolakan.
8. Pengumuman HRD dan kalender hari libur.
9. KABAG melihat kehadiran tim hari ini.
10. HRD: rekap bulanan, export CSV/Excel, master karyawan, titik lokasi kantor, shift, pengumuman, hari libur.
11. PWA: manifest, ikon, service worker (precache aset statis, timeout jaringan 3 detik).
12. UI mobile-first: bottom navigation, tombol besar minimal 48px, transisi CSS ringan.
13. Realtime Supabase (Fase 5): kehadiran tim KABAG/HRD dan daftar/badge approval diperbarui otomatis. Event mengikuti RLS.
14. Android (Fase 4): plugin Capacitor app, status bar, splash screen, keyboard, network, camera; banner offline; tombol back Android.
15. FCM: scaffold tabel token (`supabase/migration_push_tokens.sql`) dan panduan `docs/FCM_SETUP.md`; notifikasi belum aktif.

## Struktur Folder

```
.
├─ .env.example
├─ capacitor.config.ts
├─ docs/
│  ├─ ANDROID_MANIFEST_CHANGES.md
│  ├─ FCM_SETUP.md
│  └─ OFFLINE_QUEUE_DESIGN.md
├─ .github/workflows/
│  ├─ android-build.yml   (build APK release + GitHub Release)
│  └─ ci.yml              (typecheck, unit test, build)
├─ supabase/
│  ├─ schema.sql
│  ├─ migration_*.sql     (migrasi bertahap, idempoten)
│  ├─ functions/          (Edge Function create-employee)
│  └─ tests/              (tes SQL server-side attendance)
└─ src/
   ├─ main.tsx, App.tsx, index.css, types.ts
   ├─ contexts/           (AuthContext, ThemeContext)
   ├─ hooks/              (useRealtimeInvalidation)
   ├─ lib/
   │  ├─ api/             (lapisan data per domain: shared, auth, attendance,
   │  │                    dashboard, requests, approval, recap, team, master)
   │  ├─ supabase.ts, queryClient.ts, demoStore.ts
   │  ├─ attendance.ts (+ attendance.test.ts)
   │  ├─ haversine.ts (+ haversine.test.ts)
   │  ├─ geolocation.ts, camera.ts, native.ts, image.ts, csv.ts
   │  ├─ appVersion.ts, updater.ts, push.ts, theme.ts
   ├─ components/
   │  ├─ layout/          (AppShell, BottomNav)
   │  ├─ ui/              (Spinner, StatusBadge, ThemeToggle)
   │  ├─ attendance/      (AbsenPanel)
   │  ├─ forms/           (LeaveForm, IzinForm, OvertimeForm, CorrectionForm)
   │  ├─ approval/        (TeamSection)
   │  ├─ hrd/             (Recap, Employee, Location, Shift, Announcement, Holiday)
   │  └─ OfflineBanner.tsx, AutoUpdateGate.tsx
   └─ pages/              (Login, Dashboard, Pengajuan, Riwayat, Approval, Hrd, Profil)
```

## 1. Setup Supabase

1. Buat proyek baru di Supabase.
2. Buka **SQL Editor**, lalu jalankan `supabase/schema.sql`.
3. Buka **Storage**, buat bucket `attendance-proofs` (public agar `getPublicUrl` bekerja).
4. Buka **Authentication -> Users**, buat user HRD pertama. Trigger `handle_new_user` membuat baris `profiles`.
5. Atur role di tabel `profiles`: `employee`, `kabag`, atau `hrd`. Isi `placement_type` dan `office_location_id` bila perlu.
6. Untuk KABAG, isi `departments.kabag_id` dengan id profil KABAG.
7. **Database lama / bertahap — jalankan migrasi di SQL Editor (staging dulu):**
   - `migration_branch_placement.sql` — kategori lokasi dan penempatan karyawan.
   - `migration_fix_review_request.sql` — perbaikan approval KABAG/HRD.
   - `migration_branch_operating_hours.sql` — jam operasional cabang per hari.
   - `migration_server_side_attendance.sql` — RPC check-in/check-out dan validasi server-side.
   - `migration_push_tokens.sql` — tabel token FCM (scaffold, opsional).
   - `migration_realtime.sql` — menambah tabel ke publication `supabase_realtime` untuk Fase 5.
   Semua migrasi idempoten dan aman dijalankan ulang.
8. **Edge Function tambah karyawan:**
   ```bash
   supabase functions deploy create-employee
   ```
   Key dibaca otomatis dari `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` milik Edge Functions. Jangan taruh secret key di frontend.
9. Buat `.env` dari `.env.example`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxx
   ```
   Ambil publishable key dari Supabase Dashboard -> Project Settings -> API Keys. Aplikasi menolak key legacy (`eyJ...`) dan `sb_secret_...`.

### Catatan RLS

- Karyawan hanya melihat data miliknya.
- KABAG melihat data divisinya (profil, presensi, pengajuan).
- HRD melihat semua data dan mengelola master data.
- Fungsi `review_request()` menjalankan approval dengan aman.
- Trigger `apply_leave_approval()` memotong kuota cuti tahunan satu kali saat `approved`.
- Trigger `apply_attendance_correction()` mengisi jam masuk/pulang setelah koreksi disetujui.
- Realtime memakai RLS yang sama: pengguna hanya menerima perubahan baris yang boleh ia lihat.

## 2. Jalankan Aplikasi

```bash
npm install
npm run dev
```

Tanpa `.env`, aplikasi berjalan dalam **mode demo**:
- Budi Santoso (Karyawan, divisi Umum, Pusat)
- Siti Aminah (KABAG, divisi Umum, Pusat)
- Andi Wijaya (HRD, Pusat)
- Rina Lestari (Karyawan, divisi Keuangan, Cabang Bandung)

Di mode demo, tombol **"Pakai lokasi demo"** mengisi koordinat kantor agar absen bisa diuji dari mana saja.

Perintah lain:

```bash
npm test          # Vitest (unit test lib/attendance.ts dan lib/haversine.ts)
npm run build     # tsc -b && vite build
npm run preview   # pratinjau hasil build di dist/
```

Hasil build ada di `dist/` dan juga menghasilkan `sw.js` serta `manifest.webmanifest`.

## 3. Tes dan CI

- Unit test ada di `src/lib/attendance.test.ts` dan `src/lib/haversine.test.ts` (Vitest).
- Workflow `.github/workflows/ci.yml` berjalan saat push ke `main` dan pull request: `npm ci` -> `npx tsc -b` -> `npm test` -> `npm run build`.
- Workflow `android-build.yml` tidak diubah oleh CI dan hanya berjalan manual (`workflow_dispatch`).

## 4. Panduan Build APK dengan Capacitor

Build release dianjurkan lewat GitHub Actions (`.github/workflows/android-build.yml`).

### Build di cloud

1. Buat keystore sekali saja (Git Bash):
   ```bash
   bash scripts/make-keystore.sh "PasswordKuatAnda" presensi
   ```
   Hasil: `keystore/release.p12` dan `keystore/release.p12.b64` (folder ini di-gitignore).
2. Isi GitHub Secrets (Settings -> Secrets and variables -> Actions):
   - `ANDROID_KEYSTORE_BASE64` = isi file `keystore/release.p12.b64`
   - `ANDROID_KEYSTORE_PASSWORD` = password keystore
   - `ANDROID_KEY_ALIAS` = alias, contoh `presensi`
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (jika memakai Supabase)
3. Buka **Actions -> Build Android APK (Release) -> Run workflow**.
4. Unduh artifact `app-release-apk`, atau ambil APK dari GitHub Release `v<versi>`.

Workflow memakai Node 22, JDK 17, Android SDK, menandatangani APK dengan `apksigner`, lalu menerbitkan GitHub Release.

### Build lokal

Butuh Node 22, JDK 17, dan Android SDK:

```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android   # atau: cd android && ./gradlew assembleRelease
```

Izin Android yang ditambahkan workflow: `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS` (lihat `docs/ANDROID_MANIFEST_CHANGES.md`). Untuk build lokal, tambahkan izin yang sama ke `AndroidManifest.xml`.

Mode development langsung ke server Vite: isi `CAPACITOR_SERVER_URL=http://IP-PC:5173` sebelum `npx cap sync android`. Kosongkan untuk build produksi.

## Versioning dan Auto Update

Versi aplikasi satu sumber di `src/lib/appVersion.ts` (`APP_VERSION`). Format `x.x.x(huruf)`, contoh `0.0.1h`.

- Perubahan kecil: naikkan huruf (`0.0.1g` -> `0.0.1h`).
- Perubahan besar: naikkan digit kedua, reset digit ketiga dan huruf (`0.0.1h` -> `0.1.0a`).

Workflow Android membaca `APP_VERSION` untuk `versionName`/`versionCode`, membuat tag `v<versi>`, dan mengunggah `presensi-<versi>.apk` ke GitHub Release.

Auto update: saat aplikasi Android dibuka, aplikasi mengecek GitHub Release terbaru. Jika ada versi baru, unduhan APK dibuka lewat browser. Repo default `semogaberdampak/up-sent` (bisa diganti lewat `VITE_UPDATE_REPO`). Repo dan release harus publik.

## 5. Catatan Teknis

- `vite-plugin-pwa` melakukan precache aset statis; runtime caching Supabase memakai NetworkFirst dengan `networkTimeoutSeconds: 3`.
- Data server di React Query (`staleTime` 30 detik, retry 1). Logout menghapus cache service worker `supabase-cache` dan `queryClient`.
- Realtime (`src/hooks/useRealtimeInvalidation.ts`) berlangganan `postgres_changes` dan meng-invalidasi query dengan debounce 400 ms. Channel dilepas saat komponen ditutup. Mode demo tidak berlangganan.
- Tidak ada library animasi berat. Hanya transisi CSS (`transition-all duration-150 active:scale-95`).
- Ikon memakai `lucide-react`. Kompresi gambar memakai Canvas (lebar maksimal 480px, kualitas 0.6).
- `review_request()` dan trigger SQL memakai `security definer`.
- Mode demo memakai data lokal. Reset lewat menu Profil -> **Reset Data Demo**.
- Dokumentasi lain: `docs/FCM_SETUP.md`, `docs/OFFLINE_QUEUE_DESIGN.md`, `docs/ANDROID_MANIFEST_CHANGES.md`.

## Belum Diverifikasi

- `supabase/schema.sql` dan migrasi belum dijalankan otomatis oleh CI; dijalankan manual di Supabase.
- Alur Supabase asli (login email, upload Storage, RLS, Realtime) belum diuji live di repo ini.
- Perilaku native Android (plugin, kamera, banner offline, tombol back) belum diuji di HP.
- FCM belum aktif (masih scaffold).
- Antrean offline baru berupa usulan desain.
- Tampilan UI belum dicek lewat screenshot.
