import { useEffect } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';

export interface RealtimeTable {
  table: string;
  /** Filter Realtime, contoh: `attendance_date=eq.2026-01-05`. RLS tetap berlaku di server. */
  filter?: string;
}

// Pengajuan yang memengaruhi badge dan daftar approval.
export const APPROVAL_TABLES: RealtimeTable[] = [
  { table: 'leave_requests' },
  { table: 'overtime_requests' },
  { table: 'attendance_corrections' }
];

/**
 * Berlangganan perubahan Supabase Realtime pada tabel tertentu.
 * Saat ada perubahan, query dengan prefix `queryKey` di-invalidasi (dengan debounce singkat)
 * agar data diambil ulang. Event yang dikirim server sudah disaring oleh RLS, jadi pengguna
 * hanya menerima perubahan baris yang boleh ia lihat.
 * Mode demo (tanpa Supabase) tidak berlangganan apa pun.
 */
export function useRealtimeInvalidation(
  queryKey: QueryKey,
  tables: RealtimeTable[],
  enabled = true
): void {
  const queryClient = useQueryClient();
  const keyId = JSON.stringify(queryKey);
  const tablesKey = JSON.stringify(tables);

  useEffect(() => {
    if (!enabled || !isSupabaseEnabled || !supabase) return;

    let parsedKey: QueryKey;
    let parsedTables: RealtimeTable[];
    try {
      parsedKey = JSON.parse(keyId) as QueryKey;
      parsedTables = JSON.parse(tablesKey) as RealtimeTable[];
    } catch {
      return;
    }
    if (parsedTables.length === 0) return;

    const client = supabase;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const channel = client.channel(`rt-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    for (const item of parsedTables) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: item.table,
          ...(item.filter ? { filter: item.filter } : {})
        },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            void queryClient.invalidateQueries({ queryKey: parsedKey });
          }, 400);
        }
      );
    }

    channel.subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn(`Realtime ${status}; data tetap bisa dimuat ulang manual.`);
      }
    });

    return () => {
      if (timer) clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [keyId, tablesKey, enabled, queryClient]);
}

/** Langganan perubahan pengajuan (badge & daftar approval). */
export function useApprovalRealtime(enabled: boolean): void {
  useRealtimeInvalidation(['approval-requests'], APPROVAL_TABLES, enabled);
}
