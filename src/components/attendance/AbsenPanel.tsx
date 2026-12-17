import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  RefreshCw
} from 'lucide-react';
import type { Attendance, BranchOperatingHour, OfficeLocation, Profile, Shift } from '@/types';
import { formatDistance, haversineDistanceMeters } from '@/lib/haversine';
import { getCurrentPosition, type GpsFix } from '@/lib/geolocation';
import { hasNativeCamera, takeSelfie } from '@/lib/camera';
import { submitAttendance, DEMO_MODE } from '@/lib/api';
import { calcLateMinutes, calcEarlyLeaveMinutes } from '@/lib/attendance';
import { InlineSpinner } from '@/components/ui/Spinner';
import { Modal } from '@/components/ui/Modal';

interface Props {
  profile: Profile;
  office: OfficeLocation | null;
  shift: Shift | null;
  branchHoursToday: BranchOperatingHour | null;
  attendance: Attendance | null;
  onUpdated: (att: Attendance) => void;
}

type GpsState = 'searching' | 'ok' | 'outside' | 'error' | 'mock';

function formatClock(d: Date): string {
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/\./g, ':');
}

export function AbsenPanel({ profile, office, shift, branchHoursToday, attendance, onUpdated }: Props) {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(new Date());
  const [locating, setLocating] = useState(false);
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [includeSelfie, setIncludeSelfie] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [takingPhoto, setTakingPhoto] = useState(false);
  const nativeCamera = hasNativeCamera();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const locate = useCallback(async () => {
    setLocating(true);
    setGpsError(null);
    setSuccessMsg(null);
    try {
      const f = await getCurrentPosition();
      setFix(f);
    } catch (err) {
      setFix(null);
      setGpsError(err instanceof Error ? err.message : 'Gagal mendapatkan lokasi.');
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    void locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [office?.id]);

  // Khusus cabang: jam operasional cabang hari ini menggantikan jam shift.
  const branchClosedToday =
    office?.category === 'cabang' && branchHoursToday?.is_closed === true;
  const branchSchedule =
    office?.category === 'cabang' &&
    branchHoursToday &&
    !branchHoursToday.is_closed &&
    branchHoursToday.open_time &&
    branchHoursToday.close_time
      ? {
          start_time: branchHoursToday.open_time,
          end_time: branchHoursToday.close_time
        }
      : null;
  const effectiveShift: Shift | null = shift
    ? branchSchedule
      ? { ...shift, ...branchSchedule }
      : shift
    : null;
  const lateTolerance = effectiveShift?.late_tolerance_minutes ?? 0;

  const distance = useMemo(() => {
    if (!office || !fix) return null;
    return haversineDistanceMeters(fix.latitude, fix.longitude, office.latitude, office.longitude);
  }, [office, fix]);

  const gpsState: GpsState = locating
    ? 'searching'
    : gpsError || !fix
      ? 'error'
      : fix.isMock
        ? 'mock'
        : distance != null && office && distance <= office.radius_meters
          ? 'ok'
          : 'outside';

  const outsideAllowed = gpsState === 'outside' && Boolean(office?.allow_outside);

  const mode: 'check_in' | 'check_out' | 'done' = !attendance?.check_in_at
    ? 'check_in'
    : !attendance.check_out_at
      ? 'check_out'
      : 'done';

  const gpsMeta: Record<GpsState, { label: string; dot: string; pill: string }> = {
    searching: { label: 'Mencari GPS...', dot: 'bg-accent-purple animate-pulse', pill: 'bg-accent-yellow text-accent-black border-[#e0cf7c]' },
    ok: { label: 'Dalam radius kantor', dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    outside: { label: 'Di luar radius kantor', dot: 'bg-red-500', pill: 'bg-red-50 text-red-800 border-red-200' },
    error: { label: 'GPS tidak tersedia', dot: 'bg-accent-purple', pill: 'bg-accent-yellow text-accent-black border-[#e0cf7c]' },
    mock: { label: 'Lokasi palsu terdeteksi', dot: 'bg-red-500', pill: 'bg-red-50 text-red-800 border-red-200' }
  };
  const meta = gpsMeta[gpsState];

  const lowAccuracy = Boolean(fix && fix.accuracy > 100);

  const canSubmit =
    Boolean(office && effectiveShift && fix) &&
    !branchClosedToday &&
    !locating &&
    !submitting &&
    mode !== 'done' &&
    gpsState !== 'error' &&
    gpsState !== 'mock' &&
    (gpsState !== 'outside' || outsideAllowed);

  const buttonLabel = (() => {
    if (submitting) return 'Memproses...';
    if (!office) return 'Lokasi kantor belum diatur';
    if (branchClosedToday) return 'Cabang tutup hari ini';
    if (!effectiveShift) return 'Shift belum diatur';
    if (locating) return 'Mencari GPS...';
    if (mode === 'done') return 'Presensi Selesai';
    if (mode === 'check_in') return outsideAllowed ? 'Presensi Dinas Luar' : 'Presensi Masuk';
    return outsideAllowed ? 'Pulang (Dinas Luar)' : 'Presensi Pulang';
  })();

  const buttonClass = (() => {
    if (!canSubmit) return 'bg-slate-300 text-slate-500';
    if (outsideAllowed) return 'bg-sky-600 text-white';
    if (mode === 'check_in') return 'bg-brand-700 text-white';
    return 'bg-slate-900 text-white';
  })();

  const handleSubmit = async () => {
    if (!canSubmit || !office || !effectiveShift || !fix || distance == null) return;
    setSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);
    try {
      const updated = await submitAttendance({
        profile,
        mode,
        fix,
        distance,
        office,
        shift: effectiveShift,
        branchHoursToday,
        photo: includeSelfie ? photoFile : null
      });
      onUpdated(updated);
      setConfirmOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['team-today'] });
      void queryClient.invalidateQueries({ queryKey: ['approval-requests'] });
      setSuccessMsg(
        mode === 'check_in'
          ? `Presensi masuk berhasil. Status: ${updated.status === 'terlambat' ? `Terlambat ${updated.late_minutes} menit` : updated.status === 'dinas_luar' ? 'Dinas Luar' : 'Hadir Tepat Waktu'}.`
          : `Presensi pulang berhasil disimpan.${updated.early_leave_minutes > 0 ? ` Pulang cepat ${updated.early_leave_minutes} menit.` : ''}`
      );
      setPhotoFile(null);
      setIncludeSelfie(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan presensi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTakeSelfie = async () => {
    setTakingPhoto(true);
    try {
      const file = await takeSelfie();
      if (file) setPhotoFile(file);
    } finally {
      setTakingPhoto(false);
    }
  };

  const useDemoLocation = () => {
    if (!office) return;
    setGpsError(null);
    setFix({
      latitude: office.latitude,
      longitude: office.longitude,
      accuracy: 10,
      timestamp: Date.now(),
      isMock: false
    });
  };

  // ringkasan keterlambatan / pulang cepat bila tombol ditekan sekarang
  const previewLate = effectiveShift ? calcLateMinutes(now, effectiveShift) : 0;
  const previewEarly = effectiveShift ? calcEarlyLeaveMinutes(now, effectiveShift) : 0;

  return (
    <section className="card">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Waktu sekarang</p>
          <p className="text-3xl font-bold tabular-nums text-slate-900">{formatClock(now)}</p>
          <p className="text-xs text-slate-500">
            {now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        {office && (
          <div className="max-w-[45%] text-right">
            <p className="flex items-center justify-end gap-1 text-xs font-semibold text-slate-700">
              <MapPin className="h-3.5 w-3.5 text-brand-700" /> {office.name}
            </p>
            <p className="text-[11px] text-slate-500">Radius {office.radius_meters} m</p>
            {effectiveShift && (
              <p className="text-[11px] text-slate-500">
                {branchSchedule ? 'Jam cabang ' : 'Shift '}
                {effectiveShift.start_time.slice(0, 5)}–{effectiveShift.end_time.slice(0, 5)}
              </p>
            )}
            {branchClosedToday && (
              <p className="text-[11px] font-medium text-amber-700">Cabang tutup hari ini</p>
            )}
          </div>
        )}
      </div>

      {/* Indikator GPS real-time */}
      <div className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${meta.pill}`}>
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{meta.label}</p>
          {gpsState === 'ok' || gpsState === 'outside' ? (
            <p className="text-xs opacity-80">
              Jarak: {formatDistance(distance)} • Akurasi ±{Math.round(fix?.accuracy ?? 0)} m
            </p>
          ) : gpsState === 'error' ? (
            <p className="text-xs opacity-80">{gpsError}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => void locate()}
          disabled={locating}
          className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-lg bg-white/60 transition-all duration-150 active:scale-95 disabled:opacity-50"
          aria-label="Perbarui lokasi GPS"
          title="Perbarui lokasi"
        >
          {locating ? <InlineSpinner /> : <RefreshCw className="h-4 w-4" />}
        </button>
      </div>

      {branchClosedToday && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Cabang tutup hari ini menurut jam operasional. Presensi tidak tersedia.
        </p>
      )}

      {branchSchedule && (
        <p className="mt-2 text-xs text-slate-500">
          Jam operasional cabang: {branchSchedule.start_time.slice(0, 5)}–{branchSchedule.end_time.slice(0, 5)} • toleransi{' '}
          {lateTolerance} menit
        </p>
      )}

      {lowAccuracy && gpsState !== 'error' && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Akurasi GPS rendah (±{Math.round(fix?.accuracy ?? 0)} m). Coba di area terbuka untuk hasil lebih akurat.
        </p>
      )}

      {gpsState === 'outside' && !office?.allow_outside && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Anda berada {formatDistance(distance)} dari kantor. Mendekat ke lokasi kantor untuk presensi.
        </p>
      )}

      {outsideAllowed && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-sky-700">
          <Navigation className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Presensi di luar radius akan ditandai sebagai <strong>Dinas Luar</strong>.
        </p>
      )}

      {fix?.isMock && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Aplikasi mendeteksi kemungkinan lokasi palsu (mock location). Matikan aplikasi pemalsu lokasi.
        </p>
      )}

      {/* Tombol absen utama */}
      <div className="flex flex-col items-center gap-3 py-5">
        <button
          type="button"
          onClick={() => {
            setSubmitError(null);
            setConfirmOpen(true);
          }}
          disabled={!canSubmit}
          className={`flex h-44 w-44 flex-col items-center justify-center gap-2 rounded-full text-center shadow-lg transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:shadow-none disabled:active:scale-100 ${buttonClass}`}
        >
          {submitting ? (
            <InlineSpinner className="h-9 w-9" />
          ) : mode === 'check_in' && canSubmit ? (
            <LogIn className="h-9 w-9" />
          ) : mode === 'check_out' && canSubmit ? (
            <LogOut className="h-9 w-9" />
          ) : (
            <CheckCircle2 className="h-9 w-9" />
          )}
          <span className="px-4 text-base font-bold leading-tight">{buttonLabel}</span>
          {canSubmit && mode === 'check_in' && gpsState === 'ok' && previewLate > 0 && (
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-medium">
              Terlambat ±{previewLate} menit
            </span>
          )}
          {canSubmit && mode === 'check_out' && gpsState === 'ok' && previewEarly > 0 && (
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-medium">
              Pulang cepat ±{previewEarly} menit
            </span>
          )}
        </button>

        {DEMO_MODE && office && (
          <button
            type="button"
            onClick={useDemoLocation}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-brand-700 underline-offset-2 transition-all duration-150 hover:underline active:scale-95"
          >
            <Navigation className="h-3.5 w-3.5" /> Pakai lokasi demo (dalam radius)
          </button>
        )}
      </div>

      {successMsg && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          {successMsg}
        </p>
      )}

      {attendance?.check_in_at && (
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-sm">
          <div>
            <p className="text-xs text-slate-500">Masuk</p>
            <p className="font-semibold text-slate-900">
              {new Date(attendance.check_in_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Pulang</p>
            <p className="font-semibold text-slate-900">
              {attendance.check_out_at
                ? new Date(attendance.check_out_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')
                : '--:--'}
            </p>
          </div>
        </div>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={mode === 'check_in' ? 'Konfirmasi Presensi Masuk' : 'Konfirmasi Presensi Pulang'}
        description={office?.name}
        size="sm"
        busy={submitting}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Waktu</p>
              <p className="text-lg font-bold tabular-nums text-slate-900">{formatClock(now)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Status lokasi</p>
              <p className="text-xs font-semibold leading-snug text-slate-900">{meta.label}</p>
              {distance != null && <p className="text-[11px] text-slate-500">{formatDistance(distance)}</p>}
            </div>
          </div>

          {effectiveShift && (
            <p className="text-xs text-slate-500">
              {branchSchedule ? 'Jam cabang' : 'Shift'} {effectiveShift.start_time.slice(0, 5)}–{effectiveShift.end_time.slice(0, 5)} • toleransi{' '}
              {lateTolerance} menit
            </p>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="check-row">
              <input
                type="checkbox"
                checked={includeSelfie}
                onChange={(e) => setIncludeSelfie(e.target.checked)}
              />
              <Camera className="h-4 w-4" />
              Lampirkan selfie (opsional)
            </label>
            {includeSelfie && (
              <div className="mt-2">
                {nativeCamera ? (
                  <button
                    type="button"
                    onClick={() => void handleTakeSelfie()}
                    disabled={takingPhoto}
                    className="btn-secondary min-h-[48px] w-full"
                  >
                    <Camera className="h-4 w-4" />
                    {takingPhoto ? 'Membuka kamera...' : photoFile ? 'Ambil ulang selfie' : 'Ambil selfie'}
                  </button>
                ) : (
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                    className="block min-h-[56px] w-full cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 file:mr-3 file:min-h-[40px] file:rounded-lg file:border-0 file:bg-brand-100 file:px-4 file:text-sm file:font-semibold file:text-brand-800"
                  />
                )}
                <p className="mt-1 text-xs text-slate-500">
                  Foto dikompres otomatis (maks. lebar 480px, kualitas 0.6) sebelum diunggah.
                  {photoFile ? ` Dipilih: ${photoFile.name}` : ' Belum ada foto.'}
                </p>
              </div>
            )}
          </div>

          {submitError && <p className="error-text">{submitError}</p>}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={!canSubmit}
              className={`btn btn-sm flex-1 ${buttonClass}`}
            >
              {submitting ? (
                <InlineSpinner />
              ) : mode === 'check_in' ? (
                <LogIn className="h-4 w-4" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              {submitting ? 'Memproses...' : buttonLabel}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
            >
              Batal
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
