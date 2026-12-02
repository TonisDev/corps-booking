self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function managerHref(open) {
  const base = new URL('manager.html', self.registration.scope);
  if (open && open.t) {
    const bits = [open.t];
    if (open.id) bits.push(open.id);
    if (open.list) bits.push(open.list);
    base.hash = `qb=${bits.join(':')}`;
  }
  return base.href;
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (err) {
    data = {};
  }
  const title = data.title || 'QuickBook';
  const open = data.open && typeof data.open === 'object' ? data.open : null;
  const options = {
    body: data.body || '',
    icon: 'logos/quickbook_cropped.png',
    badge: 'logos/quickbook_cropped.png',
    data: { open }
  };
  if (data.tag) options.tag = data.tag;
  event.waitUntil((async () => {
    const shown = self.registration.showNotification(title, options);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((client) => {
      if (!String(client.url || '').includes('manager.html')) return;
      client.postMessage({ type: 'qb-fresh', open, title, body: options.body || '' });
    });
    await shown;
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const open = event.notification.data && event.notification.data.open;
  const target = managerHref(open);
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if (!String(client.url || '').includes('manager.html')) continue;
      if ('focus' in client) await client.focus();
      client.postMessage({ type: 'qb-open', open });
      return;
    }
    if (self.clients.openWindow) return self.clients.openWindow(target);
  })());
});
