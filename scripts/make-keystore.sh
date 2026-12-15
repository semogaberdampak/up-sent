#!/usr/bin/env bash
# Buat keystore release Android (PKCS12) untuk signing APK produksi.
# Pemakaian: bash scripts/make-keystore.sh <password> [alias]
set -euo pipefail

PASSWORD="${1:-}"
ALIAS="${2:-presensi}"
OUT_DIR="keystore"
OUT="$OUT_DIR/release.p12"

if [ -z "$PASSWORD" ]; then
  echo "Pemakaian: bash scripts/make-keystore.sh <password> [alias]" >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "OpenSSL tidak ditemukan. Jalankan di Git Bash atau instal OpenSSL." >&2
  exit 1
fi

if [ -f "$OUT" ]; then
  echo "File $OUT sudah ada. Pindahkan atau hapus dulu jika ingin membuat ulang." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
TMP="$OUT_DIR/.tmp"
rm -rf "$TMP"
mkdir -p "$TMP"
trap 'rm -rf "$TMP"' EXIT

# MSYS_NO_PATHCONV mencegah Git Bash mengubah "/CN=..." menjadi path Windows.
MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes \
  -keyout "$TMP/key.pem" -out "$TMP/cert.pem" \
  -days 10000 -subj "/CN=Presensi Karyawan" >/dev/null 2>&1

openssl pkcs12 -export \
  -inkey "$TMP/key.pem" -in "$TMP/cert.pem" \
  -name "$ALIAS" -out "$OUT" \
  -passout "pass:$PASSWORD"

base64 -w 0 "$OUT" > "$OUT.b64"

echo "Keystore dibuat: $OUT"
echo "Base64 dibuat:   $OUT.b64"
echo
echo "Tambahkan di GitHub -> Settings -> Secrets and variables -> Actions:"
echo "  ANDROID_KEY_ALIAS=$ALIAS"
echo "  ANDROID_KEYSTORE_PASSWORD=<password yang Anda isi>"
echo "  ANDROID_KEY_PASSWORD=<password yang Anda isi>"
echo "  ANDROID_KEYSTORE_BASE64=<isi lengkap file $OUT.b64>"
echo
echo "Simpan file $OUT dan password di tempat aman. Jangan commit ke Git."
