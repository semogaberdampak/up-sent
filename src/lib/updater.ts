import { isNewerVersion, UPDATE_REPO } from '@/lib/appVersion';

export interface UpdateInfo {
  version: string;
  downloadUrl: string;
  notes: string;
}

interface GithubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  assets?: { name?: string; browser_download_url?: string }[];
}

// Ambil rilis terbaru dari GitHub Releases. Return null jika tidak ada versi baru.
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  if (!UPDATE_REPO) return null;
  const response = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store'
  });
  if (!response.ok) return null;
  const release = (await response.json()) as GithubRelease;
  const version = (release.tag_name || '').replace(/^v/i, '');
  if (!version || !isNewerVersion(version)) return null;

  const apk = (release.assets || []).find((asset) => (asset.name || '').toLowerCase().endsWith('.apk'));
  if (!apk?.browser_download_url) return null;

  return {
    version,
    downloadUrl: apk.browser_download_url,
    notes: (release.body || '').trim()
  };
}
