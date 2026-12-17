# Usulan Desain Antrean Presensi Offline

Status: **usulan desain saja, belum diimplementasikan.** Dibuat di Fase 4.

## Tujuan
Karyawan tetap bisa menekan "Presensi Masuk/Pulang" saat sinyal lemah atau putus. Data disimpan di HP, lalu dikirim otomatis saat koneksi kembali. Server tetap menjadi sumber kebenaran.

## Batasan yang disepakati
- Hanya untuk presensi masuk dan pulang. Pengajuan cuti/izin/lembur/koreksi tetap online.
- Tidak mengubah RPC server-side yang ada (`check_in`, `check_out`).
- Mode demo tidak memakai antrean.
- Foto selfie (opsional) disimpan di antrean dan ikut diunggah saat sinkron.

## Model data (IndexedDB, database `presensi-offline`, store `attendanceQueue`)
Setiap item antrean:
| Field | Tipe | Keterangan |
|---|---|---|
| `id` | string (UUID) | Dibuat di HP. Dipakai sebagai kunci idempoten. |
| `mode` | `'check_in' \| 'check_out'` | Jenis presensi. |
| `employeeId` | string | Pemilik data. |
| `capturedAt` | ISO string | Waktu tombol ditekan (jam perangkat). |
| `latitude`, `longitude`, `accuracy`, `isMock` | number/boolean | Hasil GPS saat tombol ditekan. |
| `officeId` | string | Kantor yang dipakai saat presensi. |
| `photoBlob` | Blob (opsional) | Selfie terkompres. |
| `status` | `'pending' \| 'syncing' \| 'failed' \| 'synced'` | Status antrean. |
| `attempts` | number | Jumlah percobaan kirim. |
| `lastError` | string (opsional) | Pesan gagal terakhir. |

Batas: maksimal 10 item atau 7 hari. Item lebih lama atau lebih banyak ditolak dengan pesan jelas.

## Alur
1. Saat tombol presensi ditekan dan offline: validasi lokal tetap jalan (GPS, radius, mock location, jam). Jika lolos, simpan item ke IndexedDB, tampilkan status "Menunggu sinkron".
2. Saat online kembali (event `online` / plugin Network), proses antrean berurutan, satu item per waktu.
3. Pengiriman memakai RPC yang sama dengan tambahan parameter idempoten (lihat bagian Server). Jika sukses, item ditandai `synced` lalu dihapus setelah 24 jam.
4. Jika gagal validasi server (di luar radius, mock location, cabang tutup), item ditandai `failed` dan tidak dicoba ulang otomatis. Pengguna melihat alasannya dan memilih buang atau coba lagi.
5. Jika gagal jaringan, `attempts` naik dan coba lagi dengan backoff (1 menit, 5 menit, 15 menit, maksimal 1 jam).

## Perubahan server yang diperlukan (belum dibuat)
- RPC `check_in` dan `check_out` menerima parameter opsional `p_client_id uuid` dan `p_client_at timestamptz`.
- Tabel `attendances` mendapat kolom `client_id uuid` dengan unique index `(employee_id, client_id)` untuk mencegah data ganda saat percobaan ulang.
- Aturan waktu: server memakai `p_client_at` hanya jika masih dalam batas wajar (mis. selisih maksimal 15 menit dari jam server) dan tidak di masa depan. Di luar itu, tolak item. Perhitungan terlambat/pulang cepat tetap memakai jam server/klien tervalidasi itu.
- Validasi lokasi, mock location, jam operasional cabang, dan radius tetap dihitung ulang di server dari koordinat yang dikirim.
- Tanggal presensi mengikuti `p_client_at` yang sudah divalidasi, dalam zona `Asia/Jakarta`.

## UI yang diperlukan (belum dibuat)
- Indikator jumlah antrean di banner offline dan di halaman Riwayat ("N item menunggu sinkron").
- Status per item di AbsenPanel: menunggu, mengirim, gagal (dengan alasan dan tombol "Coba lagi"/"Buang").
- Peringatan bahwa presensi offline hanya diterima bila dikirim dalam batas waktu (usul: 15 menit).

## Keamanan dan penyalahgunaan
- Batas waktu 15 menit mengurangi risiko manipulasi jam perangkat.
- Mock location tetap ditolak (lokal dan server).
- Item hanya bisa dilihat/dihapus oleh pemiliknya (IndexedDB per perangkat). Saat logout, antrean milik user tersebut dihapus setelah konfirmasi.
- Foto selfie disimpan terenkripsi bawaan perangkat; dihapus setelah item terkirim.

## Pengujian yang disarankan saat implementasi
- Offline -> check-in -> online -> data muncul di server sekali saja (uji idempoten dengan kirim ganda).
- Dua item masuk lalu pulang berurutan -> urutan tetap.
- Item ditolak server -> status `failed`, tidak loop.
- Logout saat ada antrean -> perilaku sesuai keputusan (hapus atau tahan).
- Jam perangkat dimundurkan > 15 menit -> ditolak server.

## Pertanyaan terbuka untuk diputuskan sebelum implementasi
1. Batas waktu toleransi offline: 15 menit atau lebih lama (mis. 1 jam)?
2. Apakah check-out boleh offline jika check-in dilakukan online?
3. Perilaku logout saat antrean belum kosong: hapus atau blokir logout?
