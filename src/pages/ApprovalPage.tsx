import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Paperclip, Users, XCircle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchApprovalRequests, reviewRequest } from '@/lib/api';
import { useApprovalRealtime } from '@/hooks/useRealtimeInvalidation';
import type { RequestWithEmployee, ReviewPayload } from '@/types';
import { CardSkeleton, InlineSpinner } from '@/components/ui/Spinner';
import { RequestStatusBadge } from '@/components/ui/StatusBadge';
import { TeamSection } from '@/components/approval/TeamSection';
import { Modal } from '@/components/ui/Modal';

type Tab = 'approval' | 'team';

export default function ApprovalPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('approval');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const itemsQuery = useQuery({
    queryKey: ['approval-requests', profile?.id],
    queryFn: () => fetchApprovalRequests(profile!),
    enabled: !!profile && profile.role !== 'employee'
  });
  // Pengajuan baru/perubahan status dari karyawan langsung muncul di daftar approval.
  useApprovalRealtime(!!profile && profile.role !== 'employee');
  const reviewMutation = useMutation({
    mutationFn: (payload: ReviewPayload) => reviewRequest(payload, profile!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['approval-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
      void queryClient.invalidateQueries({ queryKey: ['my-requests'] });
    }
  });

  if (!profile) return null;

  if (profile.role === 'employee') {
    return (
      <div className="card text-center text-sm text-slate-600">Halaman ini hanya untuk KABAG dan HRD.</div>
    );
  }

  const items = itemsQuery.data ?? [];
  const rejectingItem = rejectingId ? (items.find((i) => `${i.kind}-${i.id}` === rejectingId) ?? null) : null;
  const rejectBusy = rejectingId !== null && busyId === rejectingId;
  const loading = itemsQuery.isPending;
  const queryError = itemsQuery.error
    ? itemsQuery.error instanceof Error
      ? itemsQuery.error.message
      : 'Gagal memuat pengajuan.'
    : '';
  const shownError = error || queryError;

  const act = async (item: RequestWithEmployee, action: 'approve' | 'reject', reason?: string) => {
    const key = `${item.kind}-${item.id}`;
    setBusyId(key);
    setError('');
    setSuccess('');
    try {
      await reviewMutation.mutateAsync({ kind: item.kind, id: item.id, action, reason });
      setSuccess(
        action === 'approve'
          ? profile.role === 'kabag'
            ? `${item.label} milik ${item.employee_name} disetujui. Diteruskan ke HRD.`
            : `${item.label} milik ${item.employee_name} disetujui final.`
          : `${item.label} milik ${item.employee_name} ditolak.`
      );
      setRejectingId(null);
      setRejectReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses pengajuan.');
    } finally {
      setBusyId(null);
    }
  };

  const submitReject = async (item: RequestWithEmployee) => {
    if (!rejectReason.trim()) {
      setError('Alasan penolakan wajib diisi.');
      return;
    }
    await act(item, 'reject', rejectReason);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          {profile.role === 'hrd' ? 'Persetujuan HRD' : 'Persetujuan KABAG'}
        </h1>
        <p className="text-sm text-slate-600">
          {profile.role === 'hrd'
            ? 'Validasi akhir pengajuan. HRD dapat menyetujui langsung (override).'
            : 'Setujui atau tolak pengajuan anggota divisi Anda.'}
        </p>
      </div>

      <div className="flex gap-1 rounded-2xl border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setTab('approval')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-95 ${
            tab === 'approval' ? 'bg-brand-700 text-white' : 'text-slate-600'
          }`}
        >
          <ClipboardCheck className="h-4 w-4" /> Persetujuan
        </button>
        <button
          type="button"
          onClick={() => setTab('team')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-95 ${
            tab === 'team' ? 'bg-brand-700 text-white' : 'text-slate-600'
          }`}
        >
          <Users className="h-4 w-4" /> Tim Hari Ini
        </button>
      </div>

      {tab === 'team' ? (
        <div className="tab-panel">
          <TeamSection profile={profile} />
        </div>
      ) : (
        <div className="tab-panel space-y-4">
          {success && (
            <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {success}
            </p>
          )}
          {shownError && !rejectingId && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{shownError}</p>}

          {loading ? (
            <>
              <CardSkeleton />
              <CardSkeleton />
            </>
          ) : items.length === 0 ? (
            <div className="card py-8 text-center text-sm text-slate-500">
              Tidak ada pengajuan yang menunggu persetujuan.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const key = `${item.kind}-${item.id}`;
                const busy = busyId === key;
                const raw = item.raw as { attachment_url?: string | null };
                return (
                  <div key={key} className="card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">{item.employee_name}</p>
                        <p className="text-xs font-medium text-brand-700">{item.label}</p>
                      </div>
                      <RequestStatusBadge status={item.status} />
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.detail}</p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <span>
                        Diajukan{' '}
                        {new Date(item.created_at).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                      {raw.attachment_url && (
                        <a
                          href={raw.attachment_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-brand-700 underline"
                        >
                          <Paperclip className="h-3 w-3" /> Lihat bukti
                        </a>
                      )}
                    </div>

                    {profile.role === 'hrd' && item.status === 'pending_kabag' && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                        Belum disetujui KABAG. HRD dapat mengambil alih (override).
                      </p>
                    )}

                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        className="btn-primary btn-sm flex-1"
                        disabled={busy}
                        onClick={() => void act(item, 'approve')}
                      >
                        {busy ? <InlineSpinner /> : <CheckCircle2 className="h-4 w-4" />}
                        Setujui
                      </button>
                      <button
                        type="button"
                        className="btn-danger btn-sm flex-1"
                        disabled={busy}
                        onClick={() => {
                          setRejectingId(key);
                          setRejectReason('');
                          setError('');
                        }}
                      >
                        <XCircle className="h-4 w-4" /> Tolak
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <Modal
        open={rejectingId !== null}
        onClose={() => {
          setRejectingId(null);
          setRejectReason('');
          setError('');
        }}
        title="Tolak Pengajuan"
        description={rejectingItem ? `${rejectingItem.label} • ${rejectingItem.employee_name}` : undefined}
        size="sm"
        busy={rejectBusy}
      >
        <div className="space-y-3">
          {rejectingItem && <p className="text-sm leading-relaxed text-slate-600">{rejectingItem.detail}</p>}
          <div>
            <label className="label" htmlFor="reject-reason">
              Alasan penolakan
            </label>
            <textarea
              id="reject-reason"
              className="input"
              placeholder="Tulis alasan penolakan..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              autoFocus
            />
          </div>
          {error && <p className="error-text">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-danger btn-sm flex-1"
              disabled={rejectBusy}
              onClick={() => {
                if (rejectingItem) void submitReject(rejectingItem);
              }}
            >
              {rejectBusy ? <InlineSpinner /> : <XCircle className="h-4 w-4" />}
              Kirim Penolakan
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={rejectBusy}
              onClick={() => {
                setRejectingId(null);
                setRejectReason('');
                setError('');
              }}
            >
              Batal
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
