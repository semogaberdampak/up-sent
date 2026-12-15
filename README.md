# Presensi Karyawan (Web / PWA / Android)

Aplikasi presensi dan manajemen kehadiran karyawan.
Frontend: React + Vite + TypeScript + Tailwind CSS.
Backend: Supabase (PostgreSQL, Auth, Storage, RLS).
Siap dibungkus menjadi APK dengan Capacitor.

## Status

- Skema database: lengkap (`supabase/schema.sql`).
- Frontend: lengkap dan **build berhasil** (`npm run build`).
- Mode demo: berjalan tanpa Supabase. Data disimpan di `localStorage`.
- Mode produksi: isi `.env` dengan URL dan publishable key Supabase (`sb_publishable_...`).
- APK: **belum di-build di PC ini** karena PC tidak mendukung. Build produksi (release) lewat GitHub Actions. Panduan ada di bawah.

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
11. PWA: manifest, ikon, service worker (precache aset statis).
12. UI mobile-first: bottom navigation, tombol besar minimal 48px, transisi CSS ringan.

## Struktur Folder

```
.
├─ .env.example
├─ capacitor.config.ts
├─ index.html
├─ package.json
├─ vite.config.ts
├─ public/
│  ├─ favicon.svg
│  ├─ pwa-192.png
│  └─ pwa-512.png
├─ scripts/
│  └─ generate-icons.py
├─ supabase/
│  └─ schema.sql
├─ .github/workflows/
│  └─ android-build.yml
└─ src/
   ├─ main.tsx
   ├─ App.tsx
   ├─ index.css
   ├─ types.ts
   ├─ contexts/
   │  └─ AuthContext.tsx
   ├─ lib/
   │  ├─ api.ts            (lapisan data: Supabase + mode demo)
   │  ├─ supabase.ts
   │  ├─ demoStore.ts
   │  ├─ geolocation.ts    (Capacitor Geolocation + fallback browser)
   │  ├─ haversine.ts      (jarak GPS)
   │  ├─ image.ts          (kompresi gambar)
   │  ├─ attendance.ts     (status, telat, pulang cepat)
   │  └─ csv.ts            (export CSV)
   ├─ components/
   │  ├─ layout/           (AppShell, BottomNav)
   │  ├─ ui/               (Spinner, StatusBadge)
   │  ├─ attendance/       (AbsenPanel)
   │  ├─ forms/            (LeaveForm, IzinForm, OvertimeForm, CorrectionForm)
   │  ├─ approval/         (TeamSection)
   │  └─ hrd/              (Recap, Employee, Location, Shift, Announcement, Holiday)
   └─ pages/
      ├─ LoginPage.tsx
      ├─ DashboardPage.tsx
      ├─ PengajuanPage.tsx
      ├─ RiwayatPage.tsx
      ├─ ApprovalPage.tsx
      ├─ HrdPage.tsx
      └─ ProfilePage.tsx
```

## 1. Setup Supabase

1. Buat proyek baru di Supabase.
2. Buka **SQL Editor**, lalu jalankan seluruh isi `supabase/schema.sql`.
3. Buka **Storage**, buat bucket bernama `attendance-proofs`.
   - Untuk kemudahan, buat bucket **public** (kode memakai `getPublicUrl`).
   - Jika bucket private, ganti `uploadProof` di `src/lib/api.ts` agar memakai signed URL.
4. Buka **Authentication -> Users**, buat user HRD pertama (email + password).
   - Trigger `handle_new_user` otomatis membuat baris di `profiles`.
   - Karyawan berikutnya bisa ditambah HRD dari menu **Karyawan -> Tambah Karyawan** setelah Edge Function `create-employee` dibagikan (lihat bawah).
5. Atur role user di tabel `profiles`:
   - `employee`, `kabag`, atau `hrd`.
   - Isi `placement_type` (`pusat` / `cabang`) dan `office_location_id` bila menambah lewat Dashboard.
6. Untuk KABAG, isi `departments.kabag_id` dengan id profil KABAG.
   - Ini dipakai oleh fungsi RLS `current_kabag_department_id()`.
   - KABAG juga bisa diberi `profiles.department_id` yang sama.
7. **Database lama:** jalankan `supabase/migration_branch_placement.sql` di SQL Editor. Langkah ini menambah kolom kategori lokasi dan penempatan karyawan. Jalankan juga `supabase/migration_fix_review_request.sql` agar approval KABAG/HRD berfungsi (perbaikan cast enum `request_status`), dan `supabase/migration_branch_operating_hours.sql` untuk jam operasional cabang per hari. Jam operasional diatur HRD di menu **Rekap -> Shift**.
8. **Edge Function tambah karyawan:**
   ```bash
   supabase functions deploy create-employee
   ```
   - Key Supabase dibaca otomatis dari `SUPABASE_PUBLISHABLE_KEYS` dan `SUPABASE_SECRET_KEYS` yang disediakan Supabase Edge Functions, jadi tidak perlu `supabase secrets set` manual.
   - Key hanya dipakai di server Edge Function. Jangan taruh di `.env` frontend, repo, atau aplikasi.
   - Jangan memakai legacy `anon` / `service_role` key.
9. Buat file `.env` dari `.env.example`, lalu isi:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxx
```

Ambil **publishable key** dari Supabase Dashboard -> **Project Settings -> API Keys**.
Jangan pakai legacy `anon` / `service_role` key. Aplikasi menolak key legacy dan key `sb_secret_...`.

### Catatan RLS

- Karyawan hanya melihat data miliknya.
- KABAG melihat data divisinya (profil, presensi, pengajuan).
- HRD melihat semua data dan bisa mengelola master data.
- HRD mengatur lokasi **Pusat** dan **Cabang** di menu **Lokasi**. Jenis lokasi ini menjadi pilihan penempatan karyawan.
- Di menu **Karyawan**, HRD bisa menambah karyawan, memilih penempatan Pusat/Cabang, memilih cabang terkait, serta memfilter daftar menurut penempatan atau cabang.
- Fungsi `review_request()` menjalankan approval dengan aman.
- Trigger `apply_leave_approval()` memotong kuota cuti tahunan satu kali saat `approved`.
- Trigger `apply_attendance_correction()` mengisi jam masuk/pulang setelah koreksi disetujui.

## 2. Jalankan Aplikasi

```bash
npm install
npm run dev
```

Tanpa `.env`, aplikasi berjalan dalam **mode demo**.
Pilih salah satu akun demo di halaman login:

- Budi Santoso (Karyawan, divisi Umum, Pusat)
- Siti Aminah (KABAG, divisi Umum, Pusat)
- Andi Wijaya (HRD, Pusat)
- Rina Lestari (Karyawan, divisi Keuangan, Cabang Bandung)

Di mode demo, tombol **"Pakai lokasi demo"** mengisi koordinat kantor agar absen bisa diuji dari mana saja.

Build produksi:

```bash
npm run build
npm run preview
```

Hasil build ada di `dist/`. Build ini juga menghasilkan `sw.js` dan `manifest.webmanifest`.

## 3. Panduan Build APK dengan Capacitor

PC ini tidak dipakai untuk build APK. Jalankan langkah ini di PC lain dengan Android Studio, atau pakai CI gratis di GitHub (lihat bawah).

### Syarat

- Node.js 22+
- Android Studio (Android SDK + JDK 17)
- Android platform yang disarankan oleh Capacitor

### Perintah

```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Di Android Studio: **Build -> Generate Signed Bundle / APK -> APK**, buat atau pilih keystore release, lalu build **release**.
File APK release:

```
android/app/build/outputs/apk/release/app-release.apk
```

Alternatif lewat CLI (APK release unsigned, lalu tanda tangani):

```bash
cd android
./gradlew assembleRelease
```

Untuk build release yang ditandatangani di GitHub Actions, ikuti bagian **Build APK produksi di cloud** di bawah.

### Izin Android

Plugin `@capacitor/geolocation` menambahkan izin lokasi.
Periksa `android/app/src/main/AndroidManifest.xml` dan pastikan ada:

```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.INTERNET" />
```

Izin kamera untuk selfie (`<input capture>`) biasanya ditangani file chooser WebView.
Jika kamera tidak terbuka pada perangkat tertentu, tambahkan:

```xml
<uses-permission android:name="android.permission.CAMERA" />
```

### Mode development langsung ke server Vite

Isi `CAPACITOR_SERVER_URL=http://IP-PC:5173` sebelum menjalankan `npx cap sync android`.
Kosongkan lagi untuk build produksi (memakai folder `dist`).

### Build APK produksi di cloud (tanpa PC kuat)

Repo ini berisi `.github/workflows/android-build.yml` yang membuat **APK release bertanda tangan**.

#### 1. Buat keystore release (sekali saja)

Di Git Bash:

```bash
bash scripts/make-keystore.sh "PasswordKuatAnda" presensi
```

Skrip membuat `keystore/release.p12` dan `keystore/release.p12.b64`.
Folder `keystore/` sudah masuk `.gitignore`. Jangan commit file keystore atau password.
Simpan keystore dan password di tempat aman. Keystore ini dipakai untuk semua update APK berikutnya.

#### 2. Isi GitHub Secrets

Buka repo GitHub -> **Settings -> Secrets and variables -> Actions -> New repository secret**:

- `ANDROID_KEYSTORE_BASE64` = seluruh isi file `keystore/release.p12.b64`
- `ANDROID_KEYSTORE_PASSWORD` = password yang Anda pakai di skrip
- `ANDROID_KEY_ALIAS` = alias, contoh `presensi`

Secret `ANDROID_KEY_PASSWORD` tidak diperlukan lagi. Keystore PKCS12 memakai password yang sama untuk keystore dan kunci.

Jika memakai Supabase, isi juga `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY`.

#### 3. Jalankan build

1. Push proyek ke GitHub (private repo lebih aman).
2. Buka tab **Actions -> Build Android APK (Release) -> Run workflow**.
3. Tunggu selesai, lalu unduh artifact `app-release-apk`.
4. Extract untuk mendapatkan `app-release.apk`.

Workflow ini memakai Node 22, JDK 17, dan Android SDK di GitHub runner.
APK release ditandatangani dengan `apksigner` lalu diverifikasi sebelum diunggah.
Setelah itu workflow menerbitkan GitHub Release dengan tag `v<versi>` dan file APK.

## Versioning dan Auto Update

Versi aplikasi ada di satu tempat: `src/lib/appVersion.ts` (`APP_VERSION`).
Format: `x.x.x(huruf)`, dimulai dari `0.0.1a`.

- Perubahan kecil: naikkan huruf, contoh `0.0.1a` -> `0.0.1b`.
- Perubahan besar: naikkan digit kedua, reset digit ketiga dan huruf, contoh `0.0.1a` -> `0.1.0a`.

Saat build APK, workflow membaca `APP_VERSION` untuk `versionName` dan `versionCode` Android.
Workflow juga membuat GitHub Release `v<versi>` dan mengunggah APK ke sana.

**Auto update APK:**
- Setiap kali aplikasi Android dibuka, aplikasi mengecek GitHub Release terbaru.
- Jika ada versi lebih baru, unduhan APK langsung dibuka otomatis lewat browser.
- Pengguna cukup membuka file APK lalu memilih **Install**.
- Tidak perlu tombol update manual.
- Cek ini berjalan di luar mode demo web dan butuh koneksi internet. Jika offline, aplikasi tetap jalan normal.
- Repo harus publik dan release harus publik agar bisa dicek tanpa login.
- Repo default: `semogaberdampak/up-sent`. Bisa diganti lewat `VITE_UPDATE_REPO=owner/nama-repo` di `.env`.

Catatan: karena APK ditandatangani dengan keystore yang sama, pembaruan bisa dipasang di atas versi lama tanpa menghapus data.

## 4. Catatan Teknis

- `vite-plugin-pwa` melakukan precache aset statis. Aplikasi tetap cepat dibuka setelah kunjungan pertama.
- Tidak ada library animasi berat. Hanya transisi CSS (`transition-all duration-150 active:scale-95`).
- Ikon memakai `lucide-react`.
- Kompresi gambar memakai Canvas: lebar maksimal 480px, kualitas 0.6.
- Rumus Haversine ada di `src/lib/haversine.ts` dan menghasilkan meter.
- `review_request()` dan trigger di SQL dijalankan dengan `security definer` agar aman.
- Mode demo memakai data lokal. Reset lewat menu Profil -> **Reset Data Demo**.

## Belum Diverifikasi

- `supabase/schema.sql` belum dijalankan ke PostgreSQL sungguhan di sesi ini.
- Alur Supabase asli (login email, upload Storage, RLS) belum diuji live karena butuh proyek Supabase.
- APK release belum di-build di PC ini; build dilakukan lewat GitHub Actions.
- Tampilan UI belum dicek lewat screenshot.
