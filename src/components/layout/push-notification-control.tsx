'use client';

import { useEffect, useState } from 'react';

function decodeKey(key: string) {
  return Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

export function PushNotificationControl() {
  const [key, setKey] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    if (Notification.permission === 'denied') return;
    let alive = true;
    void Promise.all([
      fetch('/api/notifikasi/push').then(response => response.json()),
      navigator.serviceWorker.getRegistration('/'),
    ]).then(async ([config, registration]) => {
      const active = await registration?.pushManager.getSubscription();
      if (alive && typeof config.publicKey === 'string') {
        setKey(config.publicKey);
        setEnabled(Boolean(active && config.enabled));
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!key && !message) return null;

  async function toggle() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (enabled) {
        const response = await fetch('/api/notifikasi/push', { method: 'DELETE' });
        if (!response.ok) throw new Error();
        const registration = await navigator.serviceWorker.getRegistration('/');
        await (await registration?.pushManager.getSubscription())?.unsubscribe();
        setEnabled(false);
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        if (permission === 'denied') {
          setKey('');
          setMessage('Izin diblokir. Notifikasi dalam SIADocs tetap tersedia.');
        }
        return;
      }
      await navigator.serviceWorker.register('/siadocs-push.js');
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(key),
      });
      const response = await fetch('/api/notifikasi/push', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(subscription),
      });
      if (!response.ok) throw new Error();
      setEnabled(true);
    } catch {
      setMessage('Pengaturan notifikasi perangkat belum dapat disimpan.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="border-t px-3 py-2 text-sm">
    {key && <button type="button" disabled={busy} className="min-h-9 underline" onClick={toggle}>
      {enabled ? 'Nonaktifkan notifikasi perangkat' : 'Aktifkan notifikasi perangkat'}
    </button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
