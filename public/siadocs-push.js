self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (!data || !/^\/buka-notifikasi\/[0-9a-f-]{36}$/i.test(data.url)) return;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    if (clients.some(client => client.visibilityState === 'visible')) return;
    return self.registration.showNotification('SIADocs', {
      body: 'Ada pemberitahuan baru. Buka SIADocs untuk melihat detail.',
      tag: data.id,
      data: { url: data.url },
    });
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = event.notification.data?.url;
  if (!/^\/buka-notifikasi\/[0-9a-f-]{36}$/i.test(url || '')) return;
  event.waitUntil(self.clients.openWindow(url));
});
