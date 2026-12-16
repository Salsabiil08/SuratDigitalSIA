'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { markNotificationAsReadAction } from '@/server/actions/notifications';

export function OpenNotificationClient({ id, destination }: { id: string; destination: string }) {
  const router = useRouter();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void markNotificationAsReadAction(id).then(result => {
      if (result.success) window.dispatchEvent(new Event('siadocs:notifications-refresh'));
    }).catch(() => {}).finally(() => router.replace(destination));
  }, [destination, id, router]);
  return <p role="status" className="p-4 text-sm">Membuka pemberitahuan…</p>;
}
