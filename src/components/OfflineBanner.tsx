import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { WifiOff } from 'lucide-react';

// Banner status koneksi. Di Android memakai plugin Network, di browser memakai event online/offline.
export function OfflineBanner() {
  const [offline, setOffline] = useState(() => !navigator.onLine);

  useEffect(() => {
    const fromBrowser = () => setOffline(!navigator.onLine);
    window.addEventListener('online', fromBrowser);
    window.addEventListener('offline', fromBrowser);

    let active = true;
    let removeNative: (() => void) | undefined;

    if (Capacitor.isNativePlatform()) {
      void Network.getStatus()
        .then((status) => {
          if (active) setOffline(!status.connected);
        })
        .catch(() => {});
      void Network.addListener('networkStatusChange', (status) => {
        if (active) setOffline(!status.connected);
      }).then((listener) => {
        if (active) {
          removeNative = () => void listener.remove();
        } else {
          void listener.remove();
        }
      });
    }

    return () => {
      active = false;
      window.removeEventListener('online', fromBrowser);
      window.removeEventListener('offline', fromBrowser);
      removeNative?.();
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-amber-950 shadow-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      Tidak ada koneksi internet. Data yang tampil mungkin belum terbaru.
    </div>
  );
}
