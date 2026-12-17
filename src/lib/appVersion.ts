// Satu-satunya sumber versi aplikasi.
// Format: x.x.x(huruf), contoh 0.0.1a.
// - Perubahan kecil: naikkan huruf (0.0.1a -> 0.0.1b).
// - Perubahan besar: naikkan digit kedua, reset digit ketiga dan huruf (0.0.1a -> 0.1.0a).
export const APP_VERSION = '0.0.1h';

// Repo GitHub tempat APK rilis diunggah (owner/nama-repo). Bisa diubah lewat .env.
export const UPDATE_REPO = (import.meta.env.VITE_UPDATE_REPO || 'semogaberdampak/up-sent').trim();

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  suffix: string;
}

export function parseVersion(value: string): ParsedVersion | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)([a-z]*)$/i.exec(value.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    suffix: match[4].toLowerCase()
  };
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (pa.suffix === pb.suffix) return 0;
  return pa.suffix > pb.suffix ? 1 : -1;
}

export function isNewerVersion(remote: string, current: string = APP_VERSION): boolean {
  return compareVersions(remote, current) > 0;
}

// versionCode Android yang selalu naik mengikuti versi.
export function toAndroidVersionCode(version: string = APP_VERSION): number {
  const parsed = parseVersion(version);
  if (!parsed) return 1;
  const letter = parsed.suffix ? parsed.suffix.charCodeAt(0) - 97 + 1 : 0;
  return (parsed.major * 10000 + parsed.minor * 100 + parsed.patch) * 100 + letter;
}
