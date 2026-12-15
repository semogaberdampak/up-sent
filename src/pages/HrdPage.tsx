import { useState } from 'react';
import { BarChart3, CalendarOff, Clock3, MapPin, Megaphone, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { RecapSection } from '@/components/hrd/RecapSection';
import { EmployeeSection } from '@/components/hrd/EmployeeSection';
import { LocationSection } from '@/components/hrd/LocationSection';
import { ShiftSection } from '@/components/hrd/ShiftSection';
import { AnnouncementSection } from '@/components/hrd/AnnouncementSection';
import { HolidaySection } from '@/components/hrd/HolidaySection';

type Tab = 'rekap' | 'karyawan' | 'lokasi' | 'shift' | 'pengumuman' | 'libur';

const TABS: { id: Tab; label: string; icon: typeof BarChart3 }[] = [
  { id: 'rekap', label: 'Rekap', icon: BarChart3 },
  { id: 'karyawan', label: 'Karyawan', icon: Users },
  { id: 'lokasi', label: 'Lokasi', icon: MapPin },
  { id: 'shift', label: 'Shift', icon: Clock3 },
  { id: 'pengumuman', label: 'Info', icon: Megaphone },
  { id: 'libur', label: 'Libur', icon: CalendarOff }
];

export default function HrdPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab>('rekap');
  if (!profile) return null;

  if (profile.role !== 'hrd') {
    return <div className="card text-center text-sm text-slate-600">Halaman ini hanya untuk HRD.</div>;
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Rekap &amp; Master Data HRD</h1>
        <p className="text-sm text-slate-600">Rekapitulasi absensi, geofencing, shift, pengumuman, dan hari libur.</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-xs font-semibold transition-all duration-150 active:scale-95 ${
                active
                  ? 'border-transparent bg-accent-purple text-white shadow-md'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-500 hover:bg-slate-50'
              }`}
            >
              <t.icon className="h-6 w-6" />
              <span className="text-center leading-tight">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div key={tab} className="tab-panel">
        {tab === 'rekap' && <RecapSection />}
        {tab === 'karyawan' && <EmployeeSection />}
        {tab === 'lokasi' && <LocationSection />}
        {tab === 'shift' && <ShiftSection />}
        {tab === 'pengumuman' && <AnnouncementSection />}
        {tab === 'libur' && <HolidaySection />}
      </div>
    </div>
  );
}
