import { useState } from 'react';
import { CalendarDays, Clock3, FileText, Wrench } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { LeaveForm } from '@/components/forms/LeaveForm';
import { IzinForm } from '@/components/forms/IzinForm';
import { OvertimeForm } from '@/components/forms/OvertimeForm';
import { CorrectionForm } from '@/components/forms/CorrectionForm';

type Tab = 'cuti' | 'izin' | 'lembur' | 'koreksi';

const TABS: { id: Tab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'cuti', label: 'Cuti', icon: CalendarDays },
  { id: 'izin', label: 'Izin', icon: FileText },
  { id: 'lembur', label: 'Lembur', icon: Clock3 },
  { id: 'koreksi', label: 'Koreksi', icon: Wrench }
];

export default function PengajuanPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab>('cuti');
  if (!profile) return null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Pengajuan</h1>
        <p className="text-sm text-slate-600">Ajukan cuti, izin, lembur, atau koreksi presensi.</p>
      </div>

      <div className="flex gap-1 rounded-2xl border border-slate-200 bg-white p-1">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold transition-all duration-150 active:scale-95 ${
                active ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="card">
        <div className="mb-4 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Alur persetujuan: <strong>Pending KABAG</strong> → <strong>Pending HRD</strong> → <strong>Approved</strong>.
          HRD dapat menyetujui langsung (override).
        </div>

        <div key={tab} className="tab-panel">
          {tab === 'cuti' && <LeaveForm profile={profile} />}
          {tab === 'izin' && <IzinForm profile={profile} />}
          {tab === 'lembur' && <OvertimeForm profile={profile} />}
          {tab === 'koreksi' && <CorrectionForm profile={profile} />}
        </div>
      </div>
    </div>
  );
}
