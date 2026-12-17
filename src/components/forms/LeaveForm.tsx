import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, FileImage, Send } from 'lucide-react';
import type { LeaveType, Profile } from '@/types';
import { calcLeaveTotalDays, createLeaveRequest, LEAVE_LABELS } from '@/lib/api';
import { todayIso } from '@/lib/attendance';
import { InlineSpinner } from '@/components/ui/Spinner';

const CUTI_TYPES: LeaveType[] = ['cuti_tahunan', 'cuti_sakit', 'cuti_melahirkan', 'cuti_khusus'];

export function LeaveForm({ profile, onSuccess }: { profile: Profile; onSuccess?: (message: string) => void }) {
  const today = todayIso();
  const [leaveType, setLeaveType] = useState<LeaveType>('cuti_tahunan');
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

  const totalDays = useMemo(() => calcLeaveTotalDays(startDate, endDate, halfDay), [startDate, endDate, halfDay]);
  const needsDoctorNote = leaveType === 'cuti_sakit';

  const validate = (): string => {
    if (!startDate || !endDate) return 'Tanggal mulai dan selesai wajib diisi.';
    if (endDate < startDate) return 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
    if (totalDays <= 0) return 'Rentang tanggal tidak valid.';
    if (!reason.trim()) return 'Alasan cuti wajib diisi.';
    if (needsDoctorNote && !file) return 'Cuti sakit wajib melampirkan foto surat dokter.';
    if (leaveType === 'cuti_tahunan' && totalDays > profile.leave_quota) {
      return `Sisa kuota cuti tahunan Anda ${profile.leave_quota} hari.`;
    }
    return '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      setSuccess('');
      return;
    }
    setError('');
    setSuccess('');
    try {
      await mutation.mutateAsync({
        employee_id: profile.id,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        half_day: halfDay,
        reason,
        attachment: file
      });
      const message = 'Pengajuan cuti berhasil dikirim dan menunggu persetujuan KABAG.';
      setReason('');
      setFile(null);
      setHalfDay(false);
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
        <label className="label" htmlFor="cuti-type">
          Jenis cuti
        </label>
        <select id="cuti-type" className="input" value={leaveType} onChange={(e) => setLeaveType(e.target.value as LeaveType)}>
          {CUTI_TYPES.map((t) => (
            <option key={t} value={t}>
              {LEAVE_LABELS[t]}
            </option>
          ))}
        </select>
        {leaveType === 'cuti_tahunan' && (
          <p className="mt-1 text-xs text-slate-500">Sisa kuota cuti tahunan: {profile.leave_quota} hari</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="cuti-start">
            Tanggal mulai
          </label>
          <input id="cuti-start" type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cuti-end">
            Tanggal selesai
          </label>
          <input id="cuti-end" type="date" className="input" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>

      <label className="check-row">
        <input type="checkbox" checked={halfDay} onChange={(e) => setHalfDay(e.target.checked)} />
        Setengah hari (hanya untuk 1 hari)
      </label>

      <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-800">
        <CalendarDays className="h-4 w-4" />
        Total cuti: <strong>{totalDays} hari</strong>
      </div>

      <div>
        <label className="label" htmlFor="cuti-reason">
          Alasan
        </label>
        <textarea
          id="cuti-reason"
          className="input"
          placeholder="Tulis alasan cuti..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>

      <div>
        <label className="label" htmlFor="cuti-file">
          {needsDoctorNote ? 'Foto surat dokter (wajib)' : 'Lampiran (opsional)'}
        </label>
        <label className="file-pick">
          <FileImage className="h-5 w-5 shrink-0 text-brand-700" />
          <span className="truncate">{file ? file.name : 'Pilih foto...'}</span>
          <input
            ref={fileRef}
            id="cuti-file"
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
        {submitting ? 'Mengirim...' : 'Kirim Pengajuan Cuti'}
      </button>
    </form>
  );
}
