import type { RequestStatus } from '@/types';

const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  pending_kabag: 'Menunggu KABAG',
  pending_hrd: 'Menunggu HRD',
  approved: 'Disetujui',
  rejected: 'Ditolak'
};

const REQUEST_STATUS_CLASS: Record<RequestStatus, string> = {
  pending_kabag: 'bg-accent-yellow text-accent-black',
  pending_hrd: 'bg-sky-100 text-sky-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800'
};

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  return <span className={`badge ${REQUEST_STATUS_CLASS[status]}`}>{REQUEST_STATUS_LABEL[status]}</span>;
}

export function requestStatusLabel(status: RequestStatus): string {
  return REQUEST_STATUS_LABEL[status];
}
