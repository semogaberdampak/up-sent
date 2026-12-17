import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileImage, Wrench } from 'lucide-react';
import type { Profile } from '@/types';
import { createCorrectionRequest } from '@/lib/api';
import { todayIso } from '@/lib/attendance';
import { InlineSpinner } from '@/components/ui/Spinner';

export function CorrectionForm({ profile, onSuccess }: { profile: Profile; onSuccess?: (message: string) => void }) {
  const [correctionType, setCorrectionType] = useState<'check_in' | 'check_out'>('check_in');
  const [correctionDate, setCorrectionDate] = useState(todayIso());
  const [correctedTime, setCorrectedTime] = useState('08:00');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: createCorrectionRequest,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['approval-requests'] });
    }
  });
  const submitting = mutation.isPending;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSuccess('');
    if (!correctionDate) {
      setError('Tanggal koreksi wajib diisi.');
      return;
    }
    if (!correctedTime) {
      setError('Jam koreksi wajib diisi.');
      return;
    }
    if (!reason.trim()) {
      setError('Alasan koreksi wajib diisi.');
      return;
    }
    setError('');
    try {
      await mutation.mutateAsync({
        employee_id: profile.id,
        correction_type: correctionType,
        correction_date: correctionDate,
        corrected_time: correctedTime,
        reason,
        attachment: file
      });
      const message = 'Pengajuan koreksi presensi berhasil dikirim dan menunggu persetujuan.';
      setReason('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      if (onSuccess) onSuccess(message);
      else setSuccess(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim koreksi.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="corr-type">
          Jenis koreksi
        </label>
        <select
          id="corr-type"
          className="input"
          value={correctionType}
          onChange={(e) => setCorrectionType(e.target.value as 'check_in' | 'check_out')}
        >
          <option value="check_in">Lupa presensi masuk</option>
          <option value="check_out">Lupa presensi pulang</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="corr-date">
            Tanggal presensi
          </label>
          <input id="corr-date" type="date" className="input" value={correctionDate} max={todayIso()} onChange={(e) => setCorrectionDate(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="corr-time">
            Jam seharusnya
          </label>
          <input id="corr-time" type="time" className="input" value={correctedTime} onChange={(e) => setCorrectedTime(e.target.value)} />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="corr-reason">
          Alasan koreksi
        </label>
        <textarea
          id="corr-reason"
          className="input"
          placeholder="Contoh: lupa absen pulang karena sinyal hilang..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>

      <div>
        <label className="label" htmlFor="corr-file">
          Bukti pendukung (opsional)
        </label>
        <label className="file-pick">
          <FileImage className="h-5 w-5 shrink-0 text-brand-700" />
          <span className="truncate">{file ? file.name : 'Pilih foto...'}</span>
          <input
            ref={fileRef}
            id="corr-file"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <p className="mt-1 text-xs text-slate-500">Gambar dikompres otomatis sebelum diunggah.</p>
      </div>

      {error && <p className="error-text">{error}</p>}
      {success && (
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {success}
        </p>
      )}

      <button type="submit" className="btn-primary w-full" disabled={submitting}>
        {submitting ? <InlineSpinner /> : <Wrench className="h-5 w-5" />}
        {submitting ? 'Mengirim...' : 'Kirim Koreksi Presensi'}
      </button>
    </form>
  );
}
