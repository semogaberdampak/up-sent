import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Keyboard, KeyboardResize } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { Theme } from '@/lib/theme';

// Semua fungsi di file ini aman dipanggil di web: plugin Capacitor jadi no-op.
export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function initNativeUi(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
  } catch {
    // abaikan bila perangkat tidak mendukung
  }
  try {
    await Keyboard.setResizeMode({ mode: KeyboardResize.Body });
  } catch {
    // abaikan bila perangkat tidak mendukung
  }
  try {
    await SplashScreen.hide({ fadeOutDuration: 200 });
  } catch {
    // splash screen mungkin sudah tertutup otomatis
  }
}

export async function syncStatusBar(theme: Theme): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: theme === 'dark' ? '#000000' : '#ffffff' });
  } catch {
    // abaikan
  }
}

/** Pasang listener tombol back Android. Mengembalikan fungsi untuk melepas listener. */
export function onBackButton(handler: () => void): () => void {
  if (!isNativeAndroid()) return () => {};
  let disposed = false;
  let remove: (() => void) | undefined;
  void App.addListener('backButton', handler).then((listener) => {
    if (disposed) {
      void listener.remove();
    } else {
      remove = () => void listener.remove();
    }
  });
  return () => {
    disposed = true;
    remove?.();
  };
}

export async function minimizeApp(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await App.minimizeApp();
  } catch {
    // abaikan
  }
}
