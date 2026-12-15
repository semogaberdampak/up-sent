import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, RefreshCw } from 'lucide-react';
import { APP_VERSION } from '@/lib/appVersion';
import { checkForUpdate, type UpdateInfo } from '@/lib/updater';
import { InlineSpinner } from '@/components/ui/Spinner';

// Cek pembaruan otomatis setiap aplikasi Android dibuka.
// Jika ada versi baru, unduhan APK langsung dibuka.
export function AutoUpdateGate() {
  const checked = useRef(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);

  const openDownload = (url: string) => {
    if (Capacitor.isNativePlatform()) {
      window.open(url, '_system');
    } else {
      window.open(url, '_blank', 'noopener');
    }
  };

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    if (!Capacitor.isNativePlatform()) return;
    if (Capacitor.getPlatform() !== 'android') return;

    let cancelled = false;
    setChecking(true);
    checkForUpdate()
      .then((result) => {
        if (cancelled || !result) return;
        setUpdate(result);
        openDownload(result.downloadUrl);
      })
      .catch(() => {
        // Offline atau gagal cek versi: aplikasi tetap jalan normal.
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!update) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4">
      <div className="card w-full max-w-sm space-y-4" role="dialog" aria-modal="true" aria-label="Pembaruan aplikasi">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
            {checking ? <InlineSpinner /> : <Download className="h-5 w-5" />}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Pembaruan tersedia</h2>
            <p className="text-sm text-slate-600">
              Versi {update.version} (sekarang {APP_VERSION})
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600">
          Aplikasi membuka halaman unduhan APK secara otomatis. Setelah selesai diunduh, buka file APK dan pilih
          <strong> Install</strong>. Jika diminta, izinkan pemasangan dari browser ini.
        </p>

        {update.notes && <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">{update.notes}</p>}

        <div className="space-y-2">
          <button type="button" className="btn-primary w-full" onClick={() => openDownload(update.downloadUrl)}>
            <Download className="h-5 w-5" /> Unduh APK {update.version}
          </button>
          <button type="button" className="btn-secondary w-full" onClick={() => setUpdate(null)}>
            <RefreshCw className="h-5 w-5" /> Nanti saja
          </button>
        </div>
      </div>
    </div>
  );
}
