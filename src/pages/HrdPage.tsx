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

      <div className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex min-h-[44px] min-w-[68px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-semibold transition-all duration-150 active:scale-95 ${
                active ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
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
