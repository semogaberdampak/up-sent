import { useState } from 'react';
import { CalendarDays, CheckCircle2, Clock3, FileText, Wrench } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { LeaveForm } from '@/components/forms/LeaveForm';
import { IzinForm } from '@/components/forms/IzinForm';
import { OvertimeForm } from '@/components/forms/OvertimeForm';
import { CorrectionForm } from '@/components/forms/CorrectionForm';
import { Modal } from '@/components/ui/Modal';

type Tab = 'cuti' | 'izin' | 'lembur' | 'koreksi';

const TABS: { id: Tab; label: string; desc: string; icon: typeof CalendarDays }[] = [
  { id: 'cuti', label: 'Cuti', desc: 'Tahunan, sakit, melahirkan', icon: CalendarDays },
  { id: 'izin', label: 'Izin', desc: 'Terlambat, pulang awal', icon: FileText },
  { id: 'lembur', label: 'Lembur', desc: 'Ajukan jam kerja tambahan', icon: Clock3 },
  { id: 'koreksi', label: 'Koreksi', desc: 'Lupa presensi masuk/pulang', icon: Wrench }
];

const MODAL_TITLE: Record<Tab, string> = {
  cuti: 'Pengajuan Cuti',
  izin: 'Pengajuan Izin',
  lembur: 'Permintaan Lembur',
  koreksi: 'Koreksi Presensi'
};

export default function PengajuanPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  if (!profile) return null;

  const handleSuccess = (message: string) => {
    setSuccessMsg(message);
    setTab(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Pengajuan</h1>
        <p className="text-sm text-slate-600">Pilih jenis pengajuan. Formulir akan terbuka dalam pop-up.</p>
      </div>

      <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Alur: <strong>Pending KABAG</strong> → <strong>Pending HRD</strong> → <strong>Approved</strong>. HRD dapat
        menyetujui langsung.
      </div>

      {successMsg && (
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {successMsg}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setSuccessMsg('');
              setTab(t.id);
            }}
            className="card flex flex-col items-start gap-2.5 p-4 text-left transition-all duration-150 active:scale-95"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
              <t.icon className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold text-slate-900">{t.label}</span>
              <span className="mt-0.5 block text-xs leading-snug text-slate-500">{t.desc}</span>
            </span>
          </button>
        ))}
      </div>

      <Modal
        open={tab !== null}
        onClose={() => setTab(null)}
        title={tab ? MODAL_TITLE[tab] : ''}
        description="Isi data lalu kirim. Hasilnya muncul di halaman Riwayat."
      >
        {tab === 'cuti' && <LeaveForm profile={profile} onSuccess={handleSuccess} />}
        {tab === 'izin' && <IzinForm profile={profile} onSuccess={handleSuccess} />}
        {tab === 'lembur' && <OvertimeForm profile={profile} onSuccess={handleSuccess} />}
        {tab === 'koreksi' && <CorrectionForm profile={profile} onSuccess={handleSuccess} />}
      </Modal>
    </div>
  );
}
