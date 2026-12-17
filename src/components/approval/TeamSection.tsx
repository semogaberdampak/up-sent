import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Users } from 'lucide-react';
import type { Profile } from '@/types';
import { fetchTeamToday } from '@/lib/api';
import { formatTime, STATUS_CLASS, STATUS_LABEL, todayIso } from '@/lib/attendance';
import { useRealtimeInvalidation } from '@/hooks/useRealtimeInvalidation';
import { CardSkeleton, InlineSpinner } from '@/components/ui/Spinner';

export function TeamSection({ profile }: { profile: Profile }) {
  const teamQuery = useQuery({
    queryKey: ['team-today', profile.id],
    queryFn: () => fetchTeamToday(profile)
  });

  // Perubahan presensi hari ini langsung menyegarkan daftar tim (RLS membatasi ke divisi KABAG).
  useRealtimeInvalidation(
    ['team-today', profile.id],
    [{ table: 'attendances', filter: `attendance_date=eq.${todayIso()}` }],
    profile.role === 'kabag' || profile.role === 'hrd'
  );

  const rows = teamQuery.data ?? [];
  const loading = teamQuery.isPending;
  const error = teamQuery.error
    ? teamQuery.error instanceof Error
      ? teamQuery.error.message
      : 'Gagal memuat kehadiran tim.'
    : '';
  const refreshing = teamQuery.isFetching && !teamQuery.isPending;

  const present = rows.filter((r) => r.attendance?.check_in_at).length;

  return (
    <div className="space-y-3">
      <div className="card flex items-center justify-between gap-3 p-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Kehadiran tim hari ini</p>
            <p className="text-xs text-slate-500">
              {present} dari {rows.length} anggota sudah presensi masuk • Diperbarui otomatis
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void teamQuery.refetch()}
          disabled={loading || refreshing}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 active:scale-95 disabled:opacity-50"
          aria-label="Muat ulang kehadiran tim"
        >
          {loading || refreshing ? <InlineSpinner /> : <RefreshCw className="h-4 w-4" />}
        </button>
      </div>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <>
          <CardSkeleton />
          <CardSkeleton />
        </>
      ) : rows.length === 0 ? (
        <div className="card py-8 text-center text-sm text-slate-500">Belum ada anggota tim.</div>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const a = r.attendance;
            return (
              <div key={r.employee_id} className="card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{r.employee_name}</p>
                    <p className="text-xs text-slate-500">
                      {r.department_name}
                      {r.position ? ` • ${r.position}` : ''}
                    </p>
                  </div>
                  {a?.check_in_at ? (
                    <span className={`badge shrink-0 ${STATUS_CLASS[a.status]}`}>{STATUS_LABEL[a.status]}</span>
                  ) : (
                    <span className="badge shrink-0 bg-slate-100 text-slate-500">Belum Presensi</span>
                  )}
                </div>
                {a?.check_in_at && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span>Masuk {formatTime(a.check_in_at)}</span>
                    <span>Pulang {formatTime(a.check_out_at)}</span>
                    {a.late_minutes > 0 && <span className="text-amber-700">Terlambat {a.late_minutes} mnt</span>}
                    {a.early_leave_minutes > 0 && (
                      <span className="text-orange-700">Pulang cepat {a.early_leave_minutes} mnt</span>
                    )}
                    {a.is_mock_location && <span className="font-semibold text-red-700">Lokasi palsu</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
