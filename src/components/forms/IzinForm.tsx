import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileImage, Send } from 'lucide-react';
import type { LeaveType, Profile } from '@/types';
import { createLeaveRequest, LEAVE_LABELS } from '@/lib/api';
import { todayIso } from '@/lib/attendance';
import { InlineSpinner } from '@/components/ui/Spinner';

const IZIN_TYPES: LeaveType[] = ['izin_terlambat', 'izin_pulang_awal', 'izin_keperluan'];

export function IzinForm({ profile, onSuccess }: { profile: Profile; onSuccess?: (message: string) => void }) {
  const today = todayIso();
  const [leaveType, setLeaveType] = useState<LeaveType>('izin_terlambat');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: createLeaveRequest,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['approval-requests'] });
    }
  });
  const submitting = mutation.isPending;

  const isRange = leaveType === 'izin_keperluan';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSuccess('');
    if (!startDate) {
      setError('Tanggal wajib diisi.');
      return;
    }
    if (isRange && endDate < startDate) {
      setError('Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    if (!reason.trim()) {
      setError('Keterangan izin wajib diisi.');
      return;
    }
    setError('');
    try {
      await mutation.mutateAsync({
        employee_id: profile.id,
        leave_type: leaveType,
        start_date: startDate,
        end_date: isRange ? endDate : startDate,
        half_day: halfDay,
        reason,
        attachment: file
      });
      const message = 'Pengajuan izin berhasil dikirim dan menunggu persetujuan.';
      setReason('');
      setHalfDay(false);
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      if (onSuccess) onSuccess(message);
      else setSuccess(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim pengajuan.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="izin-type">
          Jenis izin
        </label>
        <select id="izin-type" className="input" value={leaveType} onChange={(e) => setLeaveType(e.target.value as LeaveType)}>
          {IZIN_TYPES.map((t) => (
            <option key={t} value={t}>
              {LEAVE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      <div className={isRange ? 'grid grid-cols-2 gap-3' : ''}>
        <div>
          <label className="label" htmlFor="izin-start">
            {isRange ? 'Tanggal mulai' : 'Tanggal'}
          </label>
          <input id="izin-start" type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        {isRange && (
          <div>
            <label className="label" htmlFor="izin-end">
              Tanggal selesai
            </label>
            <input id="izin-end" type="date" className="input" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        )}
      </div>

      <label className="check-row">
        <input type="checkbox" checked={halfDay} onChange={(e) => setHalfDay(e.target.checked)} />
        Setengah hari
      </label>

      <div>
        <label className="label" htmlFor="izin-reason">
          Keterangan
        </label>
        <textarea
          id="izin-reason"
          className="input"
          placeholder="Tulis keterangan izin..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>

      <div>
        <label className="label" htmlFor="izin-file">
          Lampiran (opsional)
        </label>
        <label className="file-pick">
          <FileImage className="h-5 w-5 shrink-0 text-brand-700" />
          <span className="truncate">{file ? file.name : 'Pilih foto...'}</span>
          <input
            ref={fileRef}
            id="izin-file"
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
        {submitting ? <InlineSpinner /> : <Send className="h-5 w-5" />}
        {submitting ? 'Mengirim...' : 'Kirim Pengajuan Izin'}
      </button>
    </form>
  );
}
