export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'presensi-theme-v1';

export function getInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  const meta = document.getElementById('theme-color-meta');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#000000' : '#9929EA');
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // abaikan bila storage tidak tersedia
  }
}
