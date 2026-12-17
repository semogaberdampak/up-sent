import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, Clock3, Megaphone, PartyPopper, ClipboardCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchApprovalRequests, fetchHomeData, type HomeData } from '@/lib/api';
import { useApprovalRealtime, useRealtimeInvalidation } from '@/hooks/useRealtimeInvalidation';
import { STATUS_CLASS, STATUS_LABEL, todayIso } from '@/lib/attendance';
import { AbsenPanel } from '@/components/attendance/AbsenPanel';
import { CardSkeleton } from '@/components/ui/Spinner';
import type { Attendance } from '@/types';

function greeting(hour: number): string {
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export default function DashboardPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const homeQueryKey = useMemo(
    () =>
      [
        'home',
        profile?.id,
        profile?.office_location_id,
        profile?.placement_type,
        profile?.department_id,
        profile?.section,
        profile?.position
      ] as const,
    [
      profile?.id,
      profile?.office_location_id,
      profile?.placement_type,
      profile?.department_id,
      profile?.section,
      profile?.position
    ]
  );
  const homeQuery = useQuery({
    queryKey: homeQueryKey,
    queryFn: () => fetchHomeData(profile!),
    enabled: !!profile
  });
  const pendingQuery = useQuery({
    queryKey: ['approval-requests', profile?.id],
    queryFn: () => fetchApprovalRequests(profile!),
    enabled: !!profile && profile.role !== 'employee'
  });
  // Badge jumlah pengajuan menunggu ikut berubah saat ada pengajuan baru (mode Supabase).
  useApprovalRealtime(!!profile && profile.role !== 'employee');

  // Perubahan shift, aturan shift, lokasi, atau profil memuat ulang data presensi otomatis.
  const homeRealtimeTables = useMemo(
    () => [
      { table: 'shifts' },
      { table: 'shift_rules' },
      { table: 'office_locations' },
      ...(profile ? [{ table: 'profiles', filter: `id=eq.${profile.id}` }] : [])
    ],
    [profile?.id]
  );
  useRealtimeInvalidation(homeQueryKey, homeRealtimeTables, !!profile);

  const data = homeQuery.data ?? null;
  const loading = homeQuery.isPending;
  const error = homeQuery.error
    ? homeQuery.error instanceof Error
      ? homeQuery.error.message
      : 'Gagal memuat data.'
    : '';
  const pendingCount = profile?.role !== 'employee' && pendingQuery.data ? pendingQuery.data.length : null;

  const handleAttendanceUpdated = (updated: Attendance) => {
    queryClient.setQueryData<HomeData>(homeQueryKey, (prev) => {
      if (!prev) return prev;
      const others = prev.attendances.filter((a) => a.id !== updated.id);
      return {
        ...prev,
        todayAttendance: updated,
        attendances: [updated, ...others].sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
      };
    });
    void queryClient.invalidateQueries({ queryKey: ['my-attendances', profile?.id] });
  };

  const stats = useMemo(() => {
    const month = todayIso().slice(0, 7);
    const list = (data?.attendances ?? []).filter((a) => a.attendance_date.startsWith(month) && a.check_in_at);
    const late = list.filter((a) => a.status === 'terlambat').length;
    return { present: list.length, late };
  }, [data]);

  if (!profile) return null;

  const today = todayIso();
  const todayHoliday = data?.holidays.find((h) => h.holiday_date === today);
  const firstAnnouncement = data?.announcements[0];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-600">
            {greeting(new Date().getHours())},
          </p>
          <h1 className="text-xl font-bold text-slate-900">{profile.full_name}</h1>
          <p className="text-xs text-slate-500">
            {profile.department?.name || '-'}{profile.section ? ` / ${profile.section}` : ''} •{' '}
            {profile.position || 'Karyawan'} •{' '}
            {profile.placement_type === 'cabang' ? 'Cabang' : 'Pusat'}
            {profile.office_location?.name ? ` - ${profile.office_location.name}` : ''}
          </p>
        </div>
        <div className="rounded-xl bg-brand-100 px-3 py-2 text-right">
          <p className="text-[11px] font-medium text-brand-800">Sisa cuti</p>
          <p className="text-lg font-bold leading-tight text-brand-800">{profile.leave_quota} hari</p>
        </div>
      </div>

      {todayHoliday && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          <PartyPopper className="h-4 w-4 shrink-0" />
          <span>
            Hari ini libur: <strong>{todayHoliday.name}</strong>
          </span>
        </div>
      )}

      {firstAnnouncement && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
          <div className="flex items-start gap-2.5">
            <Megaphone className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-sky-900">{firstAnnouncement.title}</p>
              <p className="mt-0.5 text-sm text-sky-800">{firstAnnouncement.content}</p>
            </div>
          </div>
          {data && data.announcements.length > 1 && (
            <p className="mt-2 pl-7 text-xs text-sky-700">
              +{data.announcements.length - 1} pengumuman lainnya
            </p>
          )}
        </div>
      )}

      {error && (
        <div className="card border-red-200 bg-red-50">
          <p className="text-sm text-red-700">{error}</p>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => void homeQuery.refetch()}>
            Coba lagi
          </button>
        </div>
      )}

      {loading && !data ? (
        <>
          <CardSkeleton />
          <CardSkeleton />
        </>
      ) : data ? (
        <>
          <AbsenPanel
            profile={profile}
            office={data.office}
            shift={data.shift}
            branchHoursToday={data.branchHoursToday}
            attendance={data.todayAttendance}
            onUpdated={handleAttendanceUpdated}
          />

          {profile.role !== 'employee' && (
            <Link
              to="/approval"
              className="card flex items-center justify-between transition-all duration-150 active:scale-95"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <ClipboardCheck className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-slate-900">Pengajuan menunggu persetujuan</span>
                  <span className="block text-xs text-slate-500">
                    {pendingCount == null ? 'Memuat...' : `${pendingCount} pengajuan`}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-5 w-5 text-slate-400" />
            </Link>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div className="card p-3">
              <CalendarDays className="h-4 w-4 text-brand-700" />
              <p className="mt-1 text-2xl font-bold leading-none text-slate-900">{stats.present}</p>
              <p className="mt-1 text-[11px] leading-tight text-slate-500">Hadir bulan ini</p>
            </div>
            <div className="card p-3">
              <Clock3 className="h-4 w-4 text-amber-600" />
              <p className="mt-1 text-2xl font-bold leading-none text-slate-900">{stats.late}</p>
              <p className="mt-1 text-[11px] leading-tight text-slate-500">Terlambat</p>
            </div>
            <div className="card p-3">
              <ChevronRight className="h-4 w-4 text-slate-400" />
              <p className="mt-1 text-2xl font-bold leading-none text-slate-900">{profile.leave_quota}</p>
              <p className="mt-1 text-[11px] leading-tight text-slate-500">Sisa cuti</p>
            </div>
          </div>

          <div className="card">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Riwayat terbaru</h2>
              <Link to="/riwayat" className="text-xs font-semibold text-brand-700">
                Lihat semua
              </Link>
            </div>
            {data.attendances.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">Belum ada data presensi.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.attendances.slice(0, 4).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {new Date(`${a.attendance_date}T00:00:00`).toLocaleDateString('id-ID', {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short'
                        })}
                      </p>
                      <p className="text-xs text-slate-500">
                        Masuk{' '}
                        {a.check_in_at
                          ? new Date(a.check_in_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')
                          : '--:--'}{' '}
                        • Pulang{' '}
                        {a.check_out_at
                          ? new Date(a.check_out_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')
                          : '--:--'}
                      </p>
                    </div>
                    <span className={`badge shrink-0 ${STATUS_CLASS[a.status]}`}>{STATUS_LABEL[a.status]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}

    </div>
  );
}
