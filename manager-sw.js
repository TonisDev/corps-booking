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
  const urgent = data.urgency !== 'normal';
  const act = data.act && typeof data.act === 'object' ? data.act : null;
  const options = {
    body: data.body || '',
    icon: 'logos/quickbook_cropped.png',
    badge: 'logos/quickbook_cropped.png',
    data: { open, act }
  };
  if (data.tag) options.tag = data.tag;
  if (Array.isArray(data.actions)) {
    const actions = data.actions.slice(0, 2).map((item) => ({
      action: String(item && item.action || '').slice(0, 20),
      title: String(item && item.title || '').slice(0, 40)
    })).filter((item) => item.action && item.title);
    if (actions.length) options.actions = actions;
  }
  if (urgent) {
    options.requireInteraction = true;
    options.vibrate = [200, 100, 200];
    if (options.tag) options.renotify = true;
  }
  event.waitUntil((async () => {
    const shown = self.registration.showNotification(title, options).catch(() => {
      const fallback = Object.assign({}, options);
      delete fallback.actions;
      return self.registration.showNotification(title, fallback);
    });
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((client) => {
      if (!String(client.url || '').includes('manager.html')) return;
      client.postMessage({ type: 'qb-fresh', open, title, body: options.body || '' });
    });
    await shown;
  })());
});

function notifyManagers(open) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    windows.forEach((client) => {
      if (!String(client.url || '').includes('manager.html')) return;
      client.postMessage({ type: 'qb-fresh', open });
    });
  });
}

async function showPushNote(title, body, open) {
  await self.registration.showNotification(title, {
    body: body || '',
    icon: 'logos/quickbook_cropped.png',
    badge: 'logos/quickbook_cropped.png',
    data: { open: open || null }
  });
}

async function runPushAction(action, note) {
  const data = note && note.data ? note.data : {};
  const act = data.act;
  const open = data.open || null;
  const approve = action === 'approve';
  if (!act || !act.url || !act.token) {
    await showPushNote('QuickBook', 'Η ενέργεια δεν είναι διαθέσιμη. Άνοιξε το αίτημα από τον πίνακα.', open);
    return;
  }
  let res;
  try {
    res = await fetch(act.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: act.token, status: approve ? 'BOOKED' : 'REJECTED' })
    });
  } catch (err) {
    await showPushNote('QuickBook', 'Δεν υπάρχει σύνδεση. Δοκίμασε ξανά από την ειδοποίηση.', open);
    return;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    await showPushNote('Δεν ολοκληρώθηκε', body.error || 'Άνοιξε το αίτημα από τον πίνακα.', open);
    return;
  }
  await showPushNote(approve ? 'Εγκρίθηκε' : 'Απορρίφθηκε', body.message || '', open);
  await notifyManagers(open);
}

self.addEventListener('notificationclick', (event) => {
  const action = event.action;
  const note = event.notification;
  if (action === 'approve' || action === 'reject') {
    event.notification.close();
    event.waitUntil(runPushAction(action, note));
    return;
  }
  event.notification.close();
  const open = note.data && note.data.open;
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
