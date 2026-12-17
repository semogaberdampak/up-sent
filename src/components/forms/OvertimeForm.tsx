import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock3, Send } from 'lucide-react';
import type { Profile } from '@/types';
import { calcOvertimeMinutes, createOvertimeRequest } from '@/lib/api';
import { todayIso } from '@/lib/attendance';
import { InlineSpinner } from '@/components/ui/Spinner';

export function OvertimeForm({ profile, onSuccess }: { profile: Profile; onSuccess?: (message: string) => void }) {
  const [workDate, setWorkDate] = useState(todayIso());
  const [startTime, setStartTime] = useState('17:00');
  const [endTime, setEndTime] = useState('19:00');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: createOvertimeRequest,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['approval-requests'] });
    }
  });
  const submitting = mutation.isPending;

  const duration = useMemo(() => calcOvertimeMinutes(startTime, endTime), [startTime, endTime]);
  const hours = Math.floor(duration / 60);
  const mins = duration % 60;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSuccess('');
    if (!workDate) {
      setError('Tanggal lembur wajib diisi.');
      return;
    }
    if (!startTime || !endTime) {
      setError('Jam mulai dan jam selesai wajib diisi.');
      return;
    }
    if (duration <= 0) {
      setError('Jam selesai harus setelah jam mulai.');
      return;
    }
    if (!description.trim()) {
      setError('Keterangan pekerjaan wajib diisi.');
      return;
    }
    setError('');
    try {
      await mutation.mutateAsync({
        employee_id: profile.id,
        work_date: workDate,
        start_time: startTime,
        end_time: endTime,
        description
      });
      const message = 'Permintaan lembur berhasil dikirim dan menunggu persetujuan KABAG.';
      setDescription('');
      if (onSuccess) onSuccess(message);
      else setSuccess(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim permintaan lembur.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="ot-date">
          Tanggal lembur
        </label>
        <input id="ot-date" type="date" className="input" value={workDate} onChange={(e) => setWorkDate(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="ot-start">
            Jam mulai
          </label>
          <input id="ot-start" type="time" className="input" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="ot-end">
            Jam selesai
          </label>
          <input id="ot-end" type="time" className="input" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-800">
        <Clock3 className="h-4 w-4" />
        Estimasi durasi: <strong>{duration > 0 ? `${hours} jam ${mins} menit` : '-'}</strong>
      </div>

      <div>
        <label className="label" htmlFor="ot-desc">
          Keterangan pekerjaan
        </label>
        <textarea
          id="ot-desc"
          className="input"
          placeholder="Tulis pekerjaan yang dikerjakan saat lembur..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      {error && <p className="error-text">{error}</p>}
      {success && (
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {success}
        </p>
      )}

      <button type="submit" className="btn-primary w-full" disabled={submitting}>
        {submitting ? <InlineSpinner /> : <Send className="h-5 w-5" />}
        {submitting ? 'Mengirim...' : 'Kirim Permintaan Lembur'}
      </button>
    </form>
  );
}
