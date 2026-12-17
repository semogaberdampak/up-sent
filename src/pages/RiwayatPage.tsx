import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, FileText } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchMyAttendances, fetchMyRequests, PAGE_SIZE } from '@/lib/api';
import { formatDistance } from '@/lib/haversine';
import { formatTime, STATUS_CLASS, STATUS_LABEL } from '@/lib/attendance';
import { CardSkeleton, InlineSpinner } from '@/components/ui/Spinner';
import { RequestStatusBadge } from '@/components/ui/StatusBadge';

type Tab = 'presensi' | 'pengajuan';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function RiwayatPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab>('presensi');

  const requestsQuery = useQuery({
    queryKey: ['my-requests', profile?.id],
    queryFn: () => fetchMyRequests(profile!),
    enabled: !!profile
  });

  const attendancesQuery = useInfiniteQuery({
    queryKey: ['my-attendances', profile?.id],
    queryFn: ({ pageParam }) => fetchMyAttendances(profile!.id, pageParam, PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => (lastPage.length === PAGE_SIZE ? allPages.length : undefined),
    enabled: !!profile
  });

  if (!profile) return null;

  const attendances = attendancesQuery.data?.pages.flat() ?? [];
  const requests = requestsQuery.data ?? [];
  const loading = attendancesQuery.isPending || requestsQuery.isPending;
  const queryError = attendancesQuery.error ?? requestsQuery.error;
  const error = queryError
    ? queryError instanceof Error
      ? queryError.message
      : 'Gagal memuat riwayat.'
    : '';

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Riwayat</h1>
        <p className="text-sm text-slate-600">Presensi dan pengajuan Anda.</p>
      </div>

      <div className="flex gap-1 rounded-2xl border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setTab('presensi')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-95 ${
            tab === 'presensi' ? 'bg-brand-700 text-white' : 'text-slate-600'
          }`}
        >
          <CalendarDays className="h-4 w-4" /> Presensi
        </button>
        <button
          type="button"
          onClick={() => setTab('pengajuan')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-95 ${
            tab === 'pengajuan' ? 'bg-brand-700 text-white' : 'text-slate-600'
          }`}
        >
          <FileText className="h-4 w-4" /> Pengajuan ({requests.length})
        </button>
      </div>

      {error && (
        <div className="card border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
      )}

      {loading ? (
        <>
          <CardSkeleton />
          <CardSkeleton />
        </>
      ) : tab === 'presensi' ? (
        attendances.length === 0 ? (
          <div className="card py-8 text-center text-sm text-slate-500">Belum ada riwayat presensi.</div>
        ) : (
          <div className="space-y-2">
            {attendances.map((a) => (
              <div key={a.id} className="card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {new Date(`${a.attendance_date}T00:00:00`).toLocaleDateString('id-ID', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric'
                      })}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Masuk {formatTime(a.check_in_at)} • Pulang {formatTime(a.check_out_at)}
                    </p>
                  </div>
                  <span className={`badge shrink-0 ${STATUS_CLASS[a.status]}`}>{STATUS_LABEL[a.status]}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  {a.late_minutes > 0 && <span className="text-amber-700">Terlambat {a.late_minutes} menit</span>}
                  {a.early_leave_minutes > 0 && <span className="text-orange-700">Pulang cepat {a.early_leave_minutes} menit</span>}
                  {a.check_in_distance_m != null && <span>Jarak masuk {formatDistance(a.check_in_distance_m)}</span>}
                  {a.is_mock_location && (
                    <span className="flex items-center gap-1 text-red-700">
                      <AlertTriangle className="h-3 w-3" /> Terindikasi lokasi palsu
                    </span>
                  )}
                </div>
              </div>
            ))}
            {attendancesQuery.hasNextPage && (
              <button
                type="button"
                className="btn-secondary btn-sm w-full"
                disabled={attendancesQuery.isFetchingNextPage}
                onClick={() => void attendancesQuery.fetchNextPage()}
              >
                {attendancesQuery.isFetchingNextPage ? <InlineSpinner /> : null}
                {attendancesQuery.isFetchingNextPage ? 'Memuat...' : 'Muat lebih banyak'}
              </button>
            )}
          </div>
        )
      ) : requests.length === 0 ? (
        <div className="card py-8 text-center text-sm text-slate-500">Belum ada pengajuan.</div>
      ) : (
        <div className="space-y-2">
          {requests.map((r) => (
            <div key={`${r.kind}-${r.id}`} className="card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{r.label}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{r.detail}</p>
                </div>
                <RequestStatusBadge status={r.status} />
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Diajukan {formatDateTime(r.created_at)}</p>
              {r.rejection_reason && (
                <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-2 text-xs text-red-700">
                  Alasan penolakan: {r.rejection_reason}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
