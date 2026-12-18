/**
 * Ευρετήριο manager.js
 * Οι γραμμές είναι ο χάρτης αυτού του αρχείου. Αλλάζουν αν μπει κώδικας από πάνω.
 *
 *    17  JS-SETUP
 *   313  JS-AUTH
 *  1956  JS-CALENDAR
 *  2322  JS-LISTS
 *  2753  JS-ACTIONS
 *  4010  JS-SETTINGS
 *  4663  JS-OVERLAY
 *  5040  JS-BULK
 *  5178  JS-CLIENT
 *  5339  JS-TOAST
 */
// [SECTION: JS-SETUP]
const WORKER_URL = "https://corporate-bookings.tonisdevv.workers.dev";

let appOffline = false;
let offlineToastShown = false;
let outboxFlushing = false;
let pendingOutboxCount = 0;

function isNetworkError(err) {
  if (!err) return false;
  if (err.name === 'TypeError') return true;
  const msg = String(err.message || err);
  return /failed to fetch|networkerror|load failed|offline|internet/i.test(msg);
}

function isAppOffline() {
  return appOffline || (typeof navigator !== 'undefined' && navigator.onLine === false);
}

function openOfflineDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('no_idb'));
      return;
    }
    const req = indexedDB.open('qb_offline', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots');
      if (!db.objectStoreNames.contains('outbox')) {
        const store = db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
        store.createIndex('business_code', 'business_code', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('idb_open'));
  });
}

async function idbPut(storeName, key, value) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('idb_put'));
  });
}

async function idbAdd(storeName, value) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).add(value);
    req.onsuccess = () => resolve(req.result);
    tx.onerror = () => reject(tx.error || new Error('idb_add'));
  });
}

async function idbGet(storeName, key) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error || new Error('idb_get'));
  });
}

async function idbDelete(storeName, key) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('idb_del'));
  });
}

async function idbGetAll(storeName) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || new Error('idb_all'));
  });
}

async function saveOfflineSnapshot(patch = {}) {
  if (!currentBusinessCode) return;
  try {
    const prev = (await idbGet('snapshots', currentBusinessCode)) || {};
    const next = {
      settings: patch.settings !== undefined ? patch.settings : (prev.settings || currentTenantData || null),
      appointments: patch.appointments !== undefined ? patch.appointments : (prev.appointments || allAppointments || []),
      saved_at: new Date().toISOString()
    };
    await idbPut('snapshots', currentBusinessCode, next);
  } catch (err) {
    console.log('offline snapshot save', err && err.message);
  }
}

async function loadOfflineSnapshot(code) {
  try {
    return await idbGet('snapshots', code || currentBusinessCode);
  } catch (err) {
    return null;
  }
}

async function refreshOutboxCount() {
  if (!currentBusinessCode) {
    pendingOutboxCount = 0;
    return 0;
  }
  try {
    const rows = await idbGetAll('outbox');
    pendingOutboxCount = rows.filter((row) => row && row.business_code === currentBusinessCode).length;
  } catch (err) {
    pendingOutboxCount = 0;
  }
  return pendingOutboxCount;
}

const OFFLINE_VIEW_MSG = 'Δεν είσαι σε σύνδεση — μπορείς μόνο να παρακολουθήσεις το υπάρχον πρόγραμμα.';

async function paintOfflineBanner() {
  const banner = document.getElementById('offlineBanner');
  const text = document.getElementById('offlineBannerText');
  if (!banner) return;
  await refreshOutboxCount();
  if (!appOffline) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  if (text) {
    text.textContent = pendingOutboxCount > 0
      ? `${OFFLINE_VIEW_MSG} · ${pendingOutboxCount} σε αναμονή συγχρονισμού.`
      : OFFLINE_VIEW_MSG;
  }
}

function denyIfOffline(message) {
  if (!isAppOffline()) return false;
  showToast(message || OFFLINE_VIEW_MSG, true);
  return true;
}

function setAppOffline(offline, opts = {}) {
  const next = !!offline;
  const changed = appOffline !== next;
  appOffline = next;
  paintOfflineBanner();
  if (next && opts.toast && !offlineToastShown) {
    offlineToastShown = true;
    showToast(opts.message || OFFLINE_VIEW_MSG, true);
  }
  if (!next) offlineToastShown = false;
  return changed;
}

function markOnlineConfirmed() {
  setAppOffline(false);
}

async function enqueueOutbox(entry) {
  await idbAdd('outbox', {
    business_code: currentBusinessCode,
    path: entry.path,
    method: entry.method || 'POST',
    body: entry.body || null,
    label: entry.label || 'Ενέργεια',
    created_at: new Date().toISOString()
  });
  await refreshOutboxCount();
  paintOfflineBanner();
}

async function flushOutbox() {
  if (outboxFlushing || !currentBusinessCode) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  outboxFlushing = true;
  let hadWork = false;
  let hadError = false;
  try {
    const rows = (await idbGetAll('outbox'))
      .filter((row) => row && row.business_code === currentBusinessCode)
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    for (const row of rows) {
      hadWork = true;
      try {
        const res = await adminFetch(row.path, {
          method: row.method || 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(row.body || {})
        });
        const data = await res.json().catch(() => ({}));
        await idbDelete('outbox', row.id);
        if (!res.ok) {
          hadError = true;
          showToast(data.error || `${row.label || 'Ενέργεια'} δεν ολοκληρώθηκε.`, true);
        }
      } catch (err) {
        if (isNetworkError(err)) {
          setAppOffline(true);
          break;
        }
        await idbDelete('outbox', row.id);
        hadError = true;
        if (err.message !== 'Unauthorized') {
          showToast(err.message || `${row.label || 'Ενέργεια'} δεν ολοκληρώθηκε.`, true);
        }
      }
    }
  } catch (err) {
    console.log('outbox flush', err && err.message);
  } finally {
    outboxFlushing = false;
    await refreshOutboxCount();
    paintOfflineBanner();
  }
  if (hadWork) {
    try { await fetchAppointments(); } catch (err) {}
    if (!hadError && !appOffline) showToast('Οι εκκρεμείς ενέργειες στάλθηκαν.');
  }
}

window.addEventListener('online', () => {
  flushOutbox().then(() => {
    if (currentBusinessCode) fetchAppointments();
  });
});
window.addEventListener('offline', () => {
  setAppOffline(true, { toast: true, message: OFFLINE_VIEW_MSG });
});
if (typeof navigator !== 'undefined' && navigator.onLine === false) {
  appOffline = true;
}

function parseOptionalPrice(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 10000) return null;
  return Math.round(n * 100) / 100;
}

function optionalPriceInputValue(price) {
  const n = parseOptionalPrice(price);
  return n === null ? '' : String(n);
}

const CUSTOM_SESSION_NAME = 'Custom συνεδρία';

function isCustomSession(name) {
  return String(name || '').trim() === CUSTOM_SESSION_NAME;
}

function sessionMinutes(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 15 || n > 480) return 0;
  return n;
}

function formatServiceLabel(service) {
  const duration = service.duration || 60;
  const price = parseOptionalPrice(service && service.price);
  if (price === null) return `${service.name} (${duration} min)`;
  return `${service.name} (${duration} min · ${price}€)`;
}

let currentBusinessCode = localStorage.getItem('biz_code') || sessionStorage.getItem('biz_code') || '';
// Session σε HttpOnly cookie (qb_mgr) — όχι στο JS. Καθαρίζουμε παλιά Bearer tokens από storage.
try {
  localStorage.removeItem('session_token');
  sessionStorage.removeItem('session_token');
} catch (err) {}

let currentTenantData = null;
/** Πλήρη tones ανά θέμα (όπως signup) · brand για το κύριο χρώμα φόρμας. */
const CLIENT_THEME_TONES = {
  blush: { brand: '#db2777', bg: '#fce7f3', card: '#ffffff', text: '#1f2937', muted: '#9d6b7e', border: '#f5d0e5', field: '#fdf2f8' },
  medical: { brand: '#0284c7', bg: '#e0f2fe', card: '#ffffff', text: '#0f172a', muted: '#64748b', border: '#bae6fd', field: '#f0f9ff' },
  botanical: { brand: '#2e5a44', bg: '#e4ede7', card: '#ffffff', text: '#1c2b22', muted: '#5f6f66', border: '#d3e0d8', field: '#f2f5f3' },
  terracotta: { brand: '#c2410c', bg: '#f3ebe2', card: '#ffffff', text: '#292524', muted: '#8a6d57', border: '#ead9c6', field: '#faf6f2' },
  lavender: { brand: '#7c3aed', bg: '#ede9fe', card: '#ffffff', text: '#1e1b4b', muted: '#6b6590', border: '#ddd6fe', field: '#f5f3ff' },
  noir: { brand: '#d4af37', bg: '#121212', card: '#1e1e1e', text: '#f3f4f6', muted: '#a1a1aa', border: '#3f3f46', field: '#171717' },
  midnight: { brand: '#2563eb', bg: '#0b1220', card: '#162033', text: '#f8fafc', muted: '#94a3b8', border: '#2a3a52', field: '#0f172a' },
  ember: { brand: '#f97316', bg: '#140e0c', card: '#2c1b14', text: '#fafafa', muted: '#a8a29e', border: '#3f2a22', field: '#1c1410' }
};
const CLIENT_THEME_PRESETS = Object.fromEntries(
  Object.entries(CLIENT_THEME_TONES).map(([id, tones]) => [id, tones.brand])
);
/** Τελευταίο μη-custom θέμα · βάση μόνο την πρώτη φορά που ανοίγει το «Δικό σου». */
let lastNonCustomTheme = 'blush';
/** Αποθηκευμένο custom (tones + brand) όσο αλλάζεις άλλα θέματα — να μην χάνεται. */
let savedCustomTheme = null;

function readCustomThemeTones() {
  const tones = {};
  document.querySelectorAll('#setThemeCustom [data-tone]').forEach((input) => {
    if (/^#[0-9a-fA-F]{6}$/.test(input.value)) tones[input.dataset.tone] = input.value;
  });
  return tones;
}

function snapshotCustomTheme() {
  const tones = readCustomThemeTones();
  const brand = document.getElementById('setColor')?.value || '';
  if (!Object.keys(tones).length) return;
  savedCustomTheme = {
    tones: Object.assign({}, tones),
    brand: /^#[0-9a-fA-F]{6}$/.test(brand) ? brand : (savedCustomTheme && savedCustomTheme.brand) || ''
  };
}

function applySavedCustomTheme() {
  if (!savedCustomTheme || !savedCustomTheme.tones) return false;
  document.querySelectorAll('#setThemeCustom [data-tone]').forEach((input) => {
    const value = savedCustomTheme.tones[input.dataset.tone];
    if (/^#[0-9a-fA-F]{6}$/.test(String(value || ''))) input.value = value;
  });
  const color = document.getElementById('setColor');
  if (color && /^#[0-9a-fA-F]{6}$/.test(String(savedCustomTheme.brand || ''))) {
    color.value = savedCustomTheme.brand;
  }
  paintCustomThemeSwatch(savedCustomTheme.tones);
  return true;
}

function seedThemeCustomFrom(themeId) {
  const tones = CLIENT_THEME_TONES[themeId];
  if (!tones) return;
  document.querySelectorAll('#setThemeCustom [data-tone]').forEach((input) => {
    const value = tones[input.dataset.tone];
    if (/^#[0-9a-fA-F]{6}$/.test(String(value || ''))) input.value = value;
  });
  const color = document.getElementById('setColor');
  if (color && /^#[0-9a-fA-F]{6}$/.test(tones.brand)) color.value = tones.brand;
  paintCustomThemeSwatch(tones);
  snapshotCustomTheme();
}

function paintCustomThemeSwatch(tones) {
  const swatch = document.querySelector('.theme-swatch-custom');
  if (!swatch) return;
  const colors = tones && Object.keys(tones).length ? tones : readCustomThemeTones();
  const brand = document.getElementById('setColor')?.value || colors.brand;
  if (colors.bg) swatch.style.setProperty('--swatch-live-bg', colors.bg);
  else swatch.style.removeProperty('--swatch-live-bg');
  if (colors.card) swatch.style.setProperty('--swatch-card', colors.card);
  if (/^#[0-9a-fA-F]{6}$/.test(String(brand || ''))) {
    swatch.style.setProperty('--swatch-brand', brand);
  }
}

/** Live preview tones — preset ή custom, πάντα μέσω CSS vars (όπως signup). */
function applyAppearancePreviewTones(preview, theme, brandColor) {
  let tones = null;
  if (theme === 'custom') tones = readCustomThemeTones();
  else if (CLIENT_THEME_TONES[theme]) tones = CLIENT_THEME_TONES[theme];

  ['--preview-bg', '--preview-card', '--preview-text', '--preview-muted', '--preview-border', '--preview-field'].forEach((name) => {
    preview.style.removeProperty(name);
  });
  if (!tones) return;
  preview.style.setProperty('--preview-bg', tones.bg || '#eef1f6');
  preview.style.setProperty('--preview-card', tones.card || '#ffffff');
  preview.style.setProperty('--preview-text', tones.text || '#1e293b');
  preview.style.setProperty('--preview-muted', tones.muted || '#64748b');
  preview.style.setProperty('--preview-border', tones.border || '#e2e8f0');
  preview.style.setProperty('--preview-field', tones.field || '#f1f5f9');
  if (theme === 'custom') {
    paintCustomThemeSwatch(tones);
  } else if (savedCustomTheme && savedCustomTheme.tones) {
    // Το swatch «Δικό σου» δείχνει το αποθηκευμένο custom, όχι το τρέχον preset.
    paintCustomThemeSwatch(Object.assign({}, savedCustomTheme.tones, { brand: savedCustomTheme.brand || brandColor }));
  } else {
    paintCustomThemeSwatch(Object.assign({}, tones, { brand: brandColor }));
  }
}

function brandInk(hex) {
  const raw = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return '#ffffff';
  const channel = (i) => {
    const value = parseInt(raw.slice(i, i + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return (1.05 / (luminance + 0.05)) < 3 ? '#111827' : '#ffffff';
}
let calendar = null;
let selectedEventId = null;
let pendingSlot = null;
let allAppointments = [];
let currentListKind = 'all';
let toastTimer;
let toastHideTimer;
let toastBlockClick = false;
let searchRelaxed = false;
let pendingResetToken = '';
let lastUndo = null;
let actionLock = false;
let pendingCalendarRevert = null;
let overlayStack = []; // ιστορικό Back: κάθε modal/drawer κάνει pushState
let settingsDetailHistory = false;
let silentPop = 0;     // close από κουμπί → history.back() χωρίς διπλό κλείσιμο
let afterSilentPops = null; // callback όταν τελειώσουν τα silent history.go

document.addEventListener('DOMContentLoaded', () => {
  const savedTheme = localStorage.getItem('admin_theme') || 'light';
  setAdminTheme(savedTheme);
  document.getElementById('setLogoFile')?.addEventListener('change', (event) => {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = '';
    if (file) beginShopLogoEdit(file);
  });
  document.getElementById('shopLogoThumbBtn')?.addEventListener('click', () => {
    if (denyIfPaused()) return;
    openExistingShopLogoEditor();
  });
  document.getElementById('shopLogoEditBtn')?.addEventListener('click', () => {
    if (denyIfPaused()) return;
    openExistingShopLogoEditor();
  });
  document.getElementById('mgrLogoZoom')?.addEventListener('input', (event) => {
    mgrLogoEdit.zoom = Math.max(1, Math.min(3, Number(event.target.value) || 1));
    paintMgrLogoEditor();
  });
  document.getElementById('mgrLogoApply')?.addEventListener('click', applyMgrLogoEdit);
  bindMgrLogoDrag();
  document.getElementById('setLogoLink')?.addEventListener('input', () => {
    syncLogoLinkField();
    updateAppearancePreview();
  });
  document.querySelectorAll('.appearance-input, input[name="clientTheme"], #setName').forEach(control => {
    control.addEventListener('input', updateAppearancePreview);
    control.addEventListener('change', updateAppearancePreview);
  });
  bindMyQrColorLive();
  if (typeof window.qbEnhanceColors === 'function') window.qbEnhanceColors(document);

  document.querySelectorAll('.modal').forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal.id);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (welcomeTourOn) {
      e.preventDefault();
      finishWelcomeTour(false);
      return;
    }
    if (dismissTopOverlay()) e.preventDefault();
  });
  document.getElementById('bookDate')?.addEventListener('change', () => renderBookTimePicker());
  document.getElementById('bookOutsideToggle')?.addEventListener('click', () => {
    const nextOutside = !bookClock.outside;
    // Κλείδωμα πάλι εντός ωραρίου: καθάρισε ώρα αν ήταν εκτός, αλλιώς ξανανοίγει αυτόματα.
    if (!nextOutside) {
      const mins = selectedClockMinutes('bookHour', 'bookMinute');
      const date = document.getElementById('bookDate')?.value || '';
      const working = /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? slotsFromShifts(shiftsForDate(date), 15)
        : defaultShopQuarterSlots();
      if (mins != null && !working.includes(mins)) {
        applyClockMinutes('bookHour', 'bookMinute', NaN);
      }
    }
    renderBookTimePicker({ outside: nextOutside });
  });
  document.getElementById('gNewDate')?.addEventListener('change', () => {
    renderGroupSessionTimePicker();
    syncGroupSessionCreateUi();
  });
  document.getElementById('gNewOutsideToggle')?.addEventListener('click', () => {
    renderGroupSessionTimePicker({ outside: !groupSessionClock.outside });
  });
  document.getElementById('custName')?.addEventListener('input', () => {
    syncBookSaveState();
    renderContactSuggest();
  });
  document.getElementById('custName')?.addEventListener('keydown', contactSuggestKey);
  document.getElementById('bookingService')?.addEventListener('change', syncBookSaveState);
  document.getElementById('bucketName')?.addEventListener('input', () => {
    syncBucketSaveState();
    renderBucketContactSuggest();
  });
  document.getElementById('bucketName')?.addEventListener('keydown', bucketContactSuggestKey);
  document.getElementById('customerSearch')?.addEventListener('input', renderCustomerList);
  document.getElementById('customerBack')?.addEventListener('click', showCustomerBrowse);
  document.getElementById('customerBook')?.addEventListener('click', () => {
    const contact = shopCustomers.find((row) => row.contact_key === openContactKey);
    if (contact) openBookingFromCustomer(contact);
  });
  const openContactVisit = (event) => {
    const row = event.target.closest('[data-visit-id]');
    if (!row) return;
    const found = allAppointments.find((item) => item.id === row.getAttribute('data-visit-id'));
    if (found) openAppointmentDetails(found);
  };
  document.getElementById('customerHistory')?.addEventListener('click', openContactVisit);
  document.getElementById('customerUpcoming')?.addEventListener('click', openContactVisit);
  document.getElementById('rescheduleDate')?.addEventListener('change', () => {
    if (document.getElementById('rescheduleGroup')?.style.display !== 'none') renderRescheduleTimePicker();
  });
  document.getElementById('rescheduleOutsideToggle')?.addEventListener('click', () => {
    renderRescheduleTimePicker({ outside: !rescheduleClock.outside });
  });
  const refreshBlockDates = () => {
    if (!document.getElementById('blockStartFields')?.hidden) renderBlockClocks();
    const allDayBtn = document.getElementById('blockAllDayBtn');
    if (allDayBtn && allDayBtn.classList.contains('is-on') && !document.getElementById('blockAllDayRow')?.hidden) {
      applyBlockAllDay();
    }
    syncBlockRangePreview();
  };
  document.getElementById('blockDate')?.addEventListener('change', refreshBlockDates);
  document.getElementById('blockDateEnd')?.addEventListener('change', () => {
    syncBlockRangePreview();
  });
  document.getElementById('blockWorkdaysOnly')?.addEventListener('change', () => {
    syncBlockRangePreview();
  });
  document.getElementById('blockDaysPreview')?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-block-day]');
    if (!chip) return;
    const iso = chip.getAttribute('data-block-day');
    if (!iso) return;
    if (blockExcludedDates.has(iso)) blockExcludedDates.delete(iso);
    else blockExcludedDates.add(iso);
    syncBlockRangePreview();
  });
  document.getElementById('blockAllDayBtn')?.addEventListener('click', () => {
    applyBlockAllDay();
  });
  document.getElementById('blockStartPicker')?.addEventListener('click', () => {
    document.getElementById('blockAllDayBtn')?.classList.remove('is-on');
  });
  document.getElementById('blockEndPicker')?.addEventListener('click', () => {
    document.getElementById('blockAllDayBtn')?.classList.remove('is-on');
  });
  document.getElementById('reminderDate')?.addEventListener('change', () => {
    if (document.getElementById('reminderModal')?.style.display === 'flex') {
      renderReminderTimePicker();
      syncReminderRepeatNote();
    }
  });
  bindToastSwipe();
  const settingsForm = document.getElementById('settingsForm');
  if (settingsForm) {
    settingsForm.addEventListener('input', syncSettingsSaveState);
    settingsForm.addEventListener('change', syncSettingsSaveState);
    settingsForm.addEventListener('click', () => setTimeout(syncSettingsSaveState, 0));
  }

  pendingNav = navFromHash(location.hash);
  document.getElementById('newToast')?.addEventListener('click', () => openFreshRequests());
  const authParams = new URLSearchParams(location.search);
  const authPolluted = ['reset', 'verify', 'code', 'billing', 'connect'].some((name) => authParams.getAll(name).length > 1);
  if (authPolluted) {
    history.replaceState({}, '', location.pathname);
  } else if (currentBusinessCode && !authParams.get('reset') && !authParams.get('verify')) {
    loadDashboard(currentBusinessCode);
  } else {
    const rememberEl = document.getElementById('rememberMe');
    if (rememberEl) rememberEl.checked = localStorage.getItem('remember_me') !== '0';
    const params = authParams;
    const resetToken = params.get('reset');
    const verifyToken = params.get('verify');
    if (resetToken) {
      pendingResetToken = resetToken;
      history.replaceState({}, '', location.pathname);
      showResetForm();
    } else if (verifyToken) {
      history.replaceState({}, '', location.pathname);
      verifyEmailFromLink(verifyToken);
    } else {
      const preset = params.get('code');
      if (preset) {
        document.getElementById('loginCode').value = preset;
        document.getElementById('loginPass').focus();
      }
    }
  }
});

function onWorkerMessage(event) {
  const data = event.data;
  if (!data || !data.type) return;
  if (data.type === 'qb-open') {
    const nav = navFromOpen(data.open);
    if (!nav) return;
    acknowledgeFreshFromNav(nav);
    pendingNav = nav;
    applyPendingNav();
    return;
  }
  if (data.type === 'qb-fresh' && currentBusinessCode) {
    refreshDashboard(true);
    loadFeedback({ announce: true });
  }
}

window.addEventListener('message', (event) => {
  if (event.origin && event.origin !== location.origin) return;
  onWorkerMessage(event);
});
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', onWorkerMessage);

window.addEventListener('popstate', () => {
  if (silentPop > 0) {
    silentPop -= 1;
    if (silentPop === 0 && typeof afterSilentPops === 'function') {
      const next = afterSilentPops;
      afterSilentPops = null;
      next();
    }
    return;
  }
  const settings = document.getElementById('settingsModal');
  const shell = document.querySelector('.settings-shell');
  if (settingsDetailHistory && settings && settings.style.display === 'flex' && shell && shell.classList.contains('is-detail')) {
    settingsDetailHistory = false;
    backSettingsList(true);
    return;
  }
  const top = overlayStack.pop();
  if (top) hideOverlay(top.kind, top.id);
});

// Session μέσω HttpOnly cookie (credentials)· 401 = λήξη → logout.
async function adminFetch(pathAndQuery, options = {}) {
  const headers = Object.assign({}, options.headers || {});
  let res;
  try {
    res = await fetch(`${WORKER_URL}${pathAndQuery}`, {
      ...options,
      headers,
      credentials: 'include'
    });
  } catch (err) {
    setAppOffline(true, { toast: true, message: OFFLINE_VIEW_MSG });
    const netErr = new Error(err && err.message ? err.message : 'Failed to fetch');
    netErr.name = 'TypeError';
    netErr.offline = true;
    throw netErr;
  }
  markOnlineConfirmed();

  if (res.status === 401) {
    handleLogout('Η συνεδρία έληξε ή δεν είναι έγκυρη. Παρακαλώ συνδεθείτε ξανά.');
    throw new Error('Unauthorized');
  }
  if (res.status === 403) {
    let data = {};
    try { data = await res.clone().json(); } catch (err) {}
    const text = String((data && data.error) || '');
    if ((data && data.code === 'account_paused') || /παύση/.test(text) || accountPaused()) {
      showToast(text || 'Ο λογαριασμός είναι σε παύση. Βλέπεις τα υπάρχοντα. Νέες ενέργειες είναι κλειστές.', true);
      throw new Error('Unauthorized');
    }
    handleLogout(text || 'Δεν επιτρέπεται αυτή η ενέργεια.');
    throw new Error(text || 'Forbidden');
  }
  return res;
}

function toggleSecret(id, btn) {
  const el = document.getElementById(id);
  if (!el) return;
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  if (btn) btn.textContent = show ? 'Απόκρυψη' : 'Εμφάνιση';
}

function toggleTheme() {
  const current = document.body.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  setAdminTheme(next);
  localStorage.setItem('admin_theme', next);
}

function setAdminTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  document.body.setAttribute('data-theme', next);
  const themeColor = document.getElementById('themeColor');
  if (themeColor) themeColor.setAttribute('content', next === 'dark' ? '#0f172a' : '#f8fafc');
  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    btn.innerHTML = next === 'dark' ? '<i data-lucide="sun" size="16"></i>' : '<i data-lucide="moon" size="16"></i>';
    lucide.createIcons();
  }
}

function managerLoginUrl(code) {
  const slug = code || currentBusinessCode || '';
  const page = new URL('manager.html', location.href);
  if (slug) page.searchParams.set('code', slug);
  return page.toString();
}

function paintCalendarSettings() {
  const calendarUrl = document.getElementById('calendarUrl');
  const calendarLink = document.getElementById('calendarGoogleLink');
  const calendarMissing = document.getElementById('calendarMissing');
  const copyBtn = document.getElementById('calendarCopy');
  const disconnectBtn = document.getElementById('calendarDisconnect');
  const onHint = document.getElementById('calendarConnectedHint');
  const offHint = document.getElementById('calendarOffHint');
  const ics = (currentTenantData && currentTenantData.calendar_url) || '';
  const linked = !!ics;
  if (calendarUrl) {
    calendarUrl.value = ics;
    calendarUrl.style.display = linked ? '' : 'none';
  }
  if (calendarLink) {
    calendarLink.href = googleCalendarSubscribeUrl(ics) || (currentTenantData && currentTenantData.google_calendar_url) || '#';
    calendarLink.hidden = !linked;
  }
  if (calendarMissing) calendarMissing.style.display = 'none';
  if (copyBtn) copyBtn.hidden = !linked;
  if (disconnectBtn) disconnectBtn.hidden = !linked;
  if (onHint) onHint.hidden = !linked;
  if (offHint) offHint.hidden = linked;
}

function googleCalendarSubscribeUrl(icsUrl) {
  const httpsUrl = String(icsUrl || '').trim().replace(/^webcal:/i, 'https:');
  if (!httpsUrl) return '';
  return `https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(httpsUrl.replace(/^https:/i, 'webcal:'))}`;
}

async function connectGoogleCalendar() {
  let url = (document.getElementById('calendarUrl')?.value || '').trim();
  if (!url) {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/calendar-connect`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Η σύνδεση δεν ολοκληρώθηκε.');
      currentTenantData.calendar_url = data.calendar_url || '';
      currentTenantData.google_calendar_url = data.google_calendar_url || '';
      paintCalendarSettings();
      url = currentTenantData.calendar_url;
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message || 'Η σύνδεση δεν ολοκληρώθηκε.', true);
      return;
    }
  }
  const open = googleCalendarSubscribeUrl(url);
  if (!url || !open) {
    showToast('Ο σύνδεσμος ημερολογίου δεν είναι έτοιμος.', true);
    return;
  }
  const link = document.getElementById('calendarGoogleLink');
  if (link) link.href = open;
  try {
    await navigator.clipboard.writeText(url.replace(/^webcal:/i, 'https:'));
  } catch (err) {}
  window.open(open, '_blank', 'noopener');
  showToast('Ο σύνδεσμος αντιγράφηκε. Στο Google πάτα προσθήκη. Τα εγκεκριμένα μπαίνουν σε ξεχωριστό ημερολόγιο, συχνά μετά από αρκετές ώρες.');
}

async function disconnectGoogleCalendar() {
  if (!confirm('Να σταματήσει ο συγχρονισμός με το Google; Το Google δεν θα παίρνει νέα ραντεβού. Το ημερολόγιο που έχεις ήδη προσθέσει μένει εκεί, μέχρι να το αφαιρέσεις από τις ρυθμίσεις του Google Calendar.')) return;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/calendar-disconnect`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Η αποσύνδεση δεν ολοκληρώθηκε.');
    currentTenantData.calendar_url = '';
    currentTenantData.google_calendar_url = '';
    paintCalendarSettings();
    showToast('Ο συγχρονισμός σταμάτησε. Βγάλε και το ημερολόγιο από το Google, αν το είχες προσθέσει.');
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Η αποσύνδεση δεν ολοκληρώθηκε.', true);
  }
}

async function copyCalendarLink() {
  const url = document.getElementById('calendarUrl').value.trim();
  if (!url) {
    showToast('Ο σύνδεσμος ημερολογίου δεν είναι έτοιμος.', true);
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('Ο σύνδεσμος ημερολογίου αντιγράφηκε.');
  } catch (err) {
    prompt('Αντιγραφή:', url);
  }
}

async function copyManagerLink() {
  const url = managerLoginUrl();
  try {
    await navigator.clipboard.writeText(url);
    showToast('Ο σύνδεσμος αντιγράφηκε.');
  } catch (err) {
    prompt('Αντιγραφή:', url);
  }
}

async function shareManagerLink() {
  const url = managerLoginUrl();
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Διαχείριση ραντεβού', url });
      return;
    } catch (err) {}
  }
  copyManagerLink();
}

function passwordPolicyError(password) {
  const value = String(password || '');
  if (value.length > 200) return 'Ο κωδικός είναι πολύ μεγάλος.';
  if (value.length < 10) return 'Ο κωδικός θέλει τουλάχιστον 10 χαρακτήρες.';
  if (!/\p{L}/u.test(value) || !/[0-9]/.test(value) || !/[^\p{L}\p{N}\s]/u.test(value)) {
    return 'Ο κωδικός θέλει τουλάχιστον ένα γράμμα, έναν αριθμό και ένα σύμβολο.';
  }
  return '';
}

async function changeOwnPassword() {
  if (denyIfPaused()) return;
  const current_password = document.getElementById('currentPassword').value;
  const new_password = document.getElementById('newPassword').value;
  const confirm = document.getElementById('newPassword2').value;
  if (!current_password || !new_password) {
    showToast('Συμπληρώστε τον τρέχοντα και τον νέο κωδικό.', true);
    return;
  }
  const passwordError = passwordPolicyError(new_password);
  if (passwordError) {
    showToast(passwordError, true);
    return;
  }
  if (new_password !== confirm) {
    showToast('Οι νέοι κωδικοί δεν ταιριάζουν.', true);
    return;
  }
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password, new_password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Σφάλμα αλλαγής κωδικού');
    document.getElementById('currentPassword').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('newPassword2').value = '';
    handleLogout(data.message || 'Ο κωδικός άλλαξε. Συνδέσου ξανά σε όλες τις συσκευές.');
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Σφάλμα αλλαγής κωδικού.', true);
  }
}

async function deleteOwnAccount() {
  if (denyIfPaused()) return;
  const password = document.getElementById('deleteAccountPass').value;
  if (!password) {
    showToast('Βάλε τον κωδικό σου για επιβεβαίωση.', true);
    return;
  }
  if (!confirm('Να διαγραφεί ο λογαριασμός; Η σελίδα κρατήσεων κλείνει και βγαίνεις από τον πίνακα.')) return;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/delete-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ο λογαριασμός δεν διαγράφηκε.');
    handleLogout('Ο λογαριασμός διαγράφηκε.');
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Ο λογαριασμός δεν διαγράφηκε.', true);
  }
}

function openPublicPage() {
  if (!currentBusinessCode) return;
  window.open(publicBookingUrl(), '_blank', 'noopener');
}

// [SECTION: JS-AUTH]
function writeAuth(code, remember) {
  localStorage.removeItem('biz_code');
  localStorage.removeItem('session_token');
  sessionStorage.removeItem('biz_code');
  sessionStorage.removeItem('session_token');
  const store = remember ? localStorage : sessionStorage;
  store.setItem('biz_code', code);
  localStorage.setItem('remember_me', remember ? '1' : '0');
}

function clearAuth() {
  localStorage.removeItem('biz_code');
  localStorage.removeItem('session_token');
  sessionStorage.removeItem('biz_code');
  sessionStorage.removeItem('session_token');
}

async function clearManagerSessionCookie() {
  try {
    await fetch(`${WORKER_URL}/api/admin/logout`, {
      method: 'POST',
      credentials: 'include'
    });
  } catch (err) {}
}

async function handleLogin(event) {
  if (event) event.preventDefault();
  if (actionLock) return;
  actionLock = true;
  const code = document.getElementById('loginCode').value.trim().toLowerCase();
  const pass = document.getElementById('loginPass').value;
  const remember = Boolean(document.getElementById('rememberMe')?.checked);
  const errorEl = document.getElementById('loginError');
  const resendBtn = document.getElementById('resendVerify');
  errorEl.style.display = 'none';
  if (resendBtn) resendBtn.hidden = true;

  if (!code || !pass) {
    errorEl.textContent = 'Συμπλήρωσε business code και κωδικό. Όχι το Super Admin Key — αυτό είναι μόνο στο onboarding.';
    errorEl.style.display = 'block';
    actionLock = false;
    return;
  }

  try {
    const res = await fetch(`${WORKER_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ business_code: code, password: pass, remember })
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      const failure = new Error(data.error || (res.status === 429 ? 'Πολλές προσπάθειες. Περίμενε λίγο.' : 'Αποτυχία σύνδεσης'));
      failure.warning = Boolean(data.warning);
      failure.unverified = data.code === 'email_unverified';
      throw failure;
    }

    writeAuth(code, remember);
    currentBusinessCode = code;
    loadDashboard(code);
  } catch (err) {
    errorEl.style.color = err.warning ? '#b45309' : '#dc2626';
    errorEl.textContent = err.message;
    errorEl.style.display = 'block';
    if (resendBtn && err.unverified) resendBtn.hidden = false;
  } finally {
    actionLock = false;
  }
}

function showLoginForm() {
  document.getElementById('loginForm').style.display = '';
  document.getElementById('loginLinks').style.display = '';
  document.getElementById('forgotForm').style.display = 'none';
  document.getElementById('resetForm').style.display = 'none';
}

function showForgotForm() {
  document.getElementById('forgotCode').value = document.getElementById('loginCode').value.trim();
  document.getElementById('loginForm').style.display = 'none';
  document.getElementById('loginLinks').style.display = 'none';
  document.getElementById('forgotForm').style.display = '';
  document.getElementById('resetForm').style.display = 'none';
  document.getElementById('forgotCode').focus();
}

function showResetForm() {
  document.getElementById('loginForm').style.display = 'none';
  document.getElementById('loginLinks').style.display = 'none';
  document.getElementById('forgotForm').style.display = 'none';
  document.getElementById('resetForm').style.display = '';
  document.getElementById('resetPass').focus();
}

async function verifyEmailFromLink(token) {
  showLoginForm();
  const errorEl = document.getElementById('loginError');
  try {
    const res = await fetch(`${WORKER_URL}/api/admin/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ο σύνδεσμος δεν άνοιξε τον πίνακα.');
    if (data.business_code) document.getElementById('loginCode').value = data.business_code;
    document.getElementById('loginPass').focus();
    errorEl.textContent = 'Το email επαληθεύτηκε. Μπες με τον κωδικό που έβαλες στη δημιουργία.';
    errorEl.style.color = '#166534';
    errorEl.style.display = 'block';
  } catch (err) {
    errorEl.textContent = err.message || 'Ο σύνδεσμος δεν άνοιξε τον πίνακα.';
    errorEl.style.color = '#dc2626';
    errorEl.style.display = 'block';
    const resendBtn = document.getElementById('resendVerify');
    if (resendBtn) resendBtn.hidden = false;
  }
}

async function resendVerification() {
  const code = document.getElementById('loginCode').value.trim().toLowerCase();
  const errorEl = document.getElementById('loginError');
  if (!code) {
    errorEl.textContent = 'Γράψε το business code για να σταλεί νέος σύνδεσμος.';
    errorEl.style.color = '#dc2626';
    errorEl.style.display = 'block';
    return;
  }
  try {
    const res = await fetch(`${WORKER_URL}/api/admin/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_code: code })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ο σύνδεσμος δεν στάλθηκε.');
    errorEl.textContent = data.message || 'Αν ο λογαριασμός περιμένει επαλήθευση, θα λάβεις νέο σύνδεσμο.';
    errorEl.style.color = '#166534';
    errorEl.style.display = 'block';
  } catch (err) {
    errorEl.textContent = err.message || 'Ο σύνδεσμος δεν στάλθηκε.';
    errorEl.style.color = '#dc2626';
    errorEl.style.display = 'block';
  }
}

function showAuthNote(id, text, isError) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.style.display = 'block';
  el.style.color = isError ? '#dc2626' : '#166534';
}

function formatSupportWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('el-GR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  });
}

let lastRevealedMessageKey = '';

function revealAdminMessage(el, key) {
  if (!el || el.hidden) return;
  const mark = String(key || '');
  if (mark && mark === lastRevealedMessageKey) return;
  lastRevealedMessageKey = mark || lastRevealedMessageKey;
  requestAnimationFrame(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {}
    el.classList.add('is-attention');
    window.setTimeout(() => el.classList.remove('is-attention'), 2400);
  });
}

function updateSupportUnreadBadge(count) {
  const n = Number(count) || 0;
  if (currentTenantData) currentTenantData.support_unread = n;
  const dot = document.getElementById('supportUnreadDot');
  if (dot) dot.hidden = n <= 0;
  const btn = document.getElementById('supportSideBtn');
  if (btn) {
    btn.classList.toggle('has-unread', n > 0);
    btn.title = n > 0
      ? `Υποστήριξη · ${n} νέ${n === 1 ? 'α απάντηση' : 'ες απαντήσεις'}`
      : 'Chat με τον δημιουργό του QuickBook';
  }
  const supportDot = document.getElementById('mobileSupportDot');
  const supportBtn = document.getElementById('mobileSupportBtn');
  if (supportDot) supportDot.hidden = n <= 0;
  if (supportBtn) supportBtn.classList.toggle('has-unread', n > 0);
  syncMobileMoreMarks();
  const banner = document.getElementById('supportUnreadBanner');
  const bannerText = document.getElementById('supportUnreadBannerText');
  const noticeVisible = !!(currentTenantData && currentTenantData.admin_notice && currentTenantData.admin_notice.body);
  if (banner) {
    // Αν υπάρχει ήδη το κουτί πλατφόρμας, μη διπλοδείχνουμε· αρκεί το sticky notice.
    if (n > 0 && !noticeVisible) {
      if (bannerText) {
        bannerText.textContent = n === 1
          ? 'Νέο μήνυμα στην Υποστήριξη — πάτα για άνοιγμα'
          : `${n} νέα μηνύματα στην Υποστήριξη — πάτα για άνοιγμα`;
      }
      banner.hidden = false;
      revealAdminMessage(banner, `support:${n}:${currentTenantData && currentTenantData.support_unread}`);
    } else {
      banner.hidden = true;
    }
  }
}

function supportReceiptLabel(m, mine) {
  const bits = [];
  if (m.email_sent) bits.push('email');
  if (mine) bits.push(m.read_at ? 'διαβάστηκε' : 'μη διαβασμένο');
  return bits.length ? ` · ${bits.join(' · ')}` : '';
}

function supportMessagesSig(messages) {
  return (Array.isArray(messages) ? messages : [])
    .map((m) => `${m.id || ''}|${m.read_at || ''}|${m.email_sent ? 1 : 0}|${String(m.body || '').length}`)
    .join(';');
}

function supportBubbleHtml(m) {
  const mine = String(m.direction || 'tenant') !== 'sa';
  const who = mine ? 'Εσύ' : 'QuickBook';
  return `<div class="support-bubble ${mine ? 'me' : 'them'}">${escapeHtml(m.body || '')}<span class="support-bubble-meta">${escapeHtml(who)} · ${escapeHtml(formatSupportWhen(m.created_at))}${escapeHtml(supportReceiptLabel(m, mine))}</span></div>`;
}

let supportThreadSig = '';
let supportPollTimer = 0;

function stopSupportPoll() {
  if (supportPollTimer) {
    clearInterval(supportPollTimer);
    supportPollTimer = 0;
  }
}

function startSupportPoll() {
  stopSupportPoll();
  supportPollTimer = setInterval(() => {
    if (document.visibilityState === 'hidden' || !currentBusinessCode) return;
    const modal = document.getElementById('supportModal');
    if (!modal || modal.style.display !== 'flex') {
      stopSupportPoll();
      return;
    }
    if (supportSendBusy) return;
    loadSupportThread({ soft: true });
  }, 3000);
}

function renderSupportThread(messages, options = {}) {
  const box = document.getElementById('supportThread');
  if (!box) return;
  const soft = options.soft === true;
  const rows = Array.isArray(messages) ? messages : [];
  const sig = supportMessagesSig(rows);
  if (soft && sig === supportThreadSig) return;
  supportThreadSig = sig;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  if (!rows.length) {
    box.innerHTML = '<p class="muted" style="margin:0;">Δεν υπάρχει ακόμα συνομιλία. Γράψε το πρώτο μήνυμα από κάτω.</p>';
    return;
  }
  box.innerHTML = rows.map(supportBubbleHtml).join('');
  if (!soft || nearBottom) box.scrollTop = box.scrollHeight;
}

function appendSupportBubble(m) {
  const box = document.getElementById('supportThread');
  if (!box) return;
  const empty = box.querySelector('p.muted');
  if (empty && /συνομιλία|Φόρτωση/i.test(empty.textContent || '')) empty.remove();
  box.insertAdjacentHTML('beforeend', supportBubbleHtml(m));
  box.scrollTop = box.scrollHeight;
  supportThreadSig = '';
}

function syncSupportComposeHint(textareaId) {
  const el = document.getElementById(textareaId);
  if (!el) return;
  const phone = managerIsPhone();
  el.placeholder = phone
    ? 'Γράψε μήνυμα…'
    : 'Γράψε μήνυμα… (Enter = αποστολή, Shift+Enter = νέα γραμμή)';
}

function bindSupportEnterToSend(textareaId, onSend) {
  const el = document.getElementById(textareaId);
  if (!el || el.dataset.enterBound === '1') return;
  el.dataset.enterBound = '1';
  // Κινητό: Enter = νέα γραμμή (όπως Instagram)· μόνο το κουμπί στέλνει.
  // Desktop: Enter = αποστολή, Shift+Enter = νέα γραμμή.
  el.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (managerIsPhone()) return;
    event.preventDefault();
    onSend(event);
  });
}

async function loadSupportThread(options = {}) {
  const box = document.getElementById('supportThread');
  if (!box || !currentBusinessCode) return;
  const soft = options.soft === true;
  if (!soft) box.innerHTML = '<p class="muted" style="margin:0;">Φόρτωση συνομιλίας…</p>';
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/support`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (!soft) {
        box.innerHTML = `<p class="muted" style="margin:0;">${escapeHtml(data.error || 'Η συνομιλία δεν φορτώθηκε.')}</p>`;
      }
      return;
    }
    renderSupportThread(data.messages || [], { soft });
    updateSupportUnreadBadge(0);
  } catch (err) {
    if (err && err.message === 'Unauthorized') return;
    if (!soft) box.innerHTML = '<p class="muted" style="margin:0;">Η συνομιλία δεν φορτώθηκε.</p>';
  }
}

function openSupportModal() {
  const note = document.getElementById('supportNote');
  if (note) {
    note.hidden = true;
    note.textContent = '';
  }
  supportThreadSig = '';
  openModal('supportModal');
  loadSupportThread();
  startSupportPoll();
  syncSupportComposeHint('supportMessage');
  bindSupportEnterToSend('supportMessage', (event) => {
    sendSupportMessage(event);
  });
  setTimeout(() => document.getElementById('supportMessage')?.focus({ preventScroll: true }), 50);
  lucide.createIcons();
}

function toggleSupportForm() {
  openSupportModal();
}

let supportSendBusy = false;

async function sendSupportMessage(event) {
  if (event) event.preventDefault();
  if (denyIfPaused()) return;
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  if (supportSendBusy) return;
  const note = document.getElementById('supportNote');
  const input = document.getElementById('supportMessage');
  const message = (input?.value || '').trim();
  const notifyEmail = !!document.getElementById('supportNotifyEmail')?.checked;
  if (note) {
    note.hidden = true;
    note.textContent = '';
  }
  if (!message) {
    if (note) {
      note.hidden = false;
      note.style.color = '#dc2626';
      note.textContent = 'Γράψε μήνυμα.';
    }
    return;
  }
  supportSendBusy = true;
  // Άμεσα στο chat — χωρίς toast / φόρτωση / μετακίνηση οθόνης
  if (input) {
    input.value = '';
    input.focus({ preventScroll: true });
  }
  appendSupportBubble({
    body: message,
    direction: 'tenant',
    created_at: new Date().toISOString(),
    email_sent: notifyEmail,
    read_at: null
  });
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/support`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, notify_email: notifyEmail })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (note) {
        note.hidden = false;
        note.style.color = '#dc2626';
        note.textContent = data.error || 'Το μήνυμα δεν στάλθηκε.';
      }
      await loadSupportThread({ soft: true });
      return;
    }
    if (input) input.focus({ preventScroll: true });
  } catch (err) {
    if (err && err.message === 'Unauthorized') return;
    if (note) {
      note.hidden = false;
      note.style.color = '#dc2626';
      note.textContent = 'Το μήνυμα δεν στάλθηκε.';
    }
    await loadSupportThread({ soft: true });
  } finally {
    supportSendBusy = false;
  }
}

async function handleForgotPassword(event) {
  event.preventDefault();
  const code = document.getElementById('forgotCode').value.trim().toLowerCase();
  if (!code) {
    showAuthNote('forgotMessage', 'Γράψε το business code.', true);
    return;
  }
  try {
    const res = await fetch(`${WORKER_URL}/api/admin/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_code: code })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Δεν στάλθηκε ο σύνδεσμος.');
    showAuthNote('forgotMessage', data.message || 'Αν ο λογαριασμός έχει email, θα λάβεις σύνδεσμο.', false);
  } catch (err) {
    showAuthNote('forgotMessage', err.message || 'Δεν στάλθηκε ο σύνδεσμος.', true);
  }
}

async function handleResetPassword(event) {
  event.preventDefault();
  const password = document.getElementById('resetPass').value;
  const confirm = document.getElementById('resetPass2').value;
  const passwordError = passwordPolicyError(password);
  if (passwordError) {
    showAuthNote('resetMessage', passwordError, true);
    return;
  }
  if (password !== confirm) {
    showAuthNote('resetMessage', 'Οι κωδικοί δεν ταιριάζουν.', true);
    return;
  }
  try {
    const res = await fetch(`${WORKER_URL}/api/admin/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ token: pendingResetToken, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ο κωδικός δεν άλλαξε.');
    pendingResetToken = '';
    clearAuth();
    currentBusinessCode = '';
    if (data.business_code) document.getElementById('loginCode').value = data.business_code;
    document.getElementById('loginPass').value = '';
    showLoginForm();
    const errorEl = document.getElementById('loginError');
    errorEl.textContent = 'Ο κωδικός άλλαξε. Συνδέσου με τον νέο σε όλες τις συσκευές.';
    errorEl.style.color = '#166534';
    errorEl.style.display = 'block';
  } catch (err) {
    showAuthNote('resetMessage', err.message || 'Ο κωδικός δεν άλλαξε.', true);
  }
}

async function handleLogout(message) {
  clearAuth();
  currentBusinessCode = '';
  if (message) {
    // Δείχνουμε το μήνυμα στην οθόνη login μετά το reload.
    sessionStorage.setItem('logout_message', message);
  }
  await clearManagerSessionCookie();
  location.reload();
}

function applyTenantSettingsUi(tenant, opts = {}) {
  if (!tenant) return;
  currentTenantData = tenant;
  document.getElementById('storeTitle').innerText = tenant.name || '';
  applyStoreLogo(tenant);
  populateServicesDropdown();
  renderPlatformBanners();
  renderBillingBox();
  renderConnectStatus();
  updateSupportUnreadBadge(tenant.support_unread);
  applyFeatureUi();
  if (!opts.offline) {
    const businessEmail = String(tenant.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(businessEmail) && !sessionStorage.getItem('email_nudge_' + (tenant.business_code || currentBusinessCode))) {
      sessionStorage.setItem('email_nudge_' + (tenant.business_code || currentBusinessCode), '1');
      showToast('Βάλε email επιχείρησης στις ρυθμίσεις. Χωρίς αυτό δεν γίνεται ανάκτηση κωδικού.', true);
    }
  }
}

async function loadDashboard(code) {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('dashboardScreen').style.display = 'block';
  document.getElementById('storeCodeSpan').innerText = `Code: ${code}`;

  try {
    const res = await adminFetch(`/api/${code}/admin/settings`);
    const tenant = await res.json();
    applyTenantSettingsUi(tenant);
    await saveOfflineSnapshot({ settings: tenant });
    const returnParams = new URLSearchParams(location.search);
    const billingFlag = returnParams.getAll('billing').length > 1 ? '' : returnParams.get('billing');
    const connectFlag = returnParams.getAll('connect').length > 1 ? '' : returnParams.get('connect');
    if (billingFlag || connectFlag) history.replaceState({}, '', location.pathname);
    if (billingFlag === 'ok' || billingFlag === 'cancel') {
      showToast(
        billingFlag === 'ok'
          ? 'Επέστρεψες από την πληρωμή. Η κατάσταση της συνδρομής φαίνεται στις ρυθμίσεις.'
          : 'Η σελίδα πληρωμής έκλεισε χωρίς ολοκλήρωση.',
        billingFlag !== 'ok'
      );
    }
    if (connectFlag === 'refresh') startStripeConnect();
    if (connectFlag === 'return') refreshStripeConnect();
  } catch (e) {
    console.error(e);
    if (isNetworkError(e) || isAppOffline()) {
      const snap = await loadOfflineSnapshot(code);
      if (snap && snap.settings) {
        applyTenantSettingsUi(snap.settings, { offline: true });
        setAppOffline(true, { toast: true, message: OFFLINE_VIEW_MSG });
      } else {
        setAppOffline(true, {
          toast: true,
          message: 'Χωρίς σύνδεση. Άνοιξε μία φορά online για να αποθηκευτεί το πρόγραμμα στη συσκευή.'
        });
      }
    }
  }

  if (!calendar) initCalendar();
  fetchAppointments().then(() => markDashFresh());
  loadFeedback({ announce: true });
  startDashAutoRefresh();
  warmManagerWorker().then(() => ensureAdminPush());
  renderAdminQr();
  lucide.createIcons();
  scheduleWelcomeTour();
  flushOutbox();
}

let welcomeTourOn = false;
let welcomeTourIndex = 0;
let welcomeScrollY = 0;

function welcomeSeenKey() {
  return 'qb_welcome_seen_' + currentBusinessCode;
}

function welcomeIsDue() {
  if (!currentBusinessCode) return false;
  try {
    if (localStorage.getItem(welcomeSeenKey()) === '1') return false;
    if (localStorage.getItem('qb_welcome_due') === currentBusinessCode) return true;
  } catch (err) {}
  return Number(currentTenantData && currentTenantData.welcome_pending) === 1;
}

function welcomeSteps() {
  const phone = window.matchMedia('(max-width: 760px)').matches;
  const steps = [
    {
      kicker: 'Καλώς ήρθες',
      title: 'Καλώς ήρθες στο QuickBook',
      text: 'Άνοιξε τα μάτια σου! Ήρθε η ώρα να μάθουμε τα βασικά. Είναι πολύ απλά και εύχρηστα. Όλα κάτω από τα δάχτυλά σου.',
      next: 'Δείξε μου',
      skip: 'Όχι τώρα'
    },
    {
      target: phone ? 'tourNewBookingPhone' : 'tourNewBooking',
      kicker: 'Βήμα 1',
      title: 'Νέο ραντεβού',
      text: phone
        ? 'Το μεγάλο (+) στη μέση ανοίγει νέο ραντεβού κατευθείαν στο ημερολόγιο.'
        : 'Από εδώ προσθέτεις ραντεβού εσύ, κατευθείαν στο ημερολόγιο.',
      next: 'Επόμενο',
      skip: 'Παράλειψη'
    },
    {
      target: 'tourCalendar',
      kicker: 'Βήμα 2',
      title: 'Πάτα το πρόγραμμα',
      text: 'Πάτα μια μέρα ή μια ώρα πάνω στον πίνακα για να κάνεις μια ενέργεια που αφορά τη μέρα και την ώρα αυτή!',
      next: 'Επόμενο',
      skip: 'Παράλειψη'
    },
    {
      target: 'tourBucket',
      kicker: 'Βήμα 3',
      title: 'Bucket List',
      text: 'Δεν είναι σίγουρο το ραντεβού; Βάλ’ το στο Bucket List, χωρίς ημέρα και ώρα, για να μην το ξεχάσεις!',
      next: 'Επόμενο',
      skip: 'Παράλειψη',
      bucket: true
    },
    {
      target: phone ? 'tourSettingsPhone' : 'tourSettings',
      kicker: 'Βήμα 4',
      title: 'Ρυθμίσεις',
      text: phone
        ? 'Το γρανάζι δίπλα στο θέμα ανοίγει τις ρυθμίσεις. Τις βρίσκεις και τελευταία στα «Περισσότερα».'
        : 'Ωράριο, υπηρεσίες, η εμφάνιση της φόρμας και ό,τι άλλο χρειαστείς τα αλλάζεις εδώ.',
      next: 'Επόμενο',
      skip: 'Παράλειψη'
    },
    {
      target: phone ? 'tourPublicPagePhone' : 'tourPublicPage',
      kicker: 'Βήμα 5',
      title: 'Σελίδα πελάτη',
      text: phone
        ? 'Δες εδώ τη φόρμα των πελατών σου και κοινοποίησέ την εύκολα. Μπορείς επίσης στο «Περισσότερα» να πατήσεις το έτοιμο κουμπάκι Share και να βρεις και το QR σου!'
        : 'Δες εδώ τη φόρμα των πελατών σου και κοινοποίησέ την εύκολα. Στο μενού δίπλα έχεις και έτοιμο Share, και το QR σου για εκτύπωση ή κοινοποίηση.',
      next: 'Επόμενο',
      skip: 'Παράλειψη'
    },
    {
      target: phone ? 'mobileMoreBtn' : 'tourInstall',
      kicker: 'Πρώτο βήμα',
      title: 'Το πιο σημαντικό!',
      text: phone
        ? 'Πάτησε «Περισσότερα» και διάλεξε «Εγκατάσταση στο κινητό». Ακολούθησε τα βήματα για να έχεις το QuickBook στην αρχική σου και να λαμβάνεις ειδοποιήσεις.'
        : 'Ακολούθησε τα βήματα και βάλε το QuickBook στην αρχική οθόνη του κινητού, για να μπαίνεις με ένα πάτημα, και να λαμβάνεις ειδοποιήσεις!',
      next: 'Άνοιξε την εγκατάσταση',
      skip: 'Μετά',
      install: true
    },
    {
      kicker: 'Ειδοποιήσεις',
      title: 'Ενεργοποίησε τις ειδοποιήσεις',
      text: 'Ενεργοποίησε τις ειδοποιήσεις για να μην χάνεις κανένα αίτημα. Γίνεται εδώ, χωρίς να ανοίξεις τις ρυθμίσεις.',
      next: 'Ενεργοποίηση',
      skip: 'Αργότερα',
      push: true
    }
  ].filter((step) => {
    if (step.bucket && !featureOn('bucket')) return false;
    if (step.push && !welcomePushStepDue()) return false;
    return true;
  });
  let count = 0;
  steps.forEach((step) => {
    if (!step.target || step.install || step.push) return;
    count += 1;
    step.kicker = `Βήμα ${count}`;
  });
  return steps;
}

function welcomePushStepDue() {
  if (!currentTenantData || !currentTenantData.push_public_key) return false;
  if (currentTenantData.features && currentTenantData.features.push === false) return false;
  if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) return false;
  // Ήδη επιτρεπόμενες (ή μπλοκαρισμένες) → όχι βήμα «ενεργοποίησε»
  if (typeof Notification !== 'undefined' && Notification.permission !== 'default') return false;
  if (devicePushLooksOn()) return false;
  return true;
}

function devicePushLooksOn() {
  // Permission granted = μην ξαναρωτάς· το subscribe γίνεται σιωπηλά από ensureAdminPush
  return typeof Notification !== 'undefined' && Notification.permission === 'granted';
}

function scheduleWelcomeTour() {
  if (!welcomeIsDue()) return;
  window.setTimeout(() => {
    const dash = document.getElementById('dashboardScreen');
    if (!dash || dash.style.display === 'none' || welcomeTourOn) return;
    openWelcomeTour();
  }, 400);
}

function lockWelcomeScroll() {
  if (document.body.classList.contains('welcome-lock')) return;
  welcomeScrollY = window.scrollY || document.documentElement.scrollTop || 0;
  document.documentElement.classList.add('welcome-lock');
  document.body.classList.add('welcome-lock');
  document.body.style.top = `-${welcomeScrollY}px`;
}

function unlockWelcomeScroll() {
  if (!document.body.classList.contains('welcome-lock')) return;
  document.documentElement.classList.remove('welcome-lock');
  document.body.classList.remove('welcome-lock');
  document.body.style.top = '';
  window.scrollTo(0, welcomeScrollY);
}

function welcomeScrollBlocked(event) {
  if (!welcomeTourOn) return;
  const card = document.getElementById('welcomeTourCard');
  if (card && event.target instanceof Node && card.contains(event.target)) return;
  event.preventDefault();
}

function openWelcomeTour() {
  const root = document.getElementById('welcomeTour');
  if (!root) return;
  welcomeTourOn = true;
  welcomeTourIndex = 0;
  root.hidden = false;
  paintWelcomeStep();
  document.getElementById('welcomeTourNext')?.focus();
}

function welcomeScrollTarget(target, toStart) {
  unlockWelcomeScroll();
  if (!toStart) {
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
  const header = document.querySelector('.header');
  const head = header ? header.getBoundingClientRect().height : 0;
  const delta = target.getBoundingClientRect().top - head - 8;
  window.scrollBy(0, delta);
}

function welcomeProgramEl() {
  const pick = (el) => {
    if (!el || el.hidden) return null;
    const rect = el.getBoundingClientRect();
    return rect.width > 24 && rect.height > 24 ? el : null;
  };
  return pick(document.getElementById('phoneWeekBoard'))
    || pick(document.querySelector('#calendar .fc-view-harness'))
    || pick(document.getElementById('calendar'))
    || document.getElementById('tourCalendar');
}

function welcomeBottomLimit() {
  if (!managerIsPhone()) return window.innerHeight;
  const dock = document.querySelector('.mobile-dock');
  if (!dock || getComputedStyle(dock).display === 'none') return window.innerHeight;
  const top = dock.getBoundingClientRect().top;
  return top > 40 ? top : window.innerHeight;
}

function welcomeHoleBox(rect) {
  const margin = 10;
  const limit = welcomeBottomLimit();
  const top = Math.max(margin, rect.top);
  const left = Math.max(margin, rect.left);
  const right = Math.min(window.innerWidth - margin, rect.right);
  const bottom = Math.min(limit - margin, rect.bottom);
  const room = Math.max(0, limit - margin * 2);
  const natural = Math.max(0, bottom - top);
  const height = natural > room * 0.72 ? Math.round(room * 0.62) : natural;
  const width = Math.max(0, right - left);
  if (height < 36 || width < 36) return null;
  return { top, left, width, height, bottom: top + height };
}

function paintWelcomeStep(options) {
  options = options || {};
  const steps = welcomeSteps();
  const step = steps[welcomeTourIndex];
  const root = document.getElementById('welcomeTour');
  const hole = document.getElementById('welcomeTourHole');
  const card = document.getElementById('welcomeTourCard');
  if (!root || !step || !card) return;
  document.getElementById('welcomeTourKicker').textContent = step.kicker;
  document.getElementById('welcomeTourTitle').textContent = step.title;
  document.getElementById('welcomeTourText').textContent = step.text;
  document.getElementById('welcomeTourNext').textContent = step.next;
  document.getElementById('welcomeTourSkip').textContent = step.skip;
  const dots = document.getElementById('welcomeTourDots');
  dots.replaceChildren();
  steps.forEach((_, index) => {
    const dot = document.createElement('i');
    if (index === welcomeTourIndex) dot.className = 'is-on';
    dots.appendChild(dot);
  });
  const programStep = step.target === 'tourCalendar';
  const target = programStep
    ? welcomeProgramEl()
    : (step.target ? document.getElementById(step.target) : null);
  const rect = target ? target.getBoundingClientRect() : null;
  const visible = rect && rect.width > 0 && rect.height > 0;
  if (!visible) {
    root.classList.add('is-center');
    hole.hidden = true;
    card.style.top = '';
    card.style.left = '';
    card.style.transform = '';
    lockWelcomeScroll();
    return;
  }
  root.classList.remove('is-center');
  if (!options.box && options.scroll !== false && !target.closest('.mobile-dock')) {
    welcomeScrollTarget(target, programStep);
  }
  if (!options.box) {
    lockWelcomeScroll();
    window.requestAnimationFrame(() => {
      if (!welcomeTourOn) return;
      paintWelcomeStep({ scroll: false, box: target.getBoundingClientRect() });
    });
    return;
  }
  const raw = options.box;
  const fitted = welcomeHoleBox(raw) || raw;
  const pad = 6;
  hole.hidden = false;
  hole.style.top = `${fitted.top - pad}px`;
  hole.style.left = `${fitted.left - pad}px`;
  hole.style.width = `${fitted.width + pad * 2}px`;
  hole.style.height = `${fitted.height + pad * 2}px`;
  card.style.transform = 'none';
  const gap = 14;
  const margin = 12;
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  const limit = welcomeBottomLimit();
  let top = fitted.bottom + gap;
  if (top + height > limit - margin) top = fitted.top - height - gap;
  if (top < margin) top = Math.max(margin, limit - height - margin);
  let left = fitted.left + fitted.width / 2 - width / 2;
  if (left + width > window.innerWidth - margin) left = window.innerWidth - width - margin;
  if (left < margin) left = margin;
  card.style.top = `${top}px`;
  card.style.left = `${left}px`;
  lockWelcomeScroll();
}

async function advanceWelcomeTour() {
  const steps = welcomeSteps();
  const step = steps[welcomeTourIndex];
  if (step && step.push) {
    const nextBtn = document.getElementById('welcomeTourNext');
    if (nextBtn) nextBtn.disabled = true;
    try {
      await enableAdminPush();
    } finally {
      if (nextBtn) nextBtn.disabled = false;
    }
    finishWelcomeTour(false);
    return;
  }
  if (step && step.install) {
    openModal('homeGuideModal');
  }
  if (welcomeTourIndex >= steps.length - 1) {
    finishWelcomeTour(false);
    return;
  }
  welcomeTourIndex += 1;
  paintWelcomeStep();
}

function skipWelcomeTourStep() {
  const steps = welcomeSteps();
  const step = steps[welcomeTourIndex];
  if (step && step.install && welcomeTourIndex < steps.length - 1) {
    welcomeTourIndex += 1;
    paintWelcomeStep();
    return;
  }
  finishWelcomeTour(false);
}

async function finishWelcomeTour(openInstall) {
  if (!welcomeTourOn) return;
  welcomeTourOn = false;
  unlockWelcomeScroll();
  const root = document.getElementById('welcomeTour');
  if (root) root.hidden = true;
  const code = currentBusinessCode;
  try {
    localStorage.setItem(welcomeSeenKey(), '1');
    if (localStorage.getItem('qb_welcome_due') === code) localStorage.removeItem('qb_welcome_due');
  } catch (err) {}
  if (currentTenantData) currentTenantData.welcome_pending = 0;
  if (code) {
    try {
      await adminFetch(`/api/${code}/admin/welcome-seen`, { method: 'POST' });
    } catch (err) {}
  }
  if (openInstall) openModal('homeGuideModal');
  scheduleMorningPrompts();
}

document.getElementById('welcomeTourNext')?.addEventListener('click', () => { advanceWelcomeTour(); });
document.getElementById('welcomeTourSkip')?.addEventListener('click', skipWelcomeTourStep);
document.getElementById('welcomeTour')?.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab' || !welcomeTourOn) return;
  const items = [document.getElementById('welcomeTourSkip'), document.getElementById('welcomeTourNext')].filter(Boolean);
  const index = items.indexOf(document.activeElement);
  event.preventDefault();
  const dir = event.shiftKey ? -1 : 1;
  items[(index + dir + items.length) % items.length].focus();
});
window.addEventListener('resize', () => { if (welcomeTourOn) paintWelcomeStep({ scroll: false }); });
window.addEventListener('wheel', welcomeScrollBlocked, { passive: false });
window.addEventListener('touchmove', welcomeScrollBlocked, { passive: false });
window.addEventListener('keydown', (event) => {
  if (!welcomeTourOn) return;
  if (event.key === ' ' && event.target && event.target.closest && event.target.closest('button, a, input, textarea')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
    event.preventDefault();
  }
});

let dashTimer = 0;
let knownOpenIds = null;
let freshOpenIds = [];
const suppressFreshIds = new Set();
let appointmentsLoaded = false;
let pendingNav = null;
let dashNotedFresh = false;
const LIST_KINDS = ['all', 'pending', 'booked', 'history', 'unscheduled'];

function markDashFresh() {
  const el = document.getElementById('dashFresh');
  if (!el) return;
  el.textContent = new Date().toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit' });
}

function startDashAutoRefresh() {
  if (dashTimer) clearInterval(dashTimer);
  dashTimer = setInterval(() => {
    if (document.visibilityState === 'hidden' || !currentBusinessCode) return;
    refreshDashboard(true);
  }, 60000);
}

async function refreshDashboard(silent) {
  if (!currentBusinessCode) return;
  const btn = document.getElementById('refreshDashBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/settings`);
    if (res.ok) {
      currentTenantData = await res.json();
      const title = document.getElementById('storeTitle');
      if (title) title.innerText = currentTenantData.name || '';
      applyStoreLogo(currentTenantData);
      populateServicesDropdown();
      renderPlatformBanners();
      renderBillingBox();
      renderConnectStatus();
      updateSupportUnreadBadge(currentTenantData.support_unread);
      applyFeatureUi();
    }
    await fetchAppointments();
    markDashFresh();
    loadFeedback({ announce: true });
    if (!dashNotedFresh && !silent) showToast('Ενημερώθηκε.');
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast('Η ανανέωση δεν ολοκληρώθηκε.', true);
  } finally {
    if (btn) btn.disabled = false;
    lucide.createIcons();
  }
}

function paintQrBox(box, url, size) {
  if (!box) return;
  if (box.dataset.url === url && box.childElementCount) return;
  box.innerHTML = '';
  box.dataset.url = url;
  if (typeof QRCode === 'undefined') {
    box.textContent = url;
    return;
  }
  new QRCode(box, {
    text: url,
    width: size,
    height: size,
    correctLevel: QRCode.CorrectLevel.M
  });
}

function renderAdminQr() {
  paintQrBox(document.getElementById('adminQr'), managerLoginUrl(), 120);
}

function renderInstallQr() {
  paintQrBox(document.getElementById('installQr'), managerLoginUrl(), 148);
}

function extraLabelsFromRaw(raw, instagram, extraLabel) {
  if (raw && Array.isArray(raw.extras)) {
    return raw.extras
      .map((item) => String(typeof item === 'string' ? item : (item && item.label) || '').trim())
      .filter(Boolean)
      .slice(0, 3);
  }
  if (!instagram) return [];
  const label = String(extraLabel || '').trim();
  return [label || 'Instagram'];
}

function formFieldsFromTenant(tenant) {
  const d = { phone: true, email: true, instagram: true, notes: true, extra_label: 'Instagram', extras: ['Instagram'] };
  const raw = tenant && tenant.form_fields;
  if (!raw || typeof raw !== 'object') return d;
  const instagram = raw.instagram !== false && raw.instagram !== 0 && raw.instagram !== '0';
  const hasLabel = Object.prototype.hasOwnProperty.call(raw, 'extra_label');
  const extra_label = hasLabel ? String(raw.extra_label || '').trim() : (instagram ? 'Instagram' : '');
  const extras = extraLabelsFromRaw(raw, instagram, extra_label);
  return {
    phone: raw.phone !== false && raw.phone !== 0 && raw.phone !== '0',
    email: raw.email !== false && raw.email !== 0 && raw.email !== '0',
    instagram: extras.length > 0,
    notes: raw.notes !== false && raw.notes !== 0 && raw.notes !== '0',
    extra_label: extras[0] || '',
    extras
  };
}

function guardContactFields(changed) {
  const phone = document.getElementById('formFieldPhone');
  const email = document.getElementById('formFieldEmail');
  if (phone.checked || email.checked) return;
  if (changed === 'phone') email.checked = true;
  else phone.checked = true;
  showToast('Πρέπει να μείνει τηλέφωνο ή email.', true);
}

function extraFieldTitle() {
  const fields = formFieldsFromTenant(currentTenantData);
  return fields.extra_label || 'Instagram';
}

function formFieldBoxes() {
  const ids = ['formFieldPhone', 'formFieldEmail', 'formFieldNotes'];
  for (let i = 1; i <= 3; i++) {
    const row = document.getElementById('extraFieldRow' + i);
    if (row && !row.hidden) ids.push('formFieldExtra' + i);
  }
  return ids.map((id) => document.getElementById(id)).filter(Boolean);
}

function syncFormFieldSelect() {
  const master = document.getElementById('selectAllFormFields');
  const boxes = formFieldBoxes();
  if (!master || !boxes.length) return;
  master.checked = boxes.every((box) => box.checked);
  master.indeterminate = boxes.some((box) => box.checked) && !master.checked;
  syncEmailFieldWarn();
}

function syncEmailFieldWarn() {
  const email = document.getElementById('formFieldEmail');
  const warn = document.getElementById('emailFieldWarn');
  if (!warn) return;
  warn.hidden = !(email && !email.checked);
}

function toggleFormFields(checked) {
  const ids = checked
    ? ['formFieldPhone', 'formFieldEmail', 'formFieldNotes', 'formFieldExtra1', 'formFieldExtra2', 'formFieldExtra3']
    : ['formFieldExtra1', 'formFieldExtra2', 'formFieldExtra3', 'formFieldNotes'];
  ids.forEach((id) => {
    const box = document.getElementById(id);
    if (box) box.checked = checked;
  });
  syncExtraFields();
  syncFormFieldSelect();
}

function syncExtraFields() {
  for (let i = 1; i <= 3; i++) {
    const row = document.getElementById('extraFieldRow' + i);
    const box = document.getElementById('formFieldExtra' + i);
    const input = document.getElementById('formFieldExtraLabel' + i);
    if (!row || !box || !input) continue;
    const prev = i === 1 ? true : document.getElementById('formFieldExtra' + (i - 1)).checked;
    if (!prev) box.checked = false;
    row.hidden = !prev;
    input.hidden = !box.checked;
  }
}

function toggleNamedChecks(name, checked) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((box) => { box.checked = checked; });
  if (name === 'w_day' && checked) {
    const box = document.getElementById('hoursExceptions');
    if (box) box.innerHTML = '';
  }
  syncNamedChecks(name, name === 'w_day' ? 'selectAllDays' : '');
}

function syncNamedChecks(name, masterId) {
  const master = masterId ? document.getElementById(masterId) : null;
  const boxes = [...document.querySelectorAll(`input[name="${name}"]`)];
  if (!master || !boxes.length) return;
  master.checked = boxes.every((box) => box.checked);
  master.indeterminate = boxes.some((box) => box.checked) && !master.checked;
}

function populateServicesDropdown() {
  const services = (currentTenantData && currentTenantData.services) || [];
  const serviceSelect = document.getElementById('bookingService');
  if (!serviceSelect) return;
  const modalOpen = document.getElementById('bookingModal')?.style.display === 'flex';
  const previous = modalOpen ? serviceSelect.value : '';
  serviceSelect.innerHTML = '';
  let hasCustom = false;
  services.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.name;
    if (isCustomSession(s.name)) {
      hasCustom = true;
      opt.setAttribute('data-custom', '1');
      opt.textContent = CUSTOM_SESSION_NAME;
    } else {
      opt.textContent = formatServiceLabel(s);
    }
    opt.setAttribute('data-duration', s.duration);
    serviceSelect.appendChild(opt);
  });
  if (!hasCustom) {
    const custom = document.createElement('option');
    custom.value = CUSTOM_SESSION_NAME;
    custom.textContent = CUSTOM_SESSION_NAME;
    custom.setAttribute('data-custom', '1');
    custom.setAttribute('data-duration', '60');
    serviceSelect.appendChild(custom);
  }

  serviceSelect.onchange = () => {
    syncBookDurationField();
    syncBookSaveState();
  };
  if (previous && [...serviceSelect.options].some((opt) => opt.value === previous)) {
    serviceSelect.value = previous;
  }
  syncBookDurationField();
}

function syncBookDurationField() {
  const sel = document.getElementById('bookingService');
  const group = document.getElementById('bookDurationGroup');
  const input = document.getElementById('bookDuration');
  if (!sel || !group || !input) return;
  const opt = sel.selectedOptions[0];
  const custom = !!(opt && opt.getAttribute('data-custom') === '1');
  const wasCustom = !group.hidden;
  group.hidden = !custom;
  if (!custom && opt) input.value = opt.getAttribute('data-duration') || 60;
  else if (custom && !wasCustom) input.value = '60';
  if (!group.hidden) renderBookDurationPicker();
}

function durationOptionHtml(current) {
  const parts = durationParts(current);
  const values = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480];
  if (!values.includes(parts.total)) values.push(parts.total);
  values.sort((a, b) => a - b);
  return values.map((mins) => {
    const label = mins < 60 ? `${mins} λεπτά` : (mins % 60 ? `${Math.floor(mins / 60)} ώ ${mins % 60} λ` : `${mins / 60} ώρες`);
    return `<option value="${mins}"${mins === parts.total ? ' selected' : ''}>${label}</option>`;
  }).join('');
}

function durationParts(total) {
  let mins = parseInt(total, 10);
  if (!Number.isFinite(mins)) mins = 60;
  mins = Math.min(480, Math.max(15, mins));
  let hour = Math.floor(mins / 60);
  let minute = mins % 60;
  const steps = [0, 15, 30, 45];
  minute = steps.reduce((best, step) => (Math.abs(step - minute) < Math.abs(best - minute) ? step : best), 0);
  if (hour >= 8) return { hour: 8, minute: 0, total: 480 };
  if (hour === 0 && minute === 0) return { hour: 0, minute: 15, total: 15 };
  return { hour, minute, total: hour * 60 + minute };
}

function renderBookDurationPicker() {
  const picker = document.getElementById('bookDurationPicker');
  const hidden = document.getElementById('bookDuration');
  if (!picker || !hidden) return;
  const parts = durationParts(hidden.value);
  hidden.value = String(parts.total);
  const hours = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const minutes = parts.hour >= 8 ? [0] : [0, 15, 30, 45].filter((minute) => parts.hour > 0 || minute >= 15);
  const hourBtns = hours.map((hour) =>
    `<button type="button" class="book-tick${hour === parts.hour ? ' is-on' : ''}" data-dh="${hour}">${hour}</button>`
  ).join('');
  const minuteBtns = minutes.map((minute) =>
    `<button type="button" class="book-tick${minute === parts.minute ? ' is-on' : ''}" data-dm="${pad2(minute)}">${pad2(minute)}</button>`
  ).join('');
  picker.innerHTML = `<div class="book-clock is-wheel" role="group" aria-label="Διάρκεια">${bookWheelColumnHtml('ώρες', hourBtns)}${bookWheelColumnHtml('λεπτά', minuteBtns)}</div>`;
  const apply = (hour, minute) => {
    const next = durationParts(hour * 60 + minute);
    hidden.value = String(next.total);
    renderBookDurationPicker();
  };
  const pick = (btn) => {
    if (btn.hasAttribute('data-dh')) apply(parseInt(btn.getAttribute('data-dh'), 10), parts.minute);
    if (btn.hasAttribute('data-dm')) apply(parts.hour, parseInt(btn.getAttribute('data-dm'), 10));
  };
  picker.querySelectorAll('.book-tick').forEach((btn) => {
    btn.addEventListener('click', () => pick(btn));
  });
  bindBookWheels(picker, pick);
  picker.querySelectorAll('.book-clock-col').forEach((col) => centerClockColumn(col));
}

function bucketServiceOptionsHtml(currentName, currentDuration) {
  const services = (currentTenantData && currentTenantData.services) || [];
  const current = String(currentName || '').trim();
  const opts = [];
  let matched = isCustomSession(current);
  let hasCustom = false;
  services.forEach((s) => {
    const name = String(s.name || '').trim();
    if (!name) return;
    const selected = name === current;
    if (selected) matched = true;
    if (isCustomSession(name)) hasCustom = true;
    const customAttr = isCustomSession(name) ? ' data-custom="1"' : '';
    const label = isCustomSession(name) ? CUSTOM_SESSION_NAME : formatServiceLabel(s);
    opts.push(
      `<option value="${escapeHtml(name)}" data-duration="${Number(s.duration) || 60}"${customAttr}${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`
    );
  });
  if (current && !matched) {
    opts.unshift(
      `<option value="${escapeHtml(current)}" data-duration="${Number(currentDuration) || 60}" selected>${escapeHtml(current)}</option>`
    );
  }
  if (!hasCustom) {
    const selected = isCustomSession(current);
    const minutes = selected ? (Number(currentDuration) || 60) : 60;
    opts.push(
      `<option value="${escapeHtml(CUSTOM_SESSION_NAME)}" data-custom="1" data-duration="${minutes}"${selected ? ' selected' : ''}>${escapeHtml(CUSTOM_SESSION_NAME)}</option>`
    );
  }
  if (!opts.length) {
    opts.push(`<option value="${escapeHtml(current || 'Υπηρεσία')}" data-duration="${Number(currentDuration) || 60}" selected>${escapeHtml(current || 'Υπηρεσία')}</option>`);
  }
  return opts.join('');
}

function syncBucketCustomDuration() {
  const sel = document.getElementById('bucketServiceSelect');
  const group = document.getElementById('bucketDurationGroup');
  if (!sel || !group) return;
  const opt = sel.options[sel.selectedIndex];
  group.hidden = !(opt && opt.getAttribute('data-custom') === '1');
}

function selectedBucketService() {
  const sel = document.getElementById('bucketServiceSelect');
  if (!sel) return null;
  const opt = sel.options[sel.selectedIndex];
  if (!opt) return null;
  const custom = opt.getAttribute('data-custom') === '1';
  const duration = custom
    ? sessionMinutes(document.getElementById('bucketCustomDuration')?.value)
    : (Number(opt.getAttribute('data-duration')) || 60);
  return {
    service_name: String(opt.value || '').trim(),
    duration
  };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function snapMinute(minutes) {
  if (minutes < 8) return '00';
  if (minutes < 23) return '15';
  if (minutes < 38) return '30';
  if (minutes < 53) return '45';
  return '00';
}

function addMinutesToClock(hour, minute, extra) {
  let total = parseInt(hour, 10) * 60 + parseInt(minute, 10) + extra;
  if (total < 0) total = 0;
  return { hour: pad2(Math.floor(total / 60) % 24), minute: pad2(total % 60) };
}

function setSelectValue(id, value) {
  const el = document.getElementById(id);
  if (!el || value == null || value === '') return;
  if (el.tagName !== 'SELECT') {
    el.value = value;
    return;
  }
  if (![...el.options].some(opt => opt.value === value)) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    el.appendChild(opt);
  }
  el.value = value;
}

function slotFromDate(date, isTimeView) {
  const hourRaw = pad2(date.getHours());
  const minuteRaw = snapMinute(date.getMinutes());
  const rolled = (date.getMinutes() >= 53);
  const hour = rolled && isTimeView ? pad2(date.getHours() + 1) : hourRaw;
  const minute = rolled && isTimeView ? '00' : minuteRaw;
  return {
    date: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
    hour,
    minute,
    hasTime: !!isTimeView
  };
}

function formatSlotHint(slot) {
  const [y, m, d] = slot.date.split('-');
  const humanDate = `${d}/${m}/${y}`;
  return slot.hasTime ? `${humanDate}, ${slot.hour}:${slot.minute}` : humanDate;
}

function openSlotChoice(info) {
  if (denyIfPaused()) return;
  const isTimeView = info.view.type.indexOf('timeGrid') === 0;
  const isDayGrid = info.view.type.indexOf('dayGrid') === 0;
  pendingSlot = slotFromDate(info.date, isTimeView);
  if (isDayGrid) {
    const n = appointmentsOnDate(pendingSlot.date).length;
    document.getElementById('slotChoiceTitle').textContent = formatLongGreekDate(pendingSlot.date);
    document.getElementById('slotChoiceHint').textContent = n === 1 ? '1 ραντεβού' : `${n} ραντεβού`;
  } else {
    document.getElementById('slotChoiceTitle').textContent = 'Νέα ενέργεια';
    document.getElementById('slotChoiceHint').textContent = formatSlotHint(pendingSlot);
  }
  renderDayClickList(isDayGrid ? pendingSlot.date : null);
  syncSlotChoiceGroupBtn();
  openModal('slotChoiceModal');
}

function renderDayClickList(dateStr) {
  const list = document.getElementById('dayAppointmentsList');
  if (!dateStr) {
    list.style.display = 'none';
    list.innerHTML = '';
    return;
  }
  const rows = rowsOnDate(dateStr)
    .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
  list.style.display = 'flex';
  if (!rows.length) {
    list.innerHTML = '<p class="today-empty">Δεν υπάρχουν ραντεβού αυτή την ημέρα.</p>';
    return;
  }
  list.innerHTML = rows.map(item => `
    <button type="button" class="apt-row" data-id="${escapeHtml(item.id)}" data-date="${escapeHtml(dateStr)}">
      <div>
        <div style="font-weight:600;">${escapeHtml(appointmentTimeLabel(item))} · ${escapeHtml(item.status === 'BLOCKED' ? blockedLabel(item) : (item.status === 'REMINDER' ? reminderTitle(item) : (item.customer_name || 'Χωρίς όνομα')))}</div>
        <div class="apt-row-meta">
          ${item.status === 'REMINDER' ? 'Συμβάν' : escapeHtml(item.service_name || '-')}
          ${item.customer_phone ? ' · ' + escapeHtml(item.customer_phone) : ''}
        </div>
      </div>
      <div class="apt-badges">${statusBadge(item)}</div>
    </button>
  `).join('');
  list.querySelectorAll('.apt-row').forEach(btn => {
    btn.addEventListener('click', () => {
      const found = allAppointments.find(a => a.id === btn.getAttribute('data-id'));
      if (found) openAppointmentDetails(Object.assign({}, found, { occurrence_date: btn.getAttribute('data-date') || found.date }));
    });
  });
}

function openBookingFromToolbar() {
  pendingSlot = null;
  openBookingModal();
}

function openBookingToBucket() {
  openBucketModal();
}

function populateBucketServiceSelect() {
  const sel = document.getElementById('bucketNewService');
  if (!sel) return;
  const services = (currentTenantData && currentTenantData.services) || [];
  const opts = ['<option value="">— χωρίς υπηρεσία —</option>'];
  services.forEach((s) => {
    const name = String(s.name || '').trim();
    if (!name || isCustomSession(name)) return;
    opts.push(
      `<option value="${escapeHtml(name)}" data-duration="${Number(s.duration) || 60}">${escapeHtml(formatServiceLabel(s))}</option>`
    );
  });
  sel.innerHTML = opts.join('');
}

function openBucketModal() {
  if (denyIfPaused()) return;
  if (!featureOn('bucket')) {
    showToast('Η Bucket List είναι απενεργοποιημένη στις ρυθμίσεις.', true);
    return;
  }
  pendingSlot = null;
  bucketPickedContact = null;
  const form = document.getElementById('bucketForm');
  if (form) form.reset();
  populateBucketServiceSelect();
  hideBucketContactSuggest();
  syncBucketSaveState();
  openModal('bucketModal');
  lucide.createIcons();
  setTimeout(() => document.getElementById('bucketName')?.focus({ preventScroll: true }), 40);
}

function syncBucketSaveState() {
  const btn = document.getElementById('bucketSaveBtn');
  if (btn) btn.disabled = !document.getElementById('bucketName')?.value.trim();
}

function hideBucketContactSuggest() {
  const box = document.getElementById('bucketContactSuggest');
  if (box) box.hidden = true;
}

function fillBucketContact(contact) {
  const name = document.getElementById('bucketName');
  const phone = document.getElementById('bucketPhone');
  const email = document.getElementById('bucketEmail');
  if (name) name.value = contact.name || '';
  if (phone) phone.value = contact.phone || '';
  if (email) email.value = contact.email || '';
  bucketPickedContact = contact || null;
  hideBucketContactSuggest();
  syncBucketSaveState();
}

function renderBucketContactSuggest() {
  const box = document.getElementById('bucketContactSuggest');
  const name = document.getElementById('bucketName');
  if (!box || !name) return;
  const matches = matchingCustomers(name.value, 6);
  box.replaceChildren();
  if (!matches.length) {
    box.hidden = true;
    return;
  }
  matches.forEach((contact) => {
    const button = document.createElement('button');
    button.type = 'button';
    const title = document.createElement('span');
    title.textContent = contact.name || 'Χωρίς όνομα';
    button.appendChild(title);
    const meta = contactMeta(contact);
    if (meta) {
      const small = document.createElement('small');
      small.textContent = meta;
      button.appendChild(small);
    }
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => fillBucketContact(contact));
    box.appendChild(button);
  });
  box.hidden = false;
}

function bucketContactSuggestKey(event) {
  const box = document.getElementById('bucketContactSuggest');
  if (!box || box.hidden) return;
  const buttons = [...box.querySelectorAll('button')];
  if (!buttons.length) return;
  const current = buttons.findIndex((button) => button.classList.contains('is-on'));
  if (event.key === 'Escape') {
    hideBucketContactSuggest();
    return;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;
  event.preventDefault();
  if (event.key === 'Enter') {
    const picked = buttons[current >= 0 ? current : 0];
    picked?.click();
    return;
  }
  const next = event.key === 'ArrowDown'
    ? (current + 1) % buttons.length
    : (current <= 0 ? buttons.length - 1 : current - 1);
  buttons.forEach((button, index) => button.classList.toggle('is-on', index === next));
}

function bucketPhoneConflict() {
  const contact = bucketPickedContact;
  if (!contact) return null;
  const email = String(contact.email || document.getElementById('bucketEmail')?.value || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return null;
  const booking = String(document.getElementById('bucketPhone')?.value || '').trim();
  if (phoneDigitsLocal(booking).length < 8) return null;
  const stored = String(contact.phone || '').trim();
  if (!stored) return null;
  if (phonesMatchLocal(stored, booking)) return null;
  if (phonesMatchLocal(contact.phone_alt, booking)) return null;
  return { contact, booking, stored, email };
}

async function bucketPhonePayloadExtra() {
  const conflict = bucketPhoneConflict();
  if (!conflict) return {};
  const nums = document.getElementById('bookingPhoneNums');
  if (nums) {
    nums.innerHTML = `
      <span>Κράτηση: <strong>${escapeHtml(conflict.booking)}</strong></span>
      <span>Επαφή: <strong>${escapeHtml(conflict.stored)}</strong></span>`;
  }
  const choice = await new Promise((resolve) => {
    bookingPhoneChoiceResolver = resolve;
    openModal('bookingPhoneModal');
  });
  if (!choice) return { aborted: true };
  return {
    phone_choice: choice,
    contact_key: conflict.contact.contact_key || ''
  };
}

async function saveBucketEntry(event) {
  if (event) event.preventDefault();
  if (denyIfPaused() || denyIfOffline()) return;
  if (!featureOn('bucket')) {
    showToast('Η Bucket List είναι απενεργοποιημένη στις ρυθμίσεις.', true);
    return;
  }
  const name = document.getElementById('bucketName')?.value.trim() || '';
  if (!name) {
    showToast('Γράψε το όνομα.', true);
    document.getElementById('bucketName')?.focus();
    return;
  }
  const email = String(document.getElementById('bucketEmail')?.value || '').trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast('Το email δεν είναι έγκυρο.', true);
    document.getElementById('bucketEmail')?.focus();
    return;
  }
  const serviceEl = document.getElementById('bucketNewService');
  const opt = serviceEl && serviceEl.options[serviceEl.selectedIndex];
  const serviceName = String((opt && opt.value) || '').trim();
  const duration = serviceName
    ? (Number(opt.getAttribute('data-duration')) || 60)
    : 60;
  const phoneExtra = await bucketPhonePayloadExtra();
  if (phoneExtra.aborted) return;
  const btn = document.getElementById('bucketSaveBtn');
  if (btn) btn.disabled = true;
  try {
    const ok = await postManualBooking({
      name,
      phone: document.getElementById('bucketPhone')?.value.trim() || '',
      email,
      service_name: serviceName,
      duration,
      bucket: true,
      unscheduled: true,
      date: '',
      time: '',
      ...phoneExtra
    });
    if (!ok) return;
    bucketPickedContact = null;
    closeModal('bucketModal');
    showToast('Μπήκε στη Bucket List.');
    fetchAppointments();
    loadCustomers();
    if (isOverlayVisible('modal', 'listModal') && currentListKind === 'unscheduled') {
      renderAppointmentList();
    }
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  } finally {
    syncBucketSaveState();
  }
}

function featureOn(key) {
  const feats = (currentTenantData && currentTenantData.features) || {};
  if (key === 'waitlist') {
    if (Object.prototype.hasOwnProperty.call(feats, 'waitlist')) return feats.waitlist !== false;
    return currentTenantData && currentTenantData.waitlist_enabled !== false && currentTenantData.waitlist_enabled !== 0;
  }
  return feats[key] !== false;
}

function applyFeatureUi() {
  applyPausedUi();
  const bucketOn = featureOn('bucket');
  const igOn = featureOn('instagram');
  const listBucket = document.getElementById('listAddBucketBtn');
  if (listBucket) listBucket.style.display = bucketOn ? '' : 'none';
  if (!bucketOn) {
    const bookBucket = document.getElementById('bookBucketBtn');
    const bookSlot = document.getElementById('bookBucketSlot');
    if (bookSlot) bookSlot.hidden = true;
    if (bookBucket) {
      bookBucket.disabled = true;
      bookBucket.classList.remove('is-ready');
    }
  } else {
    syncBookSaveState();
  }
  const unsCard = document.querySelector('.stat-card[onclick*="unscheduled"]');
  if (unsCard) unsCard.style.display = bucketOn ? '' : 'none';
  document.querySelectorAll('[onclick="copyInstagramPack()"], [data-feature="instagram"]').forEach((el) => {
    el.style.display = igOn ? '' : 'none';
  });
  const analyticsOn = !!(currentTenantData && currentTenantData.features && currentTenantData.features.analytics);
  ['analyticsSideBtn', 'mobileAnalyticsBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = !analyticsOn;
  });
  syncSlotChoiceGroupBtn();
}

function syncSlotChoiceGroupBtn() {
  const btn = document.getElementById('slotChoiceGroupBtn');
  if (btn) btn.hidden = !groupsUnlockedOn();
}

function analyticsBarsHtml(days) {
  const list = Array.isArray(days) ? days : [];
  const max = Math.max(1, ...list.map((item) => Number(item.bookings) || 0));
  const bars = list.map((item) => {
    const count = Number(item.bookings) || 0;
    const height = count ? Math.max(8, Math.round((count / max) * 100)) : 0;
    const dayNum = Number(String(item.day || '').slice(8)) || '';
    const title = `${dayNum} · ${count}`;
    return `<div class="analytics-bar-col" title="${title}"><div class="analytics-bar${count ? '' : ' is-empty'}" style="${count ? `height:${height}%` : ''}"></div></div>`;
  }).join('');
  const first = list.length ? Number(String(list[0].day || '').slice(8)) || 1 : 1;
  const last = list.length ? Number(String(list[list.length - 1].day || '').slice(8)) || list.length : 1;
  return `<div class="analytics-bars" role="img" aria-label="Κρατήσεις από τη φόρμα ανά ημέρα">${bars}</div><div class="analytics-axis"><span>${first}</span><span>${last}</span></div>`;
}

function analyticsNumbersHtml(data) {
  const cards = [
    ['Επισκέψεις στη φόρμα', data.visits],
    ['Κρατήσεις από τη φόρμα', data.bookings],
    ['Περατωμένα', data.completed],
    ['Ακυρώσεις', data.cancelled],
    ['Δεν προσήλθε', data.no_show]
  ];
  return cards.map(([label, value]) => `
    <div class="stat-card">
      <div>
        <div class="stat-label">${label}</div>
        <div class="stat-value">${Number(value) || 0}</div>
      </div>
    </div>
  `).join('');
}

async function openShopAnalytics() {
  const month = document.getElementById('analyticsMonth');
  const numbers = document.getElementById('analyticsNumbers');
  const chart = document.getElementById('analyticsChart');
  if (month) month.textContent = 'Φόρτωση…';
  if (numbers) numbers.innerHTML = '';
  if (chart) chart.innerHTML = '';
  openModal('analyticsModal');
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/analytics`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Τα αναλυτικά δεν φορτώθηκαν.');
    if (month) month.textContent = data.month_label || '';
    if (numbers) numbers.innerHTML = analyticsNumbersHtml(data);
    if (chart) chart.innerHTML = analyticsBarsHtml(data.days);
  } catch (err) {
    if (err.message === 'Unauthorized') return;
    if (month) month.textContent = err.message || 'Τα αναλυτικά δεν φορτώθηκαν.';
  }
}

function scrollManagerHome() {
  closeMobileMore();
  const el = document.querySelector('.calendar-card');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  else window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openMobileMore() {
  const sheet = document.getElementById('mobileMore');
  if (!sheet) return;
  sheet.hidden = false;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeMobileMore() {
  const sheet = document.getElementById('mobileMore');
  if (sheet) sheet.hidden = true;
}

function openBlockFromToolbar() {
  pendingSlot = null;
  openBlockModal();
}

function chooseSlotBooking() {
  openBookingModal(pendingSlot);
}

function chooseSlotGroup() {
  openGroupSessionCreateModal(pendingSlot);
}

function chooseSlotReminder() {
  openReminderModal(pendingSlot, null);
}

function chooseSlotBlock() {
  openBlockModal(pendingSlot);
}

const PAUSED_VIEW_MSG = 'Ο λογαριασμός είναι σε παύση. Βλέπεις τα υπάρχοντα. Νέες ενέργειες είναι κλειστές.';

function accountPaused() {
  if (!currentTenantData || !Object.prototype.hasOwnProperty.call(currentTenantData, 'is_active')) return false;
  const flag = currentTenantData.is_active;
  return flag === false || flag === 0 || flag === '0';
}

function denyIfPaused() {
  if (!accountPaused()) return false;
  showToast(PAUSED_VIEW_MSG, true);
  return true;
}

function applyPausedUi() {
  const paused = accountPaused();
  document.body.classList.toggle('is-paused', paused);
  const banner = document.getElementById('pausedBanner');
  if (banner) banner.hidden = !paused;
  document.querySelectorAll('.paused-lock').forEach((el) => {
    if (el.tagName !== 'BUTTON' && el.tagName !== 'INPUT') return;
    if (paused) {
      if (!el.dataset.pauseLocked) el.dataset.pauseWasDisabled = el.disabled ? '1' : '0';
      el.dataset.pauseLocked = '1';
      el.disabled = true;
      el.setAttribute('aria-disabled', 'true');
      return;
    }
    if (!el.dataset.pauseLocked) return;
    el.disabled = el.dataset.pauseWasDisabled === '1';
    el.removeAttribute('aria-disabled');
    delete el.dataset.pauseLocked;
    delete el.dataset.pauseWasDisabled;
  });
}

document.addEventListener('click', (event) => {
  if (!accountPaused()) return;
  if (!event.target.closest('.paused-lock')) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

let shopCustomers = [];
let shopFeedback = [];
let feedbackLoaded = false;
let openContactKey = '';
let knownFeedbackIds = null;
let freshFeedbackIds = [];
let feedbackSeenAt = '';
let feedbackNoticeTimer = 0;
let feedbackSeenSaveTimer = 0;

function hideContactSuggest() {
  const box = document.getElementById('contactSuggest');
  if (!box) return;
  box.hidden = true;
  box.replaceChildren();
}

function contactScore(contact, query) {
  const q = foldSearch(query);
  if (q.length < 2) return 0;
  const name = foldSearch(contact.name);
  const email = foldSearch(contact.email);
  const phone = String(contact.phone || '').replace(/\D/g, '');
  const qDigits = String(query || '').replace(/\D/g, '');
  if (name && name === q) return 100;
  if (name.startsWith(q)) return 80;
  if (name.includes(q)) return 60;
  const qFirst = q.split(' ').filter(Boolean)[0] || '';
  const nFirst = name.split(' ').filter(Boolean)[0] || '';
  let shared = 0;
  while (shared < qFirst.length && shared < nFirst.length && qFirst[shared] === nFirst[shared]) shared += 1;
  if (shared >= 3 && (shared >= qFirst.length - 1 || shared >= nFirst.length - 1 || shared >= 4)) return 50;
  if (email && email.includes(q)) return 40;
  if (qDigits.length >= 3 && phone.includes(qDigits)) return 40;
  return 0;
}

function matchingCustomers(query, limit) {
  return shopCustomers
    .map((contact) => ({ contact, score: contactScore(contact, query) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || foldSearch(a.contact.name).localeCompare(foldSearch(b.contact.name)))
    .slice(0, limit || 6)
    .map((row) => row.contact);
}

function contactMeta(contact) {
  return [contact.email, contact.phone].filter(Boolean).join(' · ');
}

function contactInitial(name) {
  const raw = String(name || '').trim();
  if (!raw) return '?';
  return raw.charAt(0).toLocaleUpperCase('el-GR');
}

function contactIndexLetter(name) {
  const folded = foldSearch(name).trim();
  if (!folded) return '#';
  const ch = folded.charAt(0).toUpperCase();
  return /[A-ZΑ-Ω]/.test(ch) ? ch : '#';
}

function canDialContactPhone() {
  try {
    if (window.matchMedia('(pointer: coarse) and (hover: none)').matches) return true;
  } catch (err) {}
  return managerIsPhone();
}

function contactPhoneFieldHtml(label, phone) {
  const value = String(phone || '').trim();
  if (!value) return '';
  const tel = value.replace(/[^\d+]/g, '');
  if (canDialContactPhone()) {
    return `
      <a class="contact-field" href="tel:${escapeHtml(tel || value)}" aria-label="Κλήση ${escapeHtml(value)}">
        <span class="contact-field-k">${escapeHtml(label)}</span>
        <span class="contact-field-v">${escapeHtml(value)}</span>
      </a>`;
  }
  return `
    <button type="button" class="contact-field" data-contact-copy="${escapeHtml(value)}" aria-label="Αντιγραφή ${escapeHtml(value)}">
      <span class="contact-field-k">${escapeHtml(label)}</span>
      <span class="contact-field-v">${escapeHtml(value)}</span>
    </button>`;
}

function contactFieldsHtml(contact) {
  const phone = String(contact && contact.phone || '').trim();
  const phoneAlt = String(contact && contact.phone_alt || '').trim();
  const email = String(contact && contact.email || '').trim();
  const rows = [];
  if (phone) rows.push(contactPhoneFieldHtml('Κινητό', phone));
  if (phoneAlt) rows.push(contactPhoneFieldHtml('2ο τηλέφωνο', phoneAlt));
  if (email) {
    rows.push(`
      <button type="button" class="contact-field" data-contact-mail="${escapeHtml(email)}" aria-label="Email μέσω QuickBook">
        <span class="contact-field-k">Email</span>
        <span class="contact-field-v">${escapeHtml(email)}</span>
      </button>`);
  }
  if (!rows.length) {
    return '<p class="today-empty">Χωρίς τηλέφωνο ή email.</p>';
  }
  return rows.join('');
}

async function copyContactValue(value, okMsg) {
  const text = String(value || '').trim();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg || 'Αντιγράφηκε.');
  } catch (err) {
    window.prompt('Αντιγραφή:', text);
  }
}

function phoneDigitsLocal(value) {
  return String(value || '').replace(/\D/g, '');
}

function phonesMatchLocal(a, b) {
  const x = phoneDigitsLocal(a);
  const y = phoneDigitsLocal(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const ax = x.length > 10 ? x.slice(-10) : x;
  const ay = y.length > 10 ? y.slice(-10) : y;
  return ax.length >= 8 && ax === ay;
}

function findContactForAppointment(item) {
  if (!item) return null;
  const email = String(item.customer_email || '').trim().toLowerCase();
  if (email && email.includes('@')) {
    const byEmail = shopCustomers.find((row) => String(row.email || '').trim().toLowerCase() === email
      || row.contact_key === `e:${email}`);
    if (byEmail) return byEmail;
  }
  const digits = phoneDigitsLocal(item.customer_phone);
  if (digits.length >= 8) {
    return shopCustomers.find((row) => phonesMatchLocal(row.phone, digits) || phonesMatchLocal(row.phone_alt, digits)) || null;
  }
  return null;
}

function appointmentPhoneConflict(item) {
  const booking = String(item && item.customer_phone || '').trim();
  if (phoneDigitsLocal(booking).length < 8) return null;
  const email = String(item && item.customer_email || '').trim();
  if (!email || !email.includes('@')) return null;
  const contact = findContactForAppointment(item);
  if (!contact) return null;
  const stored = String(contact.phone || '').trim();
  if (!stored) return null;
  if (phonesMatchLocal(stored, booking)) return null;
  if (phonesMatchLocal(contact.phone_alt, booking)) return null;
  const acks = Array.isArray(contact.phone_acks) ? contact.phone_acks : [];
  if (acks.some((ack) => phonesMatchLocal(ack, booking))) return null;
  return { contact, booking, stored };
}

function phoneConflictHtml(item) {
  const conflict = appointmentPhoneConflict(item);
  if (!conflict) return '';
  const id = jsString(item.id || '');
  return `
    <div class="phone-conflict-box" id="phoneConflictBox">
      <p class="phone-conflict-lead">Ο πελάτης έδωσε διαφορετικό αρ. τηλεφώνου από τον καταχωρημένο στην επαφή. Τι να μείνει στην επαφή;</p>
      <p class="phone-conflict-nums">
        <span>Σε αυτή την κράτηση: <strong>${escapeHtml(conflict.booking)}</strong></span>
        <span>Στην επαφή τώρα: <strong>${escapeHtml(conflict.stored)}</strong></span>
      </p>
      <div class="phone-conflict-actions">
        <button type="button" class="btn" onclick="resolvePhoneConflict('new', '${id}')">Βάλε της κράτησης</button>
        <button type="button" class="btn btn-outline" onclick="resolvePhoneConflict('old', '${id}')">Άφησε της επαφής</button>
        <button type="button" class="btn btn-outline" onclick="resolvePhoneConflict('both', '${id}')">Και τα δύο</button>
      </div>
    </div>`;
}

function applyCustomerPhoneChoiceLocal(customer) {
  if (!customer || !customer.contact_key) return;
  const next = {
    contact_key: customer.contact_key,
    name: customer.name || '',
    email: customer.email || '',
    phone: customer.phone || '',
    phone_alt: customer.phone_alt || '',
    phone_acks: Array.isArray(customer.phone_acks) ? customer.phone_acks : []
  };
  const idx = shopCustomers.findIndex((row) => row.contact_key === next.contact_key);
  if (idx >= 0) {
    shopCustomers[idx] = { ...shopCustomers[idx], ...next };
  } else {
    shopCustomers.push(next);
  }
  // Πέτα orphan p: επαφές για κύριο/2ο/acked νούμερα (ίδια λογική με worker).
  const drop = new Set(
    [next.phone, next.phone_alt, ...(next.phone_acks || [])]
      .map((value) => phoneDigitsLocal(value))
      .filter((digits) => digits.length >= 8)
      .map((digits) => `p:${digits}`)
  );
  if (drop.size) {
    shopCustomers = shopCustomers.filter((row) => !drop.has(String(row.contact_key || '')));
  }
  if (document.getElementById('customersModal')?.style.display === 'flex') {
    renderCustomerList();
  }
}

async function resolvePhoneConflict(choice, appointmentId) {
  const item = (allAppointments || []).find((row) => row && row.id === appointmentId)
    || (allAppointments || []).find((row) => row && row.id === selectedEventId);
  if (!item) return;
  const conflict = appointmentPhoneConflict(item);
  if (!conflict) {
    showToast('Δεν υπάρχει πλέον διαφορά τηλεφώνου.');
    openAppointmentDetails(item);
    return;
  }
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/customers/phone-choice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        choice,
        contact_key: conflict.contact.contact_key,
        email: conflict.contact.email || item.customer_email,
        booking_phone: conflict.booking
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Η αποθήκευση δεν ολοκληρώθηκε.');
    if (data.customer) applyCustomerPhoneChoiceLocal(data.customer);
    await loadCustomers();
    const msg = choice === 'new'
      ? 'Η επαφή ενημερώθηκε με το τηλέφωνο της κράτησης.'
      : (choice === 'both'
        ? 'Κρατήθηκαν και τα δύο τηλέφωνα στην επαφή.'
        : 'Έμεινε το τηλέφωνο της επαφής· αγνοήθηκε αυτό της κράτησης.');
    showToast(msg);
    openAppointmentDetails(item);
    if (openContactKey) refreshOpenCustomer();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Η αποθήκευση δεν ολοκληρώθηκε.', true);
  }
}

function contactRowHtml(contact, index) {
  const name = contact.name || 'Χωρίς όνομα';
  const phone = String(contact.phone || '').trim();
  const phoneAlt = String(contact.phone_alt || '').trim();
  const email = String(contact.email || '').trim();
  const phoneLine = [phone, phoneAlt].filter(Boolean).join(' · ');
  return `
    <button type="button" class="contact-row" data-index="${index}">
      <span class="contact-avatar" aria-hidden="true">${escapeHtml(contactInitial(name))}</span>
      <span class="contact-row-body">
        <span class="contact-row-name">${escapeHtml(name)}</span>
        ${email ? `<span class="contact-row-line">${escapeHtml(email)}</span>` : ''}
        ${phoneLine ? `<span class="contact-row-line">${escapeHtml(phoneLine)}</span>` : ''}
        ${!email && !phoneLine ? '<span class="contact-row-line">Χωρίς στοιχεία επικοινωνίας</span>' : ''}
      </span>
    </button>`;
}

function visitAgo(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '';
  const then = Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86400000);
  const now = new Date();
  const today = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const days = today - then;
  if (days === 0) return 'σήμερα';
  if (days === 1) return 'χθες';
  if (days === -1) return 'αύριο';
  const ahead = days < 0;
  const span = Math.abs(days);
  const prefix = ahead ? 'σε' : 'πριν';
  if (span < 30) return `${prefix} ${span} ${span === 1 ? 'μέρα' : 'μέρες'}`;
  const months = Math.max(1, Math.round(span / 30.44));
  if (months < 12) return `${prefix} ${months} ${months === 1 ? 'μήνα' : 'μήνες'}`;
  const years = Math.max(1, Math.round(span / 365.25));
  return `${prefix} ${years} ${years === 1 ? 'χρόνο' : 'χρόνια'}`;
}

function contactAppointments(contact) {
  const email = String(contact && contact.email || '').trim().toLowerCase();
  const digits = phoneDigitsLocal(contact && contact.phone);
  const altDigits = phoneDigitsLocal(contact && contact.phone_alt);
  const acks = Array.isArray(contact && contact.phone_acks) ? contact.phone_acks : [];
  return allAppointments.filter((item) => {
    if (!item || item.status === 'BLOCKED' || item.status === 'REMINDER') return false;
    const mail = String(item.customer_email || '').trim().toLowerCase();
    const phone = phoneDigitsLocal(item.customer_phone);
    if (email) {
      if (mail === email) return true;
      if (mail) return false;
      if (!phone || phone.length < 8) return false;
      return phonesMatchLocal(phone, digits)
        || phonesMatchLocal(phone, altDigits)
        || acks.some((ack) => phonesMatchLocal(ack, phone));
    }
    if (!phone || phone.length < 8 || mail) return false;
    return phonesMatchLocal(phone, digits) || phonesMatchLocal(phone, altDigits);
  }).sort((a, b) => `${b.date || ''}T${b.start_time || ''}`.localeCompare(`${a.date || ''}T${a.start_time || ''}`));
}

function cameVisit(item) {
  if (!item || isUnscheduled(item)) return false;
  if (item.status !== 'BOOKED' && item.status !== 'CONFIRMED') return false;
  return isPastAppointment(item);
}

function visitWhen(item) {
  if (!item || isUnscheduled(item) || !item.date) return 'Χωρίς μέρα';
  const time = String(item.start_time || '').slice(0, 5);
  return `${formatGreekDate(item.date)}${time ? ' · ' + time : ''}`;
}

function isUpcomingVisit(item) {
  if (!item) return false;
  if (item.status === 'CANCELLED' || item.status === 'REJECTED' || item.status === 'NO_SHOW') return false;
  if (isUnscheduled(item)) return true;
  if (!item.date) return false;
  return !isPastAppointment(item);
}

function visitRowsHtml(items, emptyText) {
  if (!items.length) {
    return `<p class="today-empty">${escapeHtml(emptyText || 'Δεν έχει προηγούμενο ραντεβού.')}</p>`;
  }
  return items.map((item) => {
    const ago = !isUnscheduled(item) && item.date ? visitAgo(item.date) : '';
    return `<button type="button" class="apt-row" data-visit-id="${escapeHtml(item.id)}">
      <div>
        <div style="font-weight:650;">${escapeHtml(visitWhen(item))}${ago ? ' · ' + escapeHtml(ago) : ''}</div>
        <div class="apt-row-meta">${escapeHtml(item.service_name || 'Ραντεβού')} · ${escapeHtml(statusLabel(item.status))}</div>
      </div>
    </button>`;
  }).join('');
}

function splitContactVisits(items) {
  const upcoming = items
    .filter(isUpcomingVisit)
    .sort((a, b) => `${a.date || ''}T${a.start_time || ''}`.localeCompare(`${b.date || ''}T${b.start_time || ''}`));
  const history = items
    .filter((item) => !isUpcomingVisit(item))
    .sort((a, b) => `${b.date || ''}T${b.start_time || ''}`.localeCompare(`${a.date || ''}T${a.start_time || ''}`));
  return { upcoming, history };
}

function contactVisitSummary(items) {
  const came = items.filter(cameVisit);
  if (!came.length) return 'Δεν έχει προηγούμενη επίσκεψη.';
  const last = came[0];
  const times = came.length === 1 ? '1 φορά' : `${came.length} φορές`;
  return `Έχει έρθει ${times}. Τελευταία ${visitAgo(last.date)}, στις ${formatGreekDate(last.date)}.`;
}

let bookingPickedContact = null;
let bucketPickedContact = null;
let bookingPhoneChoiceResolver = null;

function fillBookingContact(contact) {
  const name = document.getElementById('custName');
  const phone = document.getElementById('custPhone');
  const email = document.getElementById('custEmail');
  if (name) name.value = contact.name || '';
  if (phone) phone.value = contact.phone || '';
  if (email) email.value = contact.email || '';
  bookingPickedContact = contact || null;
  hideContactSuggest();
  syncBookSaveState();
}

function bookingPhoneConflict() {
  const contact = bookingPickedContact;
  if (!contact) return null;
  const email = String(contact.email || bookingEmailValue() || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return null;
  const booking = String(document.getElementById('custPhone')?.value || '').trim();
  if (phoneDigitsLocal(booking).length < 8) return null;
  const stored = String(contact.phone || '').trim();
  if (!stored) return null;
  if (phonesMatchLocal(stored, booking)) return null;
  if (phonesMatchLocal(contact.phone_alt, booking)) return null;
  return { contact, booking, stored, email };
}

function closeBookingPhoneModal(choice) {
  const resolve = bookingPhoneChoiceResolver;
  bookingPhoneChoiceResolver = null;
  closeModal('bookingPhoneModal');
  if (resolve) resolve(choice || null);
}

function askBookingPhoneUpdate() {
  const conflict = bookingPhoneConflict();
  if (!conflict) return Promise.resolve(null);
  const nums = document.getElementById('bookingPhoneNums');
  if (nums) {
    nums.innerHTML = `
      <span>Κράτηση: <strong>${escapeHtml(conflict.booking)}</strong></span>
      <span>Επαφή: <strong>${escapeHtml(conflict.stored)}</strong></span>`;
  }
  return new Promise((resolve) => {
    bookingPhoneChoiceResolver = resolve;
    openModal('bookingPhoneModal');
  });
}

async function bookingPhonePayloadExtra() {
  const conflict = bookingPhoneConflict();
  if (!conflict) return {};
  const choice = await askBookingPhoneUpdate();
  if (!choice) return { aborted: true };
  return {
    phone_choice: choice,
    contact_key: conflict.contact.contact_key || ''
  };
}

function renderContactSuggest() {
  const box = document.getElementById('contactSuggest');
  const name = document.getElementById('custName');
  if (!box || !name) return;
  const matches = matchingCustomers(name.value, 6);
  box.replaceChildren();
  if (!matches.length) {
    box.hidden = true;
    return;
  }
  matches.forEach((contact) => {
    const button = document.createElement('button');
    button.type = 'button';
    const title = document.createElement('span');
    title.textContent = contact.name || 'Χωρίς όνομα';
    button.appendChild(title);
    const meta = contactMeta(contact);
    if (meta) {
      const small = document.createElement('small');
      small.textContent = meta;
      button.appendChild(small);
    }
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => fillBookingContact(contact));
    box.appendChild(button);
  });
  box.hidden = false;
}

function contactSuggestKey(event) {
  const box = document.getElementById('contactSuggest');
  if (!box || box.hidden) return;
  const buttons = [...box.querySelectorAll('button')];
  if (!buttons.length) return;
  const current = buttons.findIndex((button) => button.classList.contains('is-on'));
  if (event.key === 'Escape') {
    hideContactSuggest();
    return;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;
  event.preventDefault();
  if (event.key === 'Enter') {
    const picked = buttons[current >= 0 ? current : 0];
    picked?.click();
    return;
  }
  const next = event.key === 'ArrowDown'
    ? (current + 1) % buttons.length
    : (current <= 0 ? buttons.length - 1 : current - 1);
  buttons.forEach((button, index) => button.classList.toggle('is-on', index === next));
}

async function loadCustomers() {
  if (!currentBusinessCode) return;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/customers`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return;
    shopCustomers = Array.isArray(data.customers) ? data.customers : [];
    syncCustomersModalCount();
    if (document.getElementById('customersModal')?.style.display === 'flex') {
      renderCustomerList();
      if (openContactKey) refreshOpenCustomer();
    }
    if (document.getElementById('feedbackModal')?.style.display === 'flex') renderFeedbackList();
  } catch (err) {}
}

function syncCustomersModalCount() {
  const el = document.getElementById('customersCountLead');
  if (!el) return;
  const n = shopCustomers.length;
  if (!n) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = n === 1 ? '1 επαφή' : `${n} επαφές`;
}

function openCustomers(opts = {}) {
  const search = document.getElementById('customerSearch');
  if (search) search.value = '';
  showCustomerBrowse();
  syncCustomersModalCount();
  renderCustomerList();
  const replace = Array.isArray(opts.replace) ? opts.replace : null;
  if (replace && replace.length) openModalReplacing('customersModal', replace);
  else openModal('customersModal');
  loadCustomers();
  setTimeout(() => search?.focus({ preventScroll: true }), 40);
}

function showCustomerBrowse() {
  openContactKey = '';
  const browse = document.getElementById('customerBrowse');
  const detail = document.getElementById('customerDetail');
  if (browse) browse.hidden = false;
  if (detail) detail.hidden = true;
}

function refreshOpenCustomer() {
  const contact = shopCustomers.find((row) => row.contact_key === openContactKey);
  if (!contact) {
    showCustomerBrowse();
    return;
  }
  renderCustomerDetail(contact);
}

function renderCustomerDetail(contact) {
  const visits = contactAppointments(contact);
  const { upcoming, history } = splitContactVisits(visits);
  const displayName = contact.name || 'Χωρίς όνομα';
  const name = document.getElementById('customerDetailName');
  const avatar = document.getElementById('customerDetailAvatar');
  const fields = document.getElementById('customerDetailFields');
  const last = document.getElementById('customerDetailLast');
  const upcomingWrap = document.getElementById('customerUpcomingWrap');
  const upcomingList = document.getElementById('customerUpcoming');
  const historyList = document.getElementById('customerHistory');
  if (name) name.textContent = displayName;
  if (avatar) avatar.textContent = contactInitial(displayName);
  if (fields) {
    fields.innerHTML = contactFieldsHtml(contact);
    fields.querySelectorAll('[data-contact-mail]').forEach((btn) => {
      btn.addEventListener('click', () => openContactMailCompose(contact));
    });
    fields.querySelectorAll('[data-contact-copy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        copyContactValue(btn.getAttribute('data-contact-copy'), 'Το τηλέφωνο αντιγράφηκε.');
      });
    });
  }
  if (last) last.textContent = contactVisitSummary(visits);
  if (upcomingWrap && upcomingList) {
    upcomingWrap.hidden = !upcoming.length;
    upcomingList.innerHTML = upcoming.length ? visitRowsHtml(upcoming) : '';
  }
  if (historyList) {
    historyList.innerHTML = visitRowsHtml(history, 'Δεν έχει προηγούμενο ραντεβού.');
  }
  const reviews = document.getElementById('customerDetailReviews');
  if (reviews) {
    const mine = feedbackForContact(contact);
    reviews.hidden = !mine.length;
    if (!mine.length) {
      reviews.innerHTML = '';
    } else {
      // Σύνοψη μία γραμμή — δεν τρώει χώρο από email/τηλέφωνο· το πλήρες άνοιγμα είναι στην κάρτα.
      const latest = mine[0];
      const label = mine.length === 1 ? '1 κριτική' : `${mine.length} κριτικές`;
      reviews.innerHTML = `
        <button type="button" class="contact-reviews-summary" id="contactReviewsOpenBtn" aria-label="Άνοιγμα κριτικών">
          <span class="feedback-stars" aria-hidden="true">${feedbackStars(latest && latest.stars)}</span>
          <span class="contact-reviews-summary-copy">
            <strong>Κριτικές</strong>
            <span>${escapeHtml(label)} · πάτα για λεπτομέρειες</span>
          </span>
        </button>`;
      reviews.querySelector('#contactReviewsOpenBtn')?.addEventListener('click', () => {
        if (mine.length === 1) openFeedbackDetail(mine[0]);
        else openContactFeedbackList(contact);
      });
    }
  }
}

function feedbackForContact(contact) {
  const key = contact && contact.contact_key;
  if (!key) return [];
  return shopFeedback.filter((row) => row.contact_key && row.contact_key === key);
}

function feedbackRowButtonHtml(row, index, previewLen = 110) {
  const preview = String(row.comment || '').trim();
  const max = Number(previewLen) || 110;
  const short = preview.length > max ? `${preview.slice(0, max).trim()}…` : preview;
  const when = [row.service_name, feedbackWhen(row)].filter(Boolean).join(' · ');
  return `
    <button type="button" class="feedback-row" data-review-index="${index}" aria-label="Άνοιγμα κριτικής">
      <div class="apt-row">
        <div>
          <div class="feedback-stars">${feedbackStars(row.stars)}</div>
          <div class="apt-row-meta">${escapeHtml(when || '—')}</div>
          ${short ? `<div>${escapeHtml(short)}</div>` : ''}
        </div>
      </div>
    </button>`;
}

let selectedFeedbackContactKey = '';

function openContactFeedbackList(contact) {
  const mine = feedbackForContact(contact);
  if (!mine.length) {
    showToast('Δεν υπάρχουν κριτικές για αυτή την επαφή.', true);
    return;
  }
  selectedFeedbackContactKey = contact.contact_key || '';
  const title = document.getElementById('feedbackContactReviewsTitle');
  const sub = document.getElementById('feedbackContactReviewsSub');
  const body = document.getElementById('feedbackContactReviewsBody');
  const name = String(contact.name || '').trim() || 'Χωρίς όνομα';
  if (title) title.textContent = name;
  if (sub) sub.textContent = mine.length === 1 ? '1 κριτική' : `${mine.length} κριτικές`;
  renderContactFeedbackListBody(mine);
  openModal('feedbackContactReviewsModal');
}

function renderContactFeedbackListBody(rows) {
  const body = document.getElementById('feedbackContactReviewsBody');
  if (!body) return;
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) {
    body.innerHTML = '<p class="feedback-detail-empty">Δεν υπάρχουν κριτικές.</p>';
    return;
  }
  body.innerHTML = list.map((row, index) => feedbackRowButtonHtml(row, index, 140)).join('');
  body.querySelectorAll('button.feedback-row[data-review-index]').forEach((button) => {
    button.addEventListener('click', () => {
      const row = list[Number(button.getAttribute('data-review-index'))];
      if (row) openFeedbackDetail(row);
    });
  });
}

function refreshOpenContactFeedbackList() {
  const modal = document.getElementById('feedbackContactReviewsModal');
  if (!modal || modal.style.display !== 'flex' || !selectedFeedbackContactKey) return;
  const contact = shopCustomers.find((row) => row.contact_key === selectedFeedbackContactKey)
    || { contact_key: selectedFeedbackContactKey, name: document.getElementById('feedbackContactReviewsTitle')?.textContent || '' };
  const mine = feedbackForContact(contact);
  const sub = document.getElementById('feedbackContactReviewsSub');
  if (sub) sub.textContent = mine.length === 1 ? '1 κριτική' : `${mine.length} κριτικές`;
  if (!mine.length) {
    closeModal('feedbackContactReviewsModal');
    selectedFeedbackContactKey = '';
    return;
  }
  renderContactFeedbackListBody(mine);
}

function feedbackStars(count) {
  const n = Math.max(0, Math.min(5, Number(count) || 0));
  return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(n);
}

function feedbackWhen(row) {
  const date = String(row && row.date || '');
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const pretty = match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  const time = String(row && row.start_time || '').slice(0, 5);
  return [pretty, time].filter(Boolean).join(' ');
}

function feedbackSubmittedLabel(row) {
  const raw = String((row && row.submitted_at) || '').trim();
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleString('el-GR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

let selectedFeedbackId = '';

function findFeedbackById(id) {
  const key = String(id || '');
  if (!key) return null;
  return shopFeedback.find((row) => feedbackIdOf(row) === key) || null;
}

function openFeedbackDetail(row) {
  if (!row) return;
  selectedFeedbackId = feedbackIdOf(row);
  markFeedbackRowSeen(row);
  const title = document.getElementById('feedbackDetailTitle');
  const body = document.getElementById('feedbackDetailBody');
  const contactBtn = document.getElementById('feedbackDetailContact');
  const deleteBtn = document.getElementById('feedbackDetailDelete');
  const name = String(row.customer_name || '').trim() || 'Χωρίς όνομα';
  const email = String(row.customer_email || '').trim();
  const visit = feedbackWhen(row);
  const submitted = feedbackSubmittedLabel(row);
  const service = String(row.service_name || '').trim();
  const comment = String(row.comment || '').trim();
  const contact = shopCustomers.find((item) => item.contact_key && item.contact_key === row.contact_key);
  if (title) title.textContent = name;
  if (body) {
    body.innerHTML = `
      <div class="feedback-detail-stars" aria-label="${Number(row.stars) || 0} από 5">${feedbackStars(row.stars)}</div>
      <div class="detail-row"><span class="detail-k">Επίσκεψη</span> <strong class="detail-v">${escapeHtml(visit || '—')}</strong></div>
      <div class="detail-row"><span class="detail-k">Υπηρεσία</span> <strong class="detail-v">${escapeHtml(service || '—')}</strong></div>
      ${email ? `<div class="detail-row"><span class="detail-k">Email</span> <strong class="detail-v">${escapeHtml(email)}</strong></div>` : ''}
      <div class="detail-row"><span class="detail-k">Υποβλήθηκε</span> <strong class="detail-v">${escapeHtml(submitted || '—')}</strong></div>
      ${comment
        ? `<p class="feedback-detail-comment">${escapeHtml(comment)}</p>`
        : '<p class="feedback-detail-empty">Χωρίς σχόλιο — μόνο βαθμολογία.</p>'}
    `;
  }
  if (contactBtn) {
    const fromContact = !!(openContactKey && contact && contact.contact_key === openContactKey);
    contactBtn.hidden = !contact || fromContact;
    contactBtn.onclick = () => {
      if (!contact) return;
      openCustomers({
        replace: ['feedbackDetailModal', 'feedbackContactReviewsModal', 'feedbackModal']
      });
      openCustomerDetail(contact);
    };
  }
  const featureBox = document.getElementById('feedbackDetailFeature');
  const featureWrap = document.getElementById('feedbackDetailFeatureWrap');
  if (featureBox) {
    featureBox.checked = Number(row.featured) === 1;
    featureBox.onchange = () => toggleFeedbackFeatured(row, featureBox.checked);
  }
  if (featureWrap) featureWrap.hidden = false;
  if (deleteBtn) {
    deleteBtn.onclick = () => deleteSelectedFeedback();
  }
  openModal('feedbackDetailModal');
}

async function toggleFeedbackFeatured(row, on) {
  if (denyIfPaused() || denyIfOffline()) return;
  const appointmentId = String((row && row.appointment_id) || '').trim();
  const box = document.getElementById('feedbackDetailFeature');
  if (!appointmentId) {
    if (box) box.checked = !on;
    return;
  }
  if (box) box.disabled = true;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/feedback-feature`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointment_id: appointmentId, featured: !!on })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Δεν αποθηκεύτηκε.');
    const found = shopFeedback.find((item) => String(item.appointment_id || '') === appointmentId);
    if (found) found.featured = on ? 1 : 0;
    renderFeedbackList();
    refreshOpenContactFeedbackList();
    showToast(on ? 'Θα φαίνεται στη φόρμα πελάτη.' : 'Βγήκε από τη φόρμα πελάτη.');
  } catch (err) {
    if (box) box.checked = !on;
    if (err.message !== 'Unauthorized') showToast(err.message || 'Δεν αποθηκεύτηκε.', true);
  } finally {
    if (box) box.disabled = false;
  }
}

async function deleteSelectedFeedback() {
  if (denyIfPaused() || denyIfOffline()) return;
  const row = findFeedbackById(selectedFeedbackId);
  const appointmentId = String((row && row.appointment_id) || selectedFeedbackId || '').trim();
  if (!appointmentId) {
    showToast('Η κριτική δεν βρέθηκε.', true);
    return;
  }
  if (!window.confirm('Διαγραφή αυτής της κριτικής; Δεν αναιρείται.')) return;
  const btn = document.getElementById('feedbackDetailDelete');
  if (btn) btn.disabled = true;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/feedback-delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointment_id: appointmentId })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Η κριτική δεν διαγράφηκε.');
    shopFeedback = shopFeedback.filter((item) => String(item.appointment_id || '') !== appointmentId);
    selectedFeedbackId = '';
    closeModal('feedbackDetailModal');
    renderFeedbackList();
    refreshOpenContactFeedbackList();
    if (openContactKey) refreshOpenCustomer();
    noteFreshFeedback({ announce: false });
    showToast('Η κριτική διαγράφηκε.');
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Η κριτική δεν διαγράφηκε.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function feedbackSeenKey() {
  return `qb_feedback_seen_${currentBusinessCode || ''}`;
}

function feedbackSeenAtKey() {
  return `qb_feedback_seen_at_${currentBusinessCode || ''}`;
}

function feedbackIdOf(row) {
  return String((row && (row.appointment_id || row.submitted_at)) || '');
}

function feedbackSubmittedMs(row) {
  const t = Date.parse(String((row && row.submitted_at) || '').trim());
  return Number.isFinite(t) ? t : 0;
}

function feedbackIsRecent(row, days = 14) {
  const t = feedbackSubmittedMs(row);
  if (!t) return true;
  return (Date.now() - t) <= days * 864e5;
}

function readSeenFeedbackIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(feedbackSeenKey()) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch (err) {
    return new Set();
  }
}

function writeSeenFeedbackIds(ids) {
  try {
    localStorage.setItem(feedbackSeenKey(), JSON.stringify([...ids]));
  } catch (err) {}
}

function readLocalFeedbackSeenAt() {
  try {
    return String(localStorage.getItem(feedbackSeenAtKey()) || '').trim();
  } catch (err) {
    return '';
  }
}

function writeLocalFeedbackSeenAt(iso) {
  try {
    if (iso) localStorage.setItem(feedbackSeenAtKey(), String(iso));
  } catch (err) {}
}

function mergeFeedbackSeenAt(...candidates) {
  let best = 0;
  let bestIso = '';
  candidates.forEach((raw) => {
    const iso = String(raw || '').trim();
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return;
    if (ms >= best) {
      best = ms;
      bestIso = new Date(ms).toISOString();
    }
  });
  return bestIso;
}

function syncLocalSeenIdsFromCutoff(cutoffIso) {
  const cutoffMs = Date.parse(String(cutoffIso || '').trim()) || 0;
  const ids = shopFeedback
    .filter((row) => feedbackSubmittedMs(row) && feedbackSubmittedMs(row) <= cutoffMs)
    .map(feedbackIdOf)
    .filter(Boolean);
  writeSeenFeedbackIds(ids);
}

function schedulePersistFeedbackSeen(iso) {
  const next = mergeFeedbackSeenAt(feedbackSeenAt, iso);
  if (!next) return;
  feedbackSeenAt = next;
  writeLocalFeedbackSeenAt(next);
  syncLocalSeenIdsFromCutoff(next);
  clearTimeout(feedbackSeenSaveTimer);
  feedbackSeenSaveTimer = setTimeout(() => {
    persistFeedbackSeen(next);
  }, 120);
}

async function persistFeedbackSeen(iso) {
  const next = mergeFeedbackSeenAt(feedbackSeenAt, iso);
  if (!next || !currentBusinessCode) return;
  feedbackSeenAt = next;
  writeLocalFeedbackSeenAt(next);
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/feedback-seen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seen_at: next })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data && data.seen_at) {
      feedbackSeenAt = mergeFeedbackSeenAt(feedbackSeenAt, data.seen_at);
      writeLocalFeedbackSeenAt(feedbackSeenAt);
      syncLocalSeenIdsFromCutoff(feedbackSeenAt);
    }
  } catch (err) {}
}

function syncFeedbackMark() {
  const n = freshFeedbackIds.length;
  const on = n > 0;
  const label = n > 1 ? String(n) : (n === 1 ? '1' : '');
  [
    ['feedbackSideBtn', 'sideFeedbackCount'],
    ['mobileFeedbackBtn', 'mobileFeedbackCount']
  ].forEach(([btnId, countId]) => {
    const btn = document.getElementById(btnId);
    const count = document.getElementById(countId);
    if (btn) btn.classList.toggle('has-fresh-feedback', on);
    if (count) {
      count.hidden = !on;
      count.textContent = label;
    }
  });
  syncMobileMoreMarks();
}

function hideFeedbackNotice() {
  const el = document.getElementById('feedbackToast');
  if (el) el.hidden = true;
  clearTimeout(feedbackNoticeTimer);
}

function showFeedbackNotice() {
  const el = document.getElementById('feedbackToast');
  if (!el || !freshFeedbackIds.length) return;
  if (document.getElementById('feedbackModal')?.style.display === 'flex') return;
  const n = freshFeedbackIds.length;
  el.textContent = n > 1 ? `${n} νέα feedback` : 'Νέο feedback';
  el.style.position = '';
  el.style.right = '';
  el.style.left = '';
  el.style.bottom = '';
  el.style.zIndex = '';
  el.classList.toggle(
    'is-raised',
    !!document.getElementById('toast')?.classList.contains('show')
      || !document.getElementById('newToast')?.hidden
  );
  el.hidden = false;
  // Μένει μέχρι να πατηθεί / ανοίξει το feedback — όχι auto-hide
  clearTimeout(feedbackNoticeTimer);
  feedbackNoticeTimer = 0;
}

function syncFeedbackToastVisibility() {
  const el = document.getElementById('feedbackToast');
  if (!el) return;
  if (!freshFeedbackIds.length) {
    el.hidden = true;
    clearTimeout(feedbackNoticeTimer);
    feedbackNoticeTimer = 0;
    return;
  }
  showFeedbackNotice();
}

function noteFreshFeedback(opts = {}) {
  const ids = shopFeedback.map(feedbackIdOf).filter(Boolean);
  let arrived = [];
  const cutoffMs = Date.parse(String(feedbackSeenAt || '').trim()) || 0;
  if (knownFeedbackIds) {
    arrived = ids.filter((id) => !knownFeedbackIds.has(id));
    arrived.forEach((id) => {
      if (!freshFeedbackIds.includes(id)) freshFeedbackIds.push(id);
    });
  } else if (cutoffMs) {
    freshFeedbackIds = shopFeedback
      .filter((row) => feedbackSubmittedMs(row) > cutoffMs)
      .map(feedbackIdOf)
      .filter(Boolean);
    syncLocalSeenIdsFromCutoff(feedbackSeenAt);
  } else {
    const seen = readSeenFeedbackIds();
    if (seen.size) {
      freshFeedbackIds = ids.filter((id) => !seen.has(id));
      // Μερική τοπική λίστα δεν ανεβάζει cutoff (θα «έκλεινε» παλιότερα μη διαβασμένα αλλού).
      if (!freshFeedbackIds.length) {
        const maxSeen = shopFeedback
          .filter((row) => seen.has(feedbackIdOf(row)))
          .reduce((m, row) => Math.max(m, feedbackSubmittedMs(row)), 0);
        if (maxSeen) schedulePersistFeedbackSeen(new Date(maxSeen).toISOString());
      }
    } else {
      // Πρώτη φορά: παλιά = διαβασμένα, πρόσφατα (14 μέρες) = νέα → toast
      const recentIds = shopFeedback
        .filter((row) => feedbackIsRecent(row, 14))
        .map(feedbackIdOf)
        .filter(Boolean);
      const olderIds = ids.filter((id) => !recentIds.includes(id));
      writeSeenFeedbackIds(olderIds);
      freshFeedbackIds = recentIds;
      const cutoff = new Date(Date.now() - 14 * 864e5).toISOString();
      schedulePersistFeedbackSeen(cutoff);
    }
  }
  knownFeedbackIds = new Set(ids);
  freshFeedbackIds = freshFeedbackIds.filter((id) => ids.includes(id));
  if (cutoffMs) {
    freshFeedbackIds = freshFeedbackIds.filter((id) => {
      const row = shopFeedback.find((item) => feedbackIdOf(item) === id);
      return row ? feedbackSubmittedMs(row) > cutoffMs : true;
    });
  }
  syncFeedbackMark();
  if (!opts.announce) {
    syncFeedbackToastVisibility();
    return;
  }
  if (arrived.length || freshFeedbackIds.length) showFeedbackNotice();
  else syncFeedbackToastVisibility();
}

function clearFreshFeedback() {
  freshFeedbackIds = [];
  const maxSub = shopFeedback.reduce((m, row) => Math.max(m, feedbackSubmittedMs(row)), 0);
  const iso = new Date(Math.max(Date.now(), maxSub || 0)).toISOString();
  writeSeenFeedbackIds(shopFeedback.map(feedbackIdOf).filter(Boolean));
  schedulePersistFeedbackSeen(iso);
  syncFeedbackMark();
  hideFeedbackNotice();
}

function markFeedbackRowSeen(row) {
  const id = feedbackIdOf(row);
  if (!id) return;
  freshFeedbackIds = freshFeedbackIds.filter((item) => item !== id);
  const local = readSeenFeedbackIds();
  local.add(id);
  writeSeenFeedbackIds([...local]);
  // Ένα άνοιγμα δεν «διαβάζει» νεότερα· συγχρονισμός λογαριασμού όταν δεν μένει τίποτα νέο
  // ή όταν άνοιξε η λίστα (clearFreshFeedback).
  if (!freshFeedbackIds.length) {
    const maxSub = shopFeedback.reduce((m, item) => Math.max(m, feedbackSubmittedMs(item)), 0);
    schedulePersistFeedbackSeen(new Date(Math.max(Date.now(), maxSub || 0)).toISOString());
  }
  syncFeedbackMark();
  syncFeedbackToastVisibility();
}

async function loadFeedback(opts = {}) {
  if (!currentBusinessCode) return;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/feedback`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return;
    shopFeedback = Array.isArray(data.feedback) ? data.feedback : [];
    feedbackSeenAt = mergeFeedbackSeenAt(data.seen_at, readLocalFeedbackSeenAt(), feedbackSeenAt);
    writeLocalFeedbackSeenAt(feedbackSeenAt);
    feedbackLoaded = true;
    noteFreshFeedback({ announce: !!opts.announce });
    if (document.getElementById('feedbackModal')?.style.display === 'flex') renderFeedbackList();
    if (openContactKey) refreshOpenCustomer();
  } catch (err) {}
}

let feedbackListTab = 'all';

function featuredFeedbackRows() {
  return shopFeedback.filter((row) => Number(row.featured) === 1);
}

function syncFeedbackTabs() {
  const featuredN = featuredFeedbackRows().length;
  const countEl = document.getElementById('feedbackFormTabCount');
  if (countEl) {
    countEl.hidden = featuredN < 1;
    countEl.textContent = featuredN ? String(featuredN) : '';
  }
  document.querySelectorAll('[data-feedback-tab]').forEach((btn) => {
    const on = btn.getAttribute('data-feedback-tab') === feedbackListTab;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}

function setFeedbackListTab(tab) {
  feedbackListTab = tab === 'featured' ? 'featured' : 'all';
  syncFeedbackTabs();
  renderFeedbackList();
}

function renderFeedbackList() {
  const list = document.getElementById('feedbackList');
  if (!list) return;
  syncFeedbackTabs();
  const rows = feedbackListTab === 'featured' ? featuredFeedbackRows() : shopFeedback;
  if (!shopFeedback.length) {
    list.innerHTML = '<p class="today-empty">Δεν υπάρχουν κριτικές ακόμα.</p>';
    return;
  }
  if (feedbackListTab === 'featured' && !rows.length) {
    list.innerHTML = '<p class="today-empty">Καμία κριτική στη φόρμα ακόμα. Άνοιξε μία και ενεργοποίησε «Εμφάνιση στη φόρμα πελάτη».</p>';
    return;
  }
  list.innerHTML = rows.map((row) => {
    const when = [row.service_name, feedbackWhen(row)].filter(Boolean).join(' · ');
    const isNew = freshFeedbackIds.includes(feedbackIdOf(row));
    const preview = String(row.comment || '').trim();
    const short = preview.length > 110 ? `${preview.slice(0, 110).trim()}…` : preview;
    const featured = Number(row.featured) === 1;
    const id = escapeHtml(feedbackIdOf(row));
    return `
    <button type="button" class="feedback-row" data-review-id="${id}" aria-label="Άνοιγμα κριτικής">
      <div class="apt-row${isNew ? ' is-new-feedback' : ''}">
        <div>
          <div style="font-weight:650;">${escapeHtml(row.customer_name || 'Χωρίς όνομα')}${isNew ? ' · <span class="feedback-new-tag">Νέο</span>' : ''}${featured && feedbackListTab === 'all' ? '<span class="feedback-row-badge">Στη φόρμα</span>' : ''}</div>
          <div class="feedback-stars">${feedbackStars(row.stars)}</div>
          <div class="apt-row-meta">${escapeHtml(when || '—')}</div>
          ${short ? `<div>${escapeHtml(short)}</div>` : ''}
        </div>
      </div>
    </button>`;
  }).join('');
  list.querySelectorAll('button.feedback-row[data-review-id]').forEach((button) => {
    button.addEventListener('click', () => {
      const row = findFeedbackById(button.getAttribute('data-review-id'));
      if (row) openFeedbackDetail(row);
    });
  });
}

function openFeedback() {
  clearFreshFeedback();
  feedbackListTab = 'all';
  openModal('feedbackModal');
  syncFeedbackTabs();
  renderFeedbackList();
  if (!shopCustomers.length) loadCustomers();
  loadFeedback();
}

document.getElementById('feedbackModal')?.querySelectorAll('[data-feedback-tab]').forEach((btn) => {
  btn.addEventListener('click', () => setFeedbackListTab(btn.getAttribute('data-feedback-tab')));
});

document.getElementById('bookingPhoneClose')?.addEventListener('click', () => closeBookingPhoneModal(null));
document.getElementById('bookingPhoneModal')?.addEventListener('click', (event) => {
  if (event.target.id === 'bookingPhoneModal') closeBookingPhoneModal(null);
});
document.querySelectorAll('[data-booking-phone]').forEach((btn) => {
  btn.addEventListener('click', () => closeBookingPhoneModal(btn.getAttribute('data-booking-phone')));
});

function openCustomerDetail(contact) {
  if (!contact) return;
  openContactKey = contact.contact_key || '';
  if (!feedbackLoaded) loadFeedback();
  const browse = document.getElementById('customerBrowse');
  const detail = document.getElementById('customerDetail');
  if (browse) browse.hidden = true;
  if (detail) {
    detail.hidden = false;
    detail.scrollTop = 0;
  }
  renderCustomerDetail(contact);
  // Μετά το render — email/τηλέφωνο πάντα στην κορυφή του ορατού.
  if (detail) detail.scrollTop = 0;
}

function renderCustomerList() {
  const list = document.getElementById('customerList');
  if (!list) return;
  const query = document.getElementById('customerSearch')?.value.trim() || '';
  const rows = query
    ? matchingCustomers(query, 80)
    : shopCustomers.slice().sort((a, b) => foldSearch(a.name).localeCompare(foldSearch(b.name), 'el'));
  if (!rows.length) {
    list.innerHTML = `<p class="today-empty">${query ? 'Δεν βρέθηκε επαφή.' : 'Οι επαφές εμφανίζονται εδώ μόλις κλείσουν από τη φόρμα ή τους προσθέσεις εσύ, με email ή τηλέφωνο.'}</p>`;
    return;
  }
  if (query) {
    list.innerHTML = rows.map((contact, index) => contactRowHtml(contact, index)).join('');
  } else {
    const chunks = [];
    let prev = '';
    rows.forEach((contact, index) => {
      const letter = contactIndexLetter(contact.name);
      if (letter !== prev) {
        chunks.push(`<div class="contact-index" role="presentation">${escapeHtml(letter)}</div>`);
        prev = letter;
      }
      chunks.push(contactRowHtml(contact, index));
    });
    list.innerHTML = chunks.join('');
  }
  list.querySelectorAll('.contact-row').forEach((button) => {
    button.addEventListener('click', () => {
      const contact = rows[Number(button.getAttribute('data-index'))];
      if (contact) openCustomerDetail(contact);
    });
  });
}

function openBookingFromCustomer(contact) {
  if (!contact || denyIfPaused()) return;
  openBookingModal(null);
  fillBookingContact(contact);
}

let contactMailTarget = null;

function openContactMailCompose(contact) {
  if (denyIfPaused()) return;
  const email = String(contact && contact.email || '').trim();
  if (!email) {
    showToast('Η επαφή δεν έχει email.', true);
    return;
  }
  contactMailTarget = {
    email,
    name: String(contact && contact.name || '').trim()
  };
  const to = document.getElementById('contactMailTo');
  const body = document.getElementById('contactMailBody');
  const title = document.getElementById('contactMailTitle');
  if (to) to.textContent = contactMailTarget.name
    ? `${contactMailTarget.name} · ${email}`
    : email;
  if (title) title.textContent = 'Email μέσω QuickBook';
  if (body) body.value = '';
  openModal('contactMailModal');
  setTimeout(() => body?.focus({ preventScroll: true }), 40);
}

async function sendContactMail(event) {
  if (event) event.preventDefault();
  if (denyIfPaused()) return;
  const email = String(contactMailTarget && contactMailTarget.email || '').trim();
  const name = String(contactMailTarget && contactMailTarget.name || '').trim();
  const body = (document.getElementById('contactMailBody')?.value || '').trim();
  if (!email) {
    showToast('Λείπει το email του πελάτη.', true);
    return;
  }
  if (!body) {
    showToast('Γράψε το μήνυμα.', true);
    document.getElementById('contactMailBody')?.focus();
    return;
  }
  const btn = document.getElementById('contactMailSend');
  if (btn) btn.disabled = true;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/customers/mail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name, body })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Το email δεν στάλθηκε.');
    closeModal('contactMailModal');
    contactMailTarget = null;
    showToast('Το email στάλθηκε στον πελάτη.');
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Το email δεν στάλθηκε.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function openBookingModal(slot) {
  if (denyIfPaused()) return;
  const form = document.querySelector('#bookingModal form');
  if (form) form.reset();
  bookingPickedContact = null;
  populateServicesDropdown();
  const title = document.getElementById('bookingModalTitle');
  if (title) title.textContent = 'Νέο Ραντεβού';
  if (slot) {
    document.getElementById('bookDate').value = slot.date;
    if (slot.hasTime) {
      setSelectValue('bookHour', slot.hour);
      setSelectValue('bookMinute', slot.minute);
    }
  }
  openModalReplacing('bookingModal', [
    'slotChoiceModal',
    'customersModal',
    'listModal',
    'actionModal'
  ]);
  hideContactSuggest();
  renderBookTimePicker({ outside: !!(slot && slot.outside) });
  syncBookSaveState();
}

function blockDayHourBounds(dateStr) {
  const shifts = shiftsForDate(dateStr);
  if (shifts.length) {
    let min = Infinity;
    let max = 0;
    shifts.forEach((sh) => {
      min = Math.min(min, timeToMinutesLocal(sh.start));
      max = Math.max(max, timeToMinutesLocal(sh.end));
    });
    if (Number.isFinite(min) && max > min) return { start: min, end: max };
  }
  const win = shopHourWindow();
  return { start: win.start, end: win.end };
}

const BLOCK_RANGE_MAX_DAYS = 60;
let blockExcludedDates = new Set();

function applyBlockAllDay() {
  const dateEl = document.getElementById('blockDate');
  const date = dateEl && dateEl.value;
  if (!date) {
    showToast('Διάλεξε πρώτα ημερομηνία.', true);
    return;
  }
  const { start, end } = blockDayHourBounds(date);
  if (!(end > start)) {
    showToast('Δεν βρέθηκε ωράριο για αυτή τη μέρα.', true);
    return;
  }
  applyClockMinutes('blockStartHour', 'blockStartMin', start);
  applyClockMinutes('blockEndHour', 'blockEndMin', end);
  renderBlockClocks();
  const btn = document.getElementById('blockAllDayBtn');
  if (btn) btn.classList.add('is-on');
}

function isoAddDays(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function enumerateIsoDates(fromIso, toIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso)) return [];
  const end = /^\d{4}-\d{2}-\d{2}$/.test(toIso) ? toIso : fromIso;
  const a = fromIso <= end ? fromIso : end;
  const b = fromIso <= end ? end : fromIso;
  const out = [];
  let cur = a;
  let guard = 0;
  while (cur <= b && guard < BLOCK_RANGE_MAX_DAYS + 2) {
    out.push(cur);
    cur = isoAddDays(cur, 1);
    guard += 1;
  }
  return out;
}

function blockCandidateDates() {
  const from = document.getElementById('blockDate')?.value || '';
  const to = document.getElementById('blockDateEnd')?.value || from;
  if (!from) return [];
  const workOnly = !!document.getElementById('blockWorkdaysOnly')?.checked;
  return enumerateIsoDates(from, to || from).filter((iso) => {
    if (!workOnly) return true;
    return shiftsForDate(iso).length > 0;
  });
}

function selectedBlockDates() {
  return blockCandidateDates().filter((iso) => !blockExcludedDates.has(iso));
}

function syncBlockRangePreview() {
  const editing = !!String(document.getElementById('blockEditId')?.value || '').trim();
  const fromSlot = !!document.getElementById('blockTimeGrid')?.classList.contains('is-from-slot');
  const rangeLocked = editing || fromSlot;
  const preview = document.getElementById('blockDaysPreview');
  const hint = document.getElementById('blockDaysHint');
  const workWrap = document.getElementById('blockWorkdaysWrap');
  const endFields = document.getElementById('blockDateEndFields');
  if (endFields) endFields.hidden = rangeLocked;
  if (workWrap) workWrap.hidden = rangeLocked;
  if (!preview) return;
  if (rangeLocked) {
    preview.hidden = true;
    preview.innerHTML = '';
    if (hint) hint.hidden = true;
    return;
  }
  const from = document.getElementById('blockDate')?.value || '';
  const to = document.getElementById('blockDateEnd')?.value || '';
  const span = enumerateIsoDates(from, to || from);
  if (span.length > BLOCK_RANGE_MAX_DAYS) {
    preview.hidden = true;
    if (hint) {
      hint.hidden = false;
      hint.textContent = `Μέχρι ${BLOCK_RANGE_MAX_DAYS} μέρες κάθε φορά.`;
    }
    return;
  }
  const candidates = blockCandidateDates();
  // Καθάρισε εξαιρέσεις που δεν ανήκουν πια στο εύρος.
  blockExcludedDates = new Set([...blockExcludedDates].filter((iso) => candidates.includes(iso)));
  const multi = span.length > 1 || (!!to && to !== from);
  if (!multi || !candidates.length) {
    preview.hidden = true;
    preview.innerHTML = '';
    if (hint) {
      if (multi && !candidates.length) {
        hint.hidden = false;
        hint.textContent = 'Καμία εργάσιμη μέρα σε αυτό το εύρος — ξετίκαρε «Μόνο εργάσιμες» ή άλλαξε ημερομηνίες.';
      } else {
        hint.hidden = true;
      }
    }
    return;
  }
  preview.hidden = false;
  preview.innerHTML = candidates.map((iso) => {
    const on = !blockExcludedDates.has(iso);
    const [y, m, d] = iso.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString('el-GR', { weekday: 'short', day: 'numeric', month: 'short' });
    return `<button type="button" class="block-day-chip${on ? ' is-on' : ''}" data-block-day="${iso}" aria-pressed="${on ? 'true' : 'false'}">${escapeHtml(label.replace('.', ''))}</button>`;
  }).join('');
  const picked = selectedBlockDates().length;
  if (hint) {
    hint.hidden = false;
    hint.textContent = picked
      ? `${picked} ${picked === 1 ? 'μέρα' : 'μέρες'} · πάτα μια μέρα για να την εξαιρέσεις (π.χ. αν δουλεύεις στη μέση).`
      : 'Εξαίρεσες όλες τις μέρες — διάλεξε τουλάχιστον μία.';
  }
}

function openBlockModal(slot, existing) {
  if (denyIfPaused()) return;
  const form = document.querySelector('#blockModal form');
  if (form) form.reset();
  blockExcludedDates = new Set();
  const editing = !!(existing && existing.id && existing.status === 'BLOCKED');
  const editIdEl = document.getElementById('blockEditId');
  if (editIdEl) editIdEl.value = editing ? existing.id : '';
  const title = document.getElementById('blockModalTitle');
  if (title) title.textContent = editing ? 'Επεξεργασία κλειδώματος' : 'Κλείδωσε ώρες';
  const submitBtn = document.getElementById('blockSubmitBtn');
  if (submitBtn) submitBtn.textContent = editing ? 'Αποθήκευση' : 'Κλείδωμα';
  const deleteBtn = document.getElementById('blockDeleteBtn');
  if (deleteBtn) deleteBtn.hidden = !editing;
  const workOnly = document.getElementById('blockWorkdaysOnly');
  if (workOnly) workOnly.checked = true;
  const dateEnd = document.getElementById('blockDateEnd');
  if (dateEnd) dateEnd.value = '';
  const fromSlot = !editing && !!(slot && slot.hasTime);
  // is-from-slot: κρύβει μόνο το εύρος ημερών· Από/Έως ώρα μένουν επεξεργάσιμα.
  document.getElementById('blockTimeGrid').classList.toggle('is-from-slot', fromSlot);
  document.getElementById('blockStartFields').hidden = false;
  document.getElementById('blockLead').hidden = true;
  document.getElementById('blockEndAt').hidden = true;
  document.getElementById('blockEndClocks').hidden = false;
  document.getElementById('blockSpanChoices').hidden = true;
  const allDayRow = document.getElementById('blockAllDayRow');
  if (allDayRow) allDayRow.hidden = false;
  const allDayBtn = document.getElementById('blockAllDayBtn');
  if (allDayBtn) allDayBtn.classList.remove('is-on');
  const endFields = document.getElementById('blockDateEndFields');
  const workWrap = document.getElementById('blockWorkdaysWrap');
  if (endFields) endFields.hidden = editing || fromSlot;
  if (workWrap) workWrap.hidden = editing || fromSlot;
  if (editing) {
    document.getElementById('blockDate').value = existing.date || '';
    if (dateEnd) dateEnd.value = '';
    const startMins = timeToMinutesLocal(existing.start_time);
    const endMins = timeToMinutesLocal(existing.end_time);
    applyClockMinutes('blockStartHour', 'blockStartMin', startMins);
    applyClockMinutes('blockEndHour', 'blockEndMin', endMins);
    const reason = String(existing.notes || '').trim();
    document.getElementById('blockReason').value = (reason && reason !== 'Μη διαθέσιμο') ? reason : '';
  } else if (slot) {
    document.getElementById('blockDate').value = slot.date;
    if (fromSlot) {
      const startMins = (parseInt(slot.hour, 10) || 0) * 60 + (parseInt(slot.minute, 10) || 0);
      const dayEnd = blockDayHourBounds(slot.date).end;
      let endMins = startMins + 30;
      if (dayEnd > startMins) endMins = Math.min(dayEnd, endMins);
      if (!(endMins > startMins)) endMins = startMins + 30;
      applyClockMinutes('blockStartHour', 'blockStartMin', startMins);
      applyClockMinutes('blockEndHour', 'blockEndMin', endMins);
    }
  }
  syncBlockRangePreview();
  openModalReplacing('blockModal', ['slotChoiceModal', 'actionModal', 'listModal']);
  renderBlockClocks();
}

function fillBlockEndChoices(hour, minute, dateStr) {
  const start = parseInt(hour, 10) * 60 + parseInt(minute, 10);
  const dayEnd = blockDayHourBounds(dateStr || document.getElementById('blockDate')?.value).end;
  const last = Math.max(dayEnd, start + 30);
  const ends = [];
  for (let mins = start + 30; mins <= last; mins += 30) ends.push(mins);
  if (!ends.includes(dayEnd) && dayEnd > start) ends.push(dayEnd);
  ends.sort((a, b) => a - b);
  const select = document.getElementById('blockEndAt');
  const choices = document.getElementById('blockSpanChoices');
  select.innerHTML = '';
  if (!ends.length) return false;
  ends.forEach((mins) => {
    const opt = document.createElement('option');
    opt.value = String(mins);
    opt.textContent = clockLabel(mins);
    select.appendChild(opt);
  });
  const dayStart = blockDayHourBounds(dateStr || document.getElementById('blockDate')?.value).start;
  const presets = [
    { label: '30 λεπτά', mins: start + 30 },
    { label: '1 ώρα', mins: start + 60 },
    { label: '2 ώρες', mins: start + 120 },
    { label: 'Όλη μέρα', mins: dayEnd, allDay: true }
  ].filter((preset, index, all) => (
    (preset.allDay ? dayEnd > dayStart : ends.includes(preset.mins))
    && all.findIndex((item) => item.label === preset.label) === index
  ));
  choices.innerHTML = presets.map((preset) => {
    const attrs = preset.allDay ? ` data-end="${preset.mins}" data-all-day="1"` : ` data-end="${preset.mins}"`;
    return `<button type="button" class="btn btn-outline span-btn"${attrs}>${preset.label}</button>`;
  }).join('');
  const apply = (mins, allDay) => {
    if (allDay) {
      applyClockMinutes('blockStartHour', 'blockStartMin', dayStart);
      applyBlockEndMinutes(dayEnd);
      select.value = String(dayEnd);
    } else {
      applyBlockEndMinutes(mins);
      select.value = String(mins);
    }
    choices.querySelectorAll('button').forEach((btn) => {
      const on = allDay
        ? btn.getAttribute('data-all-day') === '1'
        : btn.getAttribute('data-end') === String(mins) && btn.getAttribute('data-all-day') !== '1';
      btn.classList.toggle('is-on', on);
    });
  };
  choices.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => apply(
      parseInt(btn.getAttribute('data-end'), 10),
      btn.getAttribute('data-all-day') === '1'
    ));
  });
  select.onchange = () => apply(parseInt(select.value, 10), false);
  apply(ends[0], false);
  return true;
}

function clockLabel(mins) {
  return `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}`;
}

function getRescheduleTimeValue() {
  const h = document.getElementById('rescheduleHour')?.value || '';
  const m = document.getElementById('rescheduleMinute')?.value || '';
  if (!h || !m) return '';
  return `${h}:${m}`;
}

function setRescheduleTimeValue(raw) {
  const match = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/);
  const hourEl = document.getElementById('rescheduleHour');
  const minEl = document.getElementById('rescheduleMinute');
  if (!hourEl || !minEl) return;
  if (!match) {
    hourEl.value = '';
    minEl.value = '';
    return;
  }
  hourEl.value = pad2(Math.min(23, Number(match[1])));
  minEl.value = match[2];
}

function readStoredJson(value, fallback) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return fallback; }
  }
  return value;
}

function timeWithinWorkingHours(dateStr, timeStr) {
  if (!currentTenantData || !dateStr || !timeStr) return true;
  const workDays = readStoredJson(currentTenantData.work_days, [1, 2, 3, 4, 5]);
  const hours = readStoredJson(currentTenantData.working_hours, [{ start: '09:00', end: '21:00' }]);
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  if (!workDays.map(Number).includes(day)) return false;
  const shifts = Array.isArray(hours) ? hours : (hours[String(day)] || []);
  const [hh, mm] = String(timeStr).slice(0, 5).split(':').map(Number);
  const mins = (hh || 0) * 60 + (mm || 0);
  return (shifts || []).some((sh) => {
    const start = timeToMinutesLocal(sh.start);
    const end = timeToMinutesLocal(sh.end);
    return mins >= start && mins < end;
  });
}

function timeToMinutesLocal(value) {
  const [h, m] = String(value || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function shopSchedule() {
  const workDays = readStoredJson(currentTenantData?.work_days, [1, 2, 3, 4, 5]);
  const hours = readStoredJson(currentTenantData?.working_hours, [{ start: '09:00', end: '21:00' }]);
  return { workDays: workDays.map(Number), hours };
}

function shiftsForDate(dateStr) {
  if (!dateStr) return [];
  const { workDays, hours } = shopSchedule();
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const day = new Date(y, (m || 1) - 1, d || 1).getDay();
  if (!workDays.includes(day)) return [];
  const shifts = Array.isArray(hours) ? hours : (hours[String(day)] || []);
  return shifts || [];
}

function slotsFromShifts(shifts, step) {
  const out = [];
  (shifts || []).forEach((sh) => {
    let t = timeToMinutesLocal(sh.start);
    const end = timeToMinutesLocal(sh.end);
    while (t < end) {
      out.push(t);
      t += step;
    }
  });
  return out;
}

const bookClock = {
  picker: 'bookTimePicker',
  hint: 'bookTimeHint',
  toggle: 'bookOutsideToggle',
  toggleLabelOff: 'Ξεκλείδωσε ώρες εκτός ωραρίου',
  toggleLabelOn: 'Μόνο ώρες εντός ωραρίου',
  hour: 'bookHour',
  minute: 'bookMinute',
  date: 'bookDate',
  outside: false,
  label: 'Ώρα έναρξης',
  emptyHint: ''
};
const groupSessionClock = {
  picker: 'gNewTimePicker',
  hint: 'gNewTimeHint',
  toggle: 'gNewOutsideToggle',
  hour: 'gNewHour',
  minute: 'gNewMinute',
  date: 'gNewDate',
  outside: false,
  label: 'Ώρα έναρξης',
  emptyHint: ''
};
const rescheduleClock = {
  picker: 'rescheduleTimePicker',
  hint: 'rescheduleTimeHint',
  toggle: 'rescheduleOutsideToggle',
  hour: 'rescheduleHour',
  minute: 'rescheduleMinute',
  date: 'rescheduleDate',
  outside: false,
  label: 'Νέα ώρα',
  emptyHint: 'Διάλεξε μέρα. Μέχρι τότε φαίνεται το συνηθισμένο ωράριο.'
};
const blockStartClock = {
  picker: 'blockStartPicker',
  hint: '',
  toggle: '',
  hour: 'blockStartHour',
  minute: 'blockStartMin',
  date: 'blockDate',
  outside: true,
  anyTime: true,
  label: 'Από',
  emptyHint: 'Διάλεξε μέρα για τις ώρες.'
};
const blockEndClock = {
  picker: 'blockEndPicker',
  hint: '',
  toggle: '',
  hour: 'blockEndHour',
  minute: 'blockEndMin',
  date: 'blockDate',
  outside: true,
  anyTime: true,
  label: 'Έως'
};
const reminderEventClock = {
  picker: 'reminderEventTimePicker',
  hint: 'reminderEventTimeHint',
  toggle: '',
  hour: 'reminderEventHour',
  minute: 'reminderEventMinute',
  date: 'reminderDate',
  outside: true,
  anyTime: true,
  label: 'Ώρα συμβάντος',
  emptyHint: 'Διάλεξε μέρα για την ώρα του συμβάντος.',
  onChange: () => onReminderEventTimeChanged()
};

const reminderAlertClock = {
  picker: 'reminderAlertTimePicker',
  hint: 'reminderAlertTimeHint',
  toggle: '',
  hour: 'reminderAlertHour',
  minute: 'reminderAlertMinute',
  date: 'reminderDate',
  outside: true,
  anyTime: true,
  optional: true,
  label: 'Ώρα ειδοποίησης',
  emptyHint: 'Μόνο μέχρι την ώρα του συμβάντος.',
  onChange: () => onReminderAlertClockPicked()
};

function selectedClockMinutes(hourId, minuteId) {
  const hour = document.getElementById(hourId)?.value;
  const minute = document.getElementById(minuteId)?.value;
  if (hour === '' || hour == null || minute === '' || minute == null) return null;
  const mins = Number(hour) * 60 + Number(minute);
  return Number.isFinite(mins) ? mins : null;
}

function applyClockMinutes(hourId, minuteId, mins) {
  const hour = document.getElementById(hourId);
  const minute = document.getElementById(minuteId);
  if (!hour || !minute) return;
  if (!Number.isFinite(mins)) {
    hour.value = '';
    minute.value = '';
    return;
  }
  hour.value = pad2(Math.floor(mins / 60) % 24);
  minute.value = pad2(mins % 60);
}

function selectedBookMinutes() {
  return selectedClockMinutes('bookHour', 'bookMinute');
}

function bookQuarterMinutes() {
  return [0, 15, 30, 45];
}

function bookOutsideSlots() {
  const out = [];
  for (let mins = 7 * 60; mins <= 23 * 60; mins += 15) out.push(mins);
  return out;
}

function bookAnyDaySlots() {
  const out = [];
  for (let mins = 0; mins < 24 * 60; mins += 15) out.push(mins);
  return out;
}

/** Βάρδιες «προεπισκόπησης» πριν διαλέξεις μέρα — χωρίς να γεμίζει το μεσημεριανό κενό. */
function defaultShopShifts() {
  const { workDays, hours } = shopSchedule();
  if (Array.isArray(hours) && hours.length) return hours;
  if (hours && typeof hours === 'object') {
    for (const day of workDays || []) {
      const list = hours[String(day)];
      if (Array.isArray(list) && list.length) return list;
    }
    for (const list of Object.values(hours)) {
      if (Array.isArray(list) && list.length) return list;
    }
  }
  return [{ start: '09:00', end: '21:00' }];
}

function defaultShopQuarterSlots() {
  const fromShifts = slotsFromShifts(defaultShopShifts(), 15);
  if (fromShifts.length) return fromShifts;
  const range = shopHourWindow();
  const start = Number.isFinite(range.start) ? range.start : 9 * 60;
  const end = Number.isFinite(range.end) ? range.end : 21 * 60;
  const out = [];
  for (let t = start; t < end; t += 15) out.push(t);
  return out.length ? out : bookOutsideSlots();
}

function syncBookPastWarning() {
  const dateWarn = document.getElementById('bookDateWarn');
  const timeWarn = document.getElementById('bookTimeWarn');
  const dateInput = document.getElementById('bookDate');
  if (!dateWarn || !timeWarn || !dateInput) return;
  const date = dateInput.value || '';
  const today = todayISO();
  const pastDay = !!date && date < today;
  const mins = selectedBookMinutes();
  const now = new Date();
  const pastTime = date === today && mins != null && mins < now.getHours() * 60 + now.getMinutes();
  dateWarn.hidden = !pastDay;
  timeWarn.hidden = !pastTime;
  dateInput.classList.toggle('is-past', pastDay);
}

function optionalBookDate() {
  const date = document.getElementById('bookDate')?.value || '';
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
}

function currentBookTimeValue() {
  const mins = selectedBookMinutes();
  if (mins == null) return '';
  return `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}`;
}

function bookingEmailValue() {
  return document.getElementById('custEmail')?.value.trim() || '';
}

function bookingEmailOk() {
  const email = bookingEmailValue();
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function canScheduleBooking() {
  const name = document.getElementById('custName')?.value.trim();
  return !!(name && optionalBookDate() && currentBookTimeValue());
}

/** Βασικά για Bucket: όνομα + υπηρεσία (η υπηρεσία έχει σχεδόν πάντα default). */
function canBucketBooking() {
  if (!featureOn('bucket')) return false;
  const name = document.getElementById('custName')?.value.trim();
  const service = document.getElementById('bookingService')?.value;
  return !!(name && service);
}

function syncBookSaveState() {
  const btn = document.getElementById('bookSaveBtn');
  if (btn) btn.disabled = !canScheduleBooking();
  const bucketBtn = document.getElementById('bookBucketBtn');
  const bucketSlot = document.getElementById('bookBucketSlot');
  const ready = canBucketBooking();
  if (bucketSlot) bucketSlot.hidden = !ready;
  if (bucketBtn) {
    bucketBtn.disabled = !ready;
    bucketBtn.classList.toggle('is-ready', ready);
  }
}

let bookWheelLock = 0;

function paintBookDrum(col) {
  if (!col || !col.closest('.is-wheel')) return;
  const mid = col.scrollTop + col.clientHeight / 2;
  col.querySelectorAll('.book-tick').forEach((btn) => {
    const center = btn.offsetTop + btn.offsetHeight / 2;
    const dist = (center - mid) / (btn.offsetHeight || 48);
    const abs = Math.min(Math.abs(dist), 2.2);
    btn.style.transform = `rotateX(${dist * -34}deg)`;
    btn.style.opacity = String(Math.max(0.2, 1 - abs * 0.4));
  });
}

function centerClockColumn(col) {
  const on = col.querySelector('.is-on');
  bookWheelLock += 1;
  if (on) col.scrollTop = Math.max(0, on.offsetTop - (col.clientHeight - on.offsetHeight) / 2);
  requestAnimationFrame(() => {
    paintBookDrum(col);
    requestAnimationFrame(() => { bookWheelLock = Math.max(0, bookWheelLock - 1); });
  });
}

function bookTickFromWheel(col) {
  const mid = col.scrollTop + col.clientHeight / 2;
  let best = null;
  let bestDist = Infinity;
  col.querySelectorAll('.book-tick').forEach((btn) => {
    const dist = Math.abs(btn.offsetTop + btn.offsetHeight / 2 - mid);
    if (dist < bestDist) {
      bestDist = dist;
      best = btn;
    }
  });
  return best;
}

function bindBookWheels(picker, onPick) {
  picker.querySelectorAll('.book-clock-col').forEach((col) => {
    let timer = 0;
    col.addEventListener('scroll', () => {
      if (bookWheelLock) {
        paintBookDrum(col);
        return;
      }
      paintBookDrum(col);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const btn = bookTickFromWheel(col);
        if (!btn || btn.classList.contains('is-on')) return;
        onPick(btn);
      }, 140);
    }, { passive: true });
    paintBookDrum(col);
  });
  bindBookWheelNav(picker, onPick);
}

function bookWheelColumnHtml(cap, ticks) {
  const chevron = (dir) => dir === 'up'
    ? '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M6 14l6-6 6 6"/></svg>'
    : '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M6 10l6 6 6-6"/></svg>';
  return `<div class="book-wheel-wrap">
    <div class="book-clock-cap">${cap}</div>
    <div class="book-wheel">
      <button type="button" class="book-wheel-nav book-wheel-up" aria-label="Προηγούμενο">${chevron('up')}</button>
      <div class="book-wheel-band" aria-hidden="true"></div>
      <div class="book-wheel-shade" aria-hidden="true"></div>
      <div class="book-clock-col">${ticks}</div>
      <button type="button" class="book-wheel-nav book-wheel-down" aria-label="Επόμενο">${chevron('down')}</button>
    </div>
  </div>`;
}

function bindBookWheelNav(picker, onPick) {
  if (!picker || typeof onPick !== 'function') return;
  picker.querySelectorAll('.book-wheel-wrap').forEach((wrap) => {
    const col = wrap.querySelector('.book-clock-col');
    const up = wrap.querySelector('.book-wheel-up');
    const down = wrap.querySelector('.book-wheel-down');
    if (!col) return;
    const step = (dir) => {
      const ticks = [...col.querySelectorAll('.book-tick')];
      if (!ticks.length) return;
      let idx = ticks.findIndex((tick) => tick.classList.contains('is-on'));
      if (idx < 0) {
        const mid = bookTickFromWheel(col);
        idx = mid ? ticks.indexOf(mid) : 0;
      }
      const next = ticks[Math.max(0, Math.min(ticks.length - 1, idx + dir))];
      if (next) onPick(next);
    };
    up?.addEventListener('click', (event) => {
      event.preventDefault();
      step(-1);
    });
    down?.addEventListener('click', (event) => {
      event.preventDefault();
      step(1);
    });
  });
}

function clockPoolSlots(spec, working) {
  if (spec.anyTime) return bookAnyDaySlots();
  if (spec.outside) return bookOutsideSlots();
  return working;
}

function renderClockPicker(spec, opts) {
  const picker = document.getElementById(spec.picker);
  if (!picker) return;
  if (opts && typeof opts.outside === 'boolean' && !spec.anyTime) spec.outside = opts.outside;
  if (spec.anyTime) spec.outside = true;
  const hint = spec.hint ? document.getElementById(spec.hint) : null;
  const toggle = spec.toggle ? document.getElementById(spec.toggle) : null;
  const date = document.getElementById(spec.date)?.value || '';
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const working = dated ? slotsFromShifts(shiftsForDate(date), 15) : defaultShopQuarterSlots();
  if (toggle) {
    toggle.hidden = !!spec.anyTime;
    toggle.classList.toggle('is-on', !!spec.outside);
    if (spec.toggleLabelOff || spec.toggleLabelOn) {
      toggle.textContent = spec.outside
        ? (spec.toggleLabelOn || 'Μόνο ώρες εντός ωραρίου')
        : (spec.toggleLabelOff || 'Ξεκλείδωσε ώρες εκτός ωραρίου');
    }
  }
  if (dated && !working.length && !spec.outside && !spec.anyTime) {
    const unlockLabel = spec.toggleLabelOff || 'Ξεκλείδωσε ώρες εκτός ωραρίου';
    picker.innerHTML = `<p class="muted" style="margin:0;">Κλειστή μέρα. Πάτα «${escapeHtml(unlockLabel)}» για να διαλέξεις ώρα.</p>`;
    if (hint) hint.textContent = 'Αυτή η μέρα είναι κλειστή στο ωράριο.';
    if (spec.hour === 'bookHour') {
      syncBookPastWarning();
      syncBookSaveState();
    }
    return;
  }
  let allowed = clockPoolSlots(spec, working).slice();
  const maxMins = Number(spec.maxMinutes);
  if (Number.isFinite(maxMins)) {
    allowed = allowed.filter((mins) => mins <= maxMins);
  }
  const selectedMins = selectedClockMinutes(spec.hour, spec.minute);
  if (selectedMins != null && !allowed.includes(selectedMins)) {
    if (!spec.anyTime) {
      spec.outside = true;
      if (toggle) toggle.classList.add('is-on');
      allowed = bookOutsideSlots().slice();
      if (Number.isFinite(maxMins)) allowed = allowed.filter((mins) => mins <= maxMins);
    }
    if (!allowed.includes(selectedMins) && (!Number.isFinite(maxMins) || selectedMins <= maxMins)) {
      allowed.push(selectedMins);
      allowed.sort((a, b) => a - b);
    }
  }
  const chosen = selectedClockMinutes(spec.hour, spec.minute);
  const chosenHour = chosen == null ? null : Math.floor(chosen / 60);
  const chosenMinute = chosen == null ? null : chosen % 60;
  const hours = [...new Set(allowed.map((mins) => Math.floor(mins / 60)))];
  let minutes = bookQuarterMinutes().filter((minute) => (
    chosenHour == null
      ? allowed.some((mins) => mins % 60 === minute)
      : allowed.includes(chosenHour * 60 + minute)
  ));
  // Μην εφευρίσκεις :00/:15/:30/:45 εκτός ωραρίου — μόνο αν ήδη έχει διαλεχτεί τέτοια ώρα (εκτός).
  if (!minutes.length && chosenMinute != null && (spec.outside || spec.anyTime)) {
    minutes = [chosenMinute];
  }
  if (chosenMinute != null && !minutes.includes(chosenMinute) && (spec.outside || spec.anyTime || allowed.includes(chosenHour * 60 + chosenMinute))) {
    minutes.push(chosenMinute);
    minutes.sort((a, b) => a - b);
  }
  const markExtra = !!spec.outside && !spec.anyTime;
  const hourBtns = hours.map((hour) => {
    const on = hour === chosenHour;
    const extra = markExtra && !bookQuarterMinutes().some((minute) => working.includes(hour * 60 + minute));
    return `<button type="button" class="book-tick${on ? ' is-on' : ''}${extra ? ' is-extra' : ''}" data-h="${hour}">${pad2(hour)}</button>`;
  }).join('');
  const minuteBtns = minutes.map((minute) => {
    const on = minute === chosenMinute;
    const extra = markExtra && chosenHour != null && !working.includes(chosenHour * 60 + minute);
    return `<button type="button" class="book-tick${on ? ' is-on' : ''}${extra ? ' is-extra' : ''}" data-m="${pad2(minute)}">${pad2(minute)}</button>`;
  }).join('');
  const pickTick = (btn) => {
    const hourAttr = btn.getAttribute('data-h');
    const minuteAttr = btn.getAttribute('data-m');
    const pool = clockPoolSlots(spec, working);
    if (hourAttr != null) {
      const hour = parseInt(hourAttr, 10);
      const prev = selectedClockMinutes(spec.hour, spec.minute);
      const minute = prev == null ? null : prev % 60;
      const choices = bookQuarterMinutes().filter((step) => pool.includes(hour * 60 + step) || allowed.includes(hour * 60 + step));
      const keep = minute != null && choices.includes(minute) ? minute : (choices[0] ?? 0);
      applyClockMinutes(spec.hour, spec.minute, hour * 60 + keep);
    } else if (minuteAttr != null) {
      const prev = selectedClockMinutes(spec.hour, spec.minute);
      const hour = prev == null ? hours[0] : Math.floor(prev / 60);
      applyClockMinutes(spec.hour, spec.minute, hour * 60 + parseInt(minuteAttr, 10));
    }
    renderClockPicker(spec);
    if (typeof spec.onChange === 'function') spec.onChange();
  };
  picker.innerHTML = `
    <div class="book-clock is-wheel" role="group" aria-label="${escapeHtml(spec.label || 'Ώρα')}">
      ${bookWheelColumnHtml('Ώρα', hourBtns)}
      ${bookWheelColumnHtml('Λεπτά', minuteBtns)}
    </div>`;
  picker.querySelectorAll('.book-tick').forEach((btn) => {
    btn.addEventListener('click', () => pickTick(btn));
  });
  bindBookWheels(picker, pickTick);
  picker.querySelectorAll('.book-clock-col').forEach(centerClockColumn);
  if (hint) {
    let text = '';
    if (!dated && spec.emptyHint) text = spec.emptyHint;
    else if (spec.outside && !spec.anyTime) text = 'Φαίνονται και ώρες εκτός ωραρίου.';
    hint.textContent = text;
    hint.hidden = !text;
  }
  if (spec.hour === 'bookHour') {
    syncBookPastWarning();
    syncBookSaveState();
  }
}

function renderBookTimePicker(opts) {
  renderClockPicker(bookClock, opts);
}

function renderGroupSessionTimePicker(opts) {
  renderClockPicker(groupSessionClock, opts);
}

function renderRescheduleTimePicker(opts) {
  renderClockPicker(rescheduleClock, opts);
}

function renderBlockClocks() {
  renderClockPicker(blockStartClock);
  renderClockPicker(blockEndClock);
}

function renderReminderTimePicker(opts) {
  const eventWrap = document.getElementById('reminderEventClockWrap');
  const alertWrap = document.getElementById('reminderAlertClockWrap');
  if (eventWrap && !eventWrap.hidden) renderClockPicker(reminderEventClock, opts);
  if (alertWrap && !alertWrap.hidden) renderClockPicker(reminderAlertClock, opts);
}

function selectedReminderClockTime(hourId, minuteId) {
  const hour = document.getElementById(hourId)?.value;
  const minute = document.getElementById(minuteId)?.value;
  if (hour === '' || hour == null || minute === '' || minute == null) return '';
  return `${pad2(Number(hour))}:${pad2(Number(minute))}`;
}

function selectedReminderEventTime() {
  return selectedReminderClockTime('reminderEventHour', 'reminderEventMinute');
}

function selectedReminderAlertTime() {
  return selectedReminderClockTime('reminderAlertHour', 'reminderAlertMinute');
}

function setReminderClockValue(hourId, minuteId, raw) {
  const match = String(raw || '').match(/^(\d{1,2}):(\d{2})/);
  if (!match) {
    applyClockMinutes(hourId, minuteId, NaN);
    return;
  }
  applyClockMinutes(hourId, minuteId, Number(match[1]) * 60 + Number(match[2]));
}

function setReminderEventTimeValue(raw) {
  setReminderClockValue('reminderEventHour', 'reminderEventMinute', raw);
  syncReminderEventTimeBtn();
}

function setReminderAlertTimeValue(raw) {
  setReminderClockValue('reminderAlertHour', 'reminderAlertMinute', raw);
}

function clockToMinutes(raw) {
  const match = String(raw || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function stripReminderTitleTime(text) {
  return String(text || '').replace(/\s*--\s*στις\s*\d{1,2}:\d{2}\s*$/i, '').trim();
}

function reminderAlertBeforeMinsOf(item) {
  if (!item) return 0;
  if (item.reminder_alert_before_mins != null && item.reminder_alert_before_mins !== '') {
    const n = Number(item.reminder_alert_before_mins);
    if (Number.isFinite(n) && n >= 0) return Math.min(7 * 24 * 60, Math.floor(n));
  }
  const eventMins = clockToMinutes(String(item.start_time || '').slice(0, 5));
  const alertMins = clockToMinutes(String(item.reminder_alert_time || item.start_time || '').slice(0, 5));
  if (eventMins == null || alertMins == null) return 0;
  return Math.max(0, eventMins - alertMins);
}

function reminderAlertLabel(beforeMins) {
  const n = Math.max(0, Number(beforeMins) || 0);
  if (n === 0) return 'Την ώρα του συμβάντος';
  if (n === 60) return '1 ώρα πριν';
  if (n === 120) return '2 ώρες πριν';
  if (n === 1440) return '1 μέρα πριν';
  if (n % 1440 === 0) {
    const days = n / 1440;
    return days === 1 ? '1 μέρα πριν' : `${days} μέρες πριν`;
  }
  if (n % 60 === 0) {
    const hours = n / 60;
    return hours === 1 ? '1 ώρα πριν' : `${hours} ώρες πριν`;
  }
  return `${n} λεπτά πριν`;
}

function selectedReminderAlertBeforeMins() {
  const raw = document.getElementById('reminderAlertBeforeMins')?.value;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 60;
}

function setReminderAlertBeforeMins(mins, opts = {}) {
  const n = Math.max(0, Math.floor(Number(mins) || 0));
  const el = document.getElementById('reminderAlertBeforeMins');
  if (el) el.value = String(n);
  const summary = document.getElementById('reminderAlertSummary');
  if (summary) summary.textContent = reminderAlertLabel(n);
  document.querySelectorAll('#reminderAlertPresets .span-btn').forEach((btn) => {
    const key = btn.getAttribute('data-before');
    let on = false;
    if (key === 'custom') on = opts.custom === true || ![0, 60, 120, 1440].includes(n);
    else on = String(n) === String(key);
    btn.classList.toggle('is-on', on);
  });
  if (!opts.keepCustomOpen) {
    const wrap = document.getElementById('reminderAlertClockWrap');
    if (wrap && opts.custom !== true) wrap.hidden = true;
  }
}

function reminderDefaultTimeKey() {
  return `qb_reminder_default_time_${currentBusinessCode || 'x'}`;
}

function reminderDefaultTime() {
  try {
    const raw = String(localStorage.getItem(reminderDefaultTimeKey()) || '').slice(0, 5);
    if (/^\d{2}:\d{2}$/.test(raw)) return raw;
  } catch (err) {}
  return '';
}

function rememberReminderDefaultTime(time) {
  const raw = String(time || '').slice(0, 5);
  if (!/^\d{2}:\d{2}$/.test(raw)) return;
  try { localStorage.setItem(reminderDefaultTimeKey(), raw); } catch (err) {}
}

function syncReminderEventTimeBtn() {
  const btn = document.getElementById('reminderEventTimeBtn');
  const time = selectedReminderEventTime();
  if (btn) btn.textContent = time ? `Στις ${time}` : 'Διάλεξε ώρα';
}

function toggleReminderEventClock() {
  const wrap = document.getElementById('reminderEventClockWrap');
  if (!wrap) return;
  wrap.hidden = !wrap.hidden;
  if (!wrap.hidden) renderClockPicker(reminderEventClock, { outside: true });
}

function syncReminderAlertClockMax() {
  const eventMins = clockToMinutes(selectedReminderEventTime());
  reminderAlertClock.maxMinutes = eventMins == null ? undefined : eventMins;
}

function onReminderEventTimeChanged() {
  syncReminderEventTimeBtn();
  syncReminderAlertClockMax();
  const time = selectedReminderEventTime();
  if (time) rememberReminderDefaultTime(time);
  const before = selectedReminderAlertBeforeMins();
  const alertWrap = document.getElementById('reminderAlertClockWrap');
  if (![0, 60, 120, 1440].includes(before)) {
    const eventMins = clockToMinutes(selectedReminderEventTime());
    const alertMins = clockToMinutes(selectedReminderAlertTime());
    if (eventMins != null && alertMins != null && alertMins > eventMins) {
      setReminderAlertBeforeMins(60);
      if (alertWrap) alertWrap.hidden = true;
      showToast('Η ειδοποίηση πρέπει να είναι μέχρι την ώρα του συμβάντος.', true);
    } else if (eventMins != null && alertMins != null) {
      setReminderAlertBeforeMins(eventMins - alertMins, { custom: true, keepCustomOpen: true });
      if (alertWrap && !alertWrap.hidden) renderClockPicker(reminderAlertClock, { outside: true });
    }
  } else {
    setReminderAlertBeforeMins(before);
  }
}

function onReminderAlertClockPicked() {
  syncReminderAlertClockMax();
  const eventMins = clockToMinutes(selectedReminderEventTime());
  const alertMins = clockToMinutes(selectedReminderAlertTime());
  if (eventMins == null) {
    showToast('Πρώτα βάλε ώρα συμβάντος.', true);
    return;
  }
  if (alertMins == null) return;
  if (alertMins > eventMins) {
    setReminderAlertTimeValue(selectedReminderEventTime());
    setReminderAlertBeforeMins(0, { custom: true, keepCustomOpen: true });
    showToast('Η ειδοποίηση δεν μπορεί να είναι μετά το συμβάν.', true);
    renderClockPicker(reminderAlertClock, { outside: true });
    return;
  }
  setReminderAlertBeforeMins(eventMins - alertMins, { custom: true, keepCustomOpen: true });
}

function bindReminderAlertPresets() {
  const root = document.getElementById('reminderAlertPresets');
  if (!root || root.dataset.bound === '1') return;
  root.dataset.bound = '1';
  root.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-before]');
    if (!btn) return;
    const key = btn.getAttribute('data-before');
    if (key === 'custom') {
      const wrap = document.getElementById('reminderAlertClockWrap');
      if (!wrap) return;
      const eventTime = selectedReminderEventTime();
      if (!eventTime) {
        showToast('Πρώτα βάλε ώρα συμβάντος.', true);
        return;
      }
      wrap.hidden = false;
      const before = selectedReminderAlertBeforeMins();
      const eventMins = clockToMinutes(eventTime);
      const sameDayBefore = Math.min(before, eventMins == null ? 0 : eventMins);
      if (eventMins != null) {
        const alertMins = Math.max(0, eventMins - sameDayBefore);
        setReminderAlertTimeValue(`${pad2(Math.floor(alertMins / 60))}:${pad2(alertMins % 60)}`);
      }
      syncReminderAlertClockMax();
      setReminderAlertBeforeMins(sameDayBefore, { custom: true, keepCustomOpen: true });
      renderClockPicker(reminderAlertClock, { outside: true });
      return;
    }
    const wrap = document.getElementById('reminderAlertClockWrap');
    if (wrap) wrap.hidden = true;
    setReminderAlertBeforeMins(Number(key) || 0);
  });
}

function shopHourWindow() {
  const { hours } = shopSchedule();
  let min = 24 * 60;
  let max = 0;
  const collect = (shifts) => {
    (shifts || []).forEach((sh) => {
      min = Math.min(min, timeToMinutesLocal(sh.start));
      max = Math.max(max, timeToMinutesLocal(sh.end));
    });
  };
  if (Array.isArray(hours)) collect(hours);
  else Object.values(hours || {}).forEach(collect);
  if (max <= min) {
    min = 9 * 60;
    max = 21 * 60;
  }
  const start = Math.floor(min / 60) * 60;
  const end = Math.ceil(max / 60) * 60;
  const list = [];
  for (let t = start; t < end; t += 60) list.push(t);
  return { start, end, hours: list };
}

function hourOverlapsShift(dateStr, hourMins) {
  return shiftsForDate(dateStr).some((sh) => {
    const a = timeToMinutesLocal(sh.start);
    const b = timeToMinutesLocal(sh.end);
    return hourMins < b && hourMins + 60 > a;
  });
}

function middayGapsForDate(dateStr) {
  const range = calendarVisibleRange();
  const shifts = shiftsForDate(dateStr)
    .map((sh) => ({
      start: Math.max(timeToMinutesLocal(sh.start), range.start),
      end: Math.min(timeToMinutesLocal(sh.end), range.end)
    }))
    .filter((sh) => sh.end > sh.start)
    .sort((a, b) => a.start - b.start);
  const gaps = [];
  let cursor = range.start;
  shifts.forEach((sh) => {
    if (sh.start > cursor) gaps.push({ start: cursor, end: sh.start });
    if (sh.end > cursor) cursor = sh.end;
  });
  if (cursor < range.end) gaps.push({ start: cursor, end: range.end });
  return gaps.filter((gap) => gap.end - gap.start >= 15);
}

function timeHitsMiddayGap(dateStr, startMins, endMins) {
  return middayGapsForDate(dateStr).some((gap) => startMins < gap.end && endMins > gap.start);
}

/** Πάνω από τόσα ραντεβού/μέρα στο κινητό «Εβδ.» → σύνοψη αντί για όλα τα chips. */
const PHONE_WEEK_CHIP_MAX = 5;

function openPhoneWeekDay(dateStr) {
  if (!calendar || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return;
  calendar.changeView('timeGridDay', dateStr);
  syncCalendarControls();
  syncPhoneWeekBoard();
  schedulePaintCalendarToolbarTitle();
  scheduleFitTimedGrid({ forceReveal: true });
}

function syncPhoneWeekBoard() {
  const board = document.getElementById('phoneWeekBoard');
  if (!board || !calendar) return;
  const show = managerIsPhone() && calendar.view && calendar.view.type === 'listWeek';
  const harness = document.querySelector('#calendar .fc-view-harness');
  if (harness) harness.hidden = !show ? false : true;
  board.hidden = !show;
  if (!show) {
    board.innerHTML = '';
    return;
  }
  const weekStart = new Date(calendar.view.currentStart);
  const today = todayISO();
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const day = new Date(weekStart);
    day.setDate(weekStart.getDate() + i);
    const dateStr = `${day.getFullYear()}-${pad2(day.getMonth() + 1)}-${pad2(day.getDate())}`;
    const label = day.toLocaleDateString('el-GR', { weekday: 'short' }).replace('.', '');
    const outside = upcomingOutsideAppointments().some((item) => item.date === dateStr);
    const apts = rowsOnDate(dateStr)
      .filter((item) => item.start_time)
      .filter((item) => item.status !== 'REJECTED' && item.status !== 'CANCELLED' && item.status !== 'NO_SHOW')
      .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
    let aptHtml = '<span class="week-empty">—</span>';
    let dense = false;
    if (apts.length) {
      dense = apts.length > PHONE_WEEK_CHIP_MAX;
      if (dense) {
        const first = String(apts[0].start_time || '').slice(0, 5);
        const last = String(apts[apts.length - 1].start_time || '').slice(0, 5);
        const range = first && last ? ` · ${first}–${last}` : '';
        aptHtml = `<button type="button" class="week-day-summary" data-date="${escapeHtml(dateStr)}" title="Άνοιγμα ημέρας">${apts.length} ραντ.${escapeHtml(range)}</button>`;
      } else {
        aptHtml = apts.map((item) => {
          const time = String(item.start_time || '').slice(0, 5);
          const name = item.status === 'BLOCKED' ? 'Κλειστό' : (item.status === 'REMINDER' ? reminderTitle(item) : customerFirstName(item.customer_name));
          const ink = item.status === 'REMINDER' ? '#334155' : '#fff';
          return `<button type="button" class="week-chip" data-id="${escapeHtml(item.id)}" data-date="${escapeHtml(dateStr)}" style="background-color:${monthDotColor(item.status)};color:${ink}">${escapeHtml(name)} ${escapeHtml(time)}</button>`;
        }).join('');
      }
    }
    rows.push(`
      <div class="week-line${dateStr === today ? ' is-today' : ''}${dense ? ' is-dense' : ''}">
        <button type="button" class="week-line-label" data-date="${dateStr}">${outside ? '<span class="outside-mark">εκτός</span>' : ''}<span>${escapeHtml(label)}</span><strong>${day.getDate()}</strong></button>
        <div class="week-day-apts">${aptHtml}</div>
      </div>
    `);
  }
  board.innerHTML = rows.join('');
  board.querySelectorAll('.week-line').forEach((line) => {
    line.addEventListener('click', (event) => {
      if (calendarClickIgnored()) return;
      if (event.target.closest('.week-chip')) return;
      if (event.target.closest('.week-day-summary')) return;
      const btn = line.querySelector('.week-line-label');
      const dateStr = btn && btn.getAttribute('data-date');
      const [y, m, d] = String(dateStr || '').split('-').map(Number);
      if (!y || !m || !d) return;
      if (line.classList.contains('is-dense')) {
        openPhoneWeekDay(dateStr);
        return;
      }
      openSlotChoice({ date: new Date(y, m - 1, d, 12, 0, 0), view: { type: 'dayGridWeek' } });
    });
  });
  board.querySelectorAll('.week-day-summary').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (calendarClickIgnored()) return;
      openPhoneWeekDay(btn.getAttribute('data-date'));
    });
  });
  board.querySelectorAll('.week-chip').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (calendarClickIgnored()) return;
      const found = (allAppointments || []).find((a) => a.id === btn.getAttribute('data-id'));
      if (found) openAppointmentDetails(Object.assign({}, found, { occurrence_date: btn.getAttribute('data-date') || found.date }));
    });
  });
}

function isOutsideHoursAppointment(item) {
  if (!item || !item.date || !item.start_time) return false;
  if (item.status === 'REJECTED' || item.status === 'CANCELLED' || item.status === 'NO_SHOW' || item.status === 'BLOCKED' || item.status === 'REMINDER') return false;
  return !timeWithinWorkingHours(item.date, String(item.start_time).slice(0, 5));
}

function upcomingOutsideAppointments() {
  return (allAppointments || []).filter((item) => isOutsideHoursAppointment(item) && !isPastAppointment(item));
}

/** Ημερομηνίες της τρέχουσας προβολής ημερολογίου (ISO), χωρίς εξάρτηση από Date vs activeStart. */
function isoDatesInCalendarView() {
  const view = calendar && calendar.view;
  if (!view || !view.activeStart || !view.activeEnd) return null;
  const out = new Set();
  const cur = new Date(view.activeStart.getFullYear(), view.activeStart.getMonth(), view.activeStart.getDate());
  const end = new Date(view.activeEnd.getFullYear(), view.activeEnd.getMonth(), view.activeEnd.getDate());
  while (cur < end) {
    out.add(`${cur.getFullYear()}-${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`);
    cur.setDate(cur.getDate() + 1);
  }
  return out.size ? out : null;
}

function calendarVisibleRange() {
  const base = shopHourWindow();
  let min = base.start;
  let max = base.end;
  const dates = isoDatesInCalendarView();
  const expand = (item, dateStr) => {
    if (!item || !dateStr || dateStr === 'unscheduled') return;
    if (dates && !dates.has(dateStr)) return;
    if (!item.start_time) return;
    if (item.status === 'REJECTED' || item.status === 'CANCELLED' || item.status === 'NO_SHOW') return;
    if (isUnscheduled(item) || waitlistNeedsTime(item)) return;
    const s = timeToMinutesLocal(item.start_time);
    let e = item.end_time ? timeToMinutesLocal(item.end_time) : s + (Number(item.duration) || 60);
    if (!(e > s)) e = s + Math.max(15, Number(item.duration) || 60);
    if (s < min) min = s;
    if (e > max) max = e;
  };
  (allAppointments || []).forEach((item) => {
    if (!item) return;
    if (item.status === 'REMINDER') {
      reminderDates(item).forEach((day) => expand(item, day));
      return;
    }
    expand(item, item.date);
  });
  min = Math.max(0, Math.floor(min / 60) * 60);
  max = Math.min(24 * 60, Math.ceil(max / 60) * 60);
  if (max <= min) max = Math.min(24 * 60, min + 60);
  return { start: min, end: max };
}

function calendarSlotBounds() {
  const { start, end } = calendarVisibleRange();
  return {
    slotMinTime: `${pad2(Math.floor(start / 60))}:${pad2(start % 60)}:00`,
    slotMaxTime: `${pad2(Math.floor(end / 60))}:${pad2(end % 60)}:00`
  };
}

function dayHeaderHasOutside(date) {
  if (!date) return false;
  const dateStr = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  return upcomingOutsideAppointments().some((item) => item.date === dateStr);
}

function paintMiddayGaps() {
  const root = document.getElementById('calendar');
  if (!root) return;
  root.querySelectorAll('.midday-gap').forEach((el) => el.remove());
  const view = calendar && calendar.view;
  if (!view || (view.type !== 'timeGridWeek' && view.type !== 'timeGridDay')) return;
  const range = calendarVisibleRange();
  const span = Math.max(1, range.end - range.start);
  root.querySelectorAll('.fc-timegrid-col[data-date]').forEach((col) => {
    const frame = col.querySelector('.fc-timegrid-col-frame');
    if (!frame) return;
    middayGapsForDate(col.getAttribute('data-date')).forEach((gap) => {
      const band = document.createElement('div');
      band.className = 'midday-gap';
      band.style.top = `${((gap.start - range.start) / span) * 100}%`;
      band.style.height = `${((gap.end - gap.start) / span) * 100}%`;
      frame.appendChild(band);
    });
  });
}

function paintOutsideDayMarks() {
  document.querySelectorAll('#calendar .fc-daygrid-day').forEach((cell) => {
    const date = cell.getAttribute('data-date');
    const has = !!date && upcomingOutsideAppointments().some((item) => item.date === date);
    cell.classList.toggle('has-outside', has);
    const num = cell.querySelector('.fc-daygrid-day-number');
    if (!num) return;
    const mark = num.querySelector('.outside-mark');
    if (has && !mark) {
      const badge = document.createElement('span');
      badge.className = 'outside-mark';
      badge.textContent = 'εκτός';
      num.appendChild(badge);
    } else if (!has && mark) {
      mark.remove();
    }
  });
}

let slotBoundsLock = false;
function applyVisibleSlotBounds() {
  if (!calendar || slotBoundsLock) return;
  const bounds = calendarSlotBounds();
  if (calendar.getOption('slotMinTime') === bounds.slotMinTime && calendar.getOption('slotMaxTime') === bounds.slotMaxTime) return;
  slotBoundsLock = true;
  calendar.setOption('slotMinTime', bounds.slotMinTime);
  calendar.setOption('slotMaxTime', bounds.slotMaxTime);
  slotBoundsLock = false;
}

function applyBlockEndMinutes(mins) {
  setSelectValue('blockEndHour', pad2(Math.floor(mins / 60)));
  setSelectValue('blockEndMin', pad2(mins % 60));
}

// [SECTION: JS-CALENDAR]
function managerIsPhone() {
  return window.matchMedia('(max-width: 760px)').matches;
}

function isPhoneDayGrid(viewType) {
  return managerIsPhone() && (viewType === 'dayGridMonth' || viewType === 'dayGridWeek');
}

function calendarToolbar() {
  // Βέλη στα άκρα· προβολές/Σήμερα στη μπάρα .calendar-controls (έξω από το grid).
  return { left: 'prev', center: 'title', right: 'next' };
}

function syncCalendarControls() {
  const bar = document.getElementById('calendarControls');
  if (!bar) return;
  const phone = managerIsPhone();
  const viewType = calendar && calendar.view ? calendar.view.type : '';
  bar.querySelectorAll('[data-cal-desk]').forEach((el) => { el.hidden = phone; });
  bar.querySelectorAll('[data-cal-phone]').forEach((el) => { el.hidden = !phone; });
  bar.querySelectorAll('[data-cal-view]').forEach((btn) => {
    const view = btn.getAttribute('data-cal-view');
    btn.classList.toggle('is-on', !!view && view === viewType);
  });
}

function calendarDayTitle(date) {
  if (!date) return '';
  const weekday = date.toLocaleDateString('el-GR', { weekday: 'long' });
  const month = date.toLocaleDateString('el-GR', { month: 'long' });
  // Χωρίς έτος / κόμματα — μόνο «Τρίτη 15 Δεκεμβρίου».
  return `${weekday} ${date.getDate()} ${month}`;
}

/** Τίτλοι toolbar: ημέρα = «Τρίτη 15 Δεκεμβρίου» · εβδομάδα = «7 – 13 Δεκεμβρίου 2026». */
function paintCalendarToolbarTitle() {
  if (!calendar || !calendar.view) return;
  const el = document.querySelector('#calendar .fc-toolbar-title');
  if (!el) return;
  const type = calendar.view.type;
  const start = calendar.view.currentStart || calendar.view.activeStart;
  if (!start) return;

  let title = '';
  if (type === 'timeGridDay') {
    title = calendarDayTitle(start);
  } else if (type === 'dayGridMonth') {
    title = start.toLocaleDateString('el-GR', { month: 'long', year: 'numeric' });
  } else if (type === 'timeGridWeek' || type === 'listWeek' || type === 'dayGridWeek') {
    const endExclusive = calendar.view.currentEnd || calendar.view.activeEnd;
    if (!endExclusive) return;
    const end = new Date(endExclusive.getTime() - 12 * 60 * 60 * 1000);
    const d1 = start.getDate();
    const d2 = end.getDate();
    const m1 = start.toLocaleDateString('el-GR', { month: 'long' });
    const m2 = end.toLocaleDateString('el-GR', { month: 'long' });
    const y1 = start.getFullYear();
    const y2 = end.getFullYear();
    if (y1 === y2 && m1 === m2) title = `${d1} – ${d2} ${m1} ${y1}`;
    else if (y1 === y2) title = `${d1} ${m1} – ${d2} ${m2} ${y1}`;
    else title = `${d1} ${m1} ${y1} – ${d2} ${m2} ${y2}`;
  } else {
    return;
  }
  if (el.textContent !== title) el.textContent = title;
}

function schedulePaintCalendarToolbarTitle() {
  paintCalendarToolbarTitle();
  requestAnimationFrame(() => {
    paintCalendarToolbarTitle();
    requestAnimationFrame(() => paintCalendarToolbarTitle());
  });
  // Το FC ξαναγράφει τον τίτλο μετά το updateSize — ξαναβάλε το σύντομο.
  window.setTimeout(paintCalendarToolbarTitle, 0);
  window.setTimeout(paintCalendarToolbarTitle, 60);
}

/** Κλικ «Σήμερα»: τονισμός στήλης + scroll ώστε να φαίνεται το πρόγραμμα. */
function focusCalendarToday() {
  const todayBtn = document.querySelector('#calendarControls [data-cal-action="today"]');
  if (todayBtn) {
    todayBtn.classList.remove('is-today-flash');
    void todayBtn.offsetWidth;
    todayBtn.classList.add('is-today-flash');
    window.setTimeout(() => todayBtn.classList.remove('is-today-flash'), 950);
  }
  const root = document.getElementById('calendar');
  if (root) {
    root.classList.remove('is-today-pulse');
    void root.offsetWidth;
    root.classList.add('is-today-pulse');
    window.setTimeout(() => root.classList.remove('is-today-pulse'), 1100);
  }
  scheduleFitTimedGrid({ forceReveal: true });
  try {
    if (calendar && typeof calendar.scrollToTime === 'function') {
      calendar.scrollToTime(calendarScrollTime());
    }
  } catch (err) {}
  window.setTimeout(() => {
    const board = document.getElementById('phoneWeekBoard');
    const todayLine = board && !board.hidden ? board.querySelector('.week-line.is-today') : null;
    if (todayLine) {
      todayLine.classList.remove('is-today-pulse');
      void todayLine.offsetWidth;
      todayLine.classList.add('is-today-pulse');
      todayLine.scrollIntoView({ block: 'center', behavior: 'smooth' });
      window.setTimeout(() => todayLine.classList.remove('is-today-pulse'), 1100);
      return;
    }
    // Desktop εβδομάδα: φέρε τη στήλη σήμερα στο οπτικό πεδίο αν χρειάζεται.
    const todayCol = root && root.querySelector('.fc-timegrid-col.fc-day-today, .fc-daygrid-day.fc-day-today');
    if (todayCol) {
      todayCol.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  }, 80);
}

function bindCalendarControls() {
  const bar = document.getElementById('calendarControls');
  if (!bar || bar.dataset.bound === '1') return;
  bar.dataset.bound = '1';
  bar.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cal-action], [data-cal-view]');
    if (!btn || !calendar) return;
    const action = btn.getAttribute('data-cal-action');
    if (action === 'today') {
      calendar.today();
      syncCalendarControls();
      syncPhoneWeekBoard();
      focusCalendarToday();
      return;
    }
    const view = btn.getAttribute('data-cal-view');
    if (view) {
      calendar.changeView(view);
      syncCalendarControls();
      schedulePaintCalendarToolbarTitle();
      // Μετά την αλλαγή προβολής: φέρε την κάρτα στο οπτικό πεδίο και χώρε ολόκληρο το ωράριο.
      // Εβδομάδα: force scroll μετά το layout (το ύψος μεγαλώνει αργότερα).
      const weekish = view === 'timeGridWeek' || view === 'listWeek' || view === 'dayGridWeek';
      scheduleFitTimedGrid({ forceReveal: weekish || view === 'timeGridDay' });
    }
  });
}

function calendarButtonText() {
  return managerIsPhone()
    ? { today: 'Σήμερα', month: 'Μήνας', week: 'Εβδ.', day: 'Ημέρα', list: 'Εβδ.' }
    : { today: 'Σήμερα', month: 'Μήνας', week: 'Εβδομάδα', day: 'Ημέρα' };
}

function calendarScrollTime() {
  const win = calendarVisibleRange();
  const n = new Date();
  let minutes = (n.getHours() - 1) * 60;
  minutes = Math.max(win.start, Math.min(minutes, Math.max(win.start, win.end - 60)));
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}:00`;
}

function calendarPhoneHeight() {
  return Math.round(Math.max(440, Math.min(window.innerHeight * 0.7, 640)));
}

function timedGridViewportHeight() {
  const root = document.getElementById('calendar');
  const bottomPad = managerIsPhone() ? 100 : 28;
  if (!root) return Math.round(Math.max(320, window.innerHeight - bottomPad - 120));
  const rect = root.getBoundingClientRect();
  const top = Math.max(0, Math.min(rect.top, window.innerHeight * 0.45));
  return Math.round(Math.max(280, window.innerHeight - top - bottomPad));
}

function calendarHeight() {
  const viewType = calendar && calendar.view && calendar.view.type;
  // Desktop ημέρα/εβδομάδα: φυσικό ύψος (όχι συμπίεση). Κινητό ημέρα: χώρα στο viewport.
  if (viewType === 'timeGridDay') {
    return managerIsPhone() ? timedGridViewportHeight() : 'auto';
  }
  if (!managerIsPhone()) return 'auto';
  if (viewType === 'dayGridMonth' || viewType === 'dayGridWeek' || viewType === 'listWeek' || viewType === 'timeGridWeek') {
    return 'auto';
  }
  return calendarPhoneHeight();
}

function calendarSlotMinutes() {
  const raw = calendar && calendar.getOption('slotDuration');
  if (raw && typeof raw === 'object') {
    const mins = (Number(raw.days) || 0) * 24 * 60
      + (Number(raw.hours) || 0) * 60
      + (Number(raw.minutes) || 0)
      + Math.round((Number(raw.milliseconds) || 0) / 60000);
    if (mins > 0) return mins;
  }
  const parts = String(raw || '00:30:00').split(':').map(Number);
  const mins = (parts[0] || 0) * 60 + (parts[1] || 0);
  return mins > 0 ? mins : 30;
}

function syncAllDaySlotVisibility() {
  if (!calendar || !calendar.view) return;
  const type = calendar.view.type;
  if (type !== 'timeGridDay' && type !== 'timeGridWeek') return;
  const start = calendar.view.activeStart;
  const end = calendar.view.activeEnd;
  const hasQueue = calendar.getEvents().some((ev) => {
    if (!ev.allDay) return false;
    const at = ev.start;
    if (!at) return false;
    if (start && at < start) return false;
    if (end && at >= end) return false;
    return true;
  });
  if (calendar.getOption('allDaySlot') === hasQueue) return;
  calendar.setOption('allDaySlot', hasQueue);
}

let timedGridFitTimer = 0;

function scheduleFitTimedGrid(opts) {
  const forceReveal = !!(opts && opts.forceReveal);
  clearTimeout(timedGridFitTimer);
  timedGridFitTimer = window.setTimeout(() => {
    fitTimedGridToViewport();
    revealCalendarBoard({ force: forceReveal });
    requestAnimationFrame(() => {
      fitTimedGridToViewport();
      revealCalendarBoard({ force: forceReveal });
      requestAnimationFrame(() => {
        fitTimedGridToViewport();
        revealCalendarBoard({ force: forceReveal });
      });
    });
  }, 40);
}

function revealCalendarBoard(opts) {
  const card = document.getElementById('tourCalendar') || document.getElementById('calendar');
  if (!card) return;
  const force = !!(opts && opts.force);
  const rect = card.getBoundingClientRect();
  // force: μετά από κλικ Εβδομάδα/Ημέρα — φέρε την κάρτα στην κορυφή αφού μεγαλώσει το layout.
  if (force || rect.top < 12 || rect.bottom > window.innerHeight - 12) {
    card.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
}

/** Desktop ημέρα/εβδομάδα: χωρίς συμπίεση. Κινητό ημέρα: χώρα ολόκληρο το ωράριο στο viewport. */
function fitTimedGridToViewport() {
  const root = document.getElementById('calendar');
  if (!root || !calendar || !calendar.view) return;
  const type = calendar.view.type;
  if ((type === 'timeGridWeek' || type === 'timeGridDay') && !managerIsPhone()) {
    root.style.removeProperty('--timed-slot-h');
    root.style.removeProperty('--day-slot-h');
    if (calendar.getOption('height') !== 'auto') calendar.setOption('height', 'auto');
    calendar.updateSize();
    schedulePaintCalendarToolbarTitle();
    return;
  }
  if (type !== 'timeGridDay') {
    root.style.removeProperty('--timed-slot-h');
    root.style.removeProperty('--day-slot-h');
    return;
  }
  const bounds = calendarSlotBounds();
  const span = Math.max(
    calendarSlotMinutes(),
    timeToMinutesLocal(bounds.slotMaxTime) - timeToMinutesLocal(bounds.slotMinTime)
  );
  const slots = Math.max(1, Math.round(span / calendarSlotMinutes()));
  const nextHeight = timedGridViewportHeight();
  if (calendar.getOption('height') !== nextHeight) {
    calendar.setOption('height', nextHeight);
  }
  const toolbar = root.querySelector('.fc-header-toolbar');
  const dayHead = root.querySelector('.fc-scrollgrid-section-header');
  const allDay = root.querySelector('.fc-daygrid-body');
  const chrome = (toolbar ? toolbar.offsetHeight : 44)
    + (dayHead && getComputedStyle(dayHead).display !== 'none' ? dayHead.offsetHeight : 0)
    + (allDay ? allDay.offsetHeight : 0);
  const available = Math.max(160, nextHeight - chrome - 8);
  const px = Math.max(14, Math.min(28, Math.floor(available / slots)));
  const next = `${px}px`;
  if (root.style.getPropertyValue('--timed-slot-h') !== next) {
    root.style.setProperty('--timed-slot-h', next);
    root.style.setProperty('--day-slot-h', next);
  }
  try {
    const scrollers = root.querySelectorAll('.fc-timegrid-body .fc-scroller, .fc-scroller-liquid-absolute');
    scrollers.forEach((el) => { el.scrollTop = 0; });
  } catch (err) {}
  calendar.updateSize();
  schedulePaintCalendarToolbarTitle();
}

function fitDaySlotHeight() {
  fitTimedGridToViewport();
}

function applyCalendarLayout() {
  if (!calendar) return;
  const phone = managerIsPhone();
  calendar.setOption('headerToolbar', calendarToolbar());
  calendar.setOption('buttonText', calendarButtonText());
  calendar.setOption('height', calendarHeight());
  calendar.setOption('expandRows', !phone);
  fitDaySlotHeight();
  // Ώρα φαίνεται από τη θέση στη στήλη· ξεχωριστό fc-event-time τρώει χώρο και κόβει όνομα/τίτλο.
  calendar.setOption('displayEventTime', false);
  const views = calendar.getOption('views') || {};
  calendar.setOption('views', Object.assign({}, views, {
    timeGridWeek: Object.assign({}, views.timeGridWeek, {
      titleFormat: { year: 'numeric', month: 'long', day: 'numeric' },
      displayEventTime: false
    }),
    timeGridDay: Object.assign({}, views.timeGridDay, {
      titleFormat: { weekday: 'long', day: 'numeric', month: 'long' },
      dayHeaderFormat: { weekday: 'short', day: 'numeric' },
      displayEventTime: false
    }),
    dayGridMonth: Object.assign({}, views.dayGridMonth, {
      titleFormat: { month: 'long', year: 'numeric' },
      displayEventTime: false,
      dayMaxEventRows: phone ? false : 4
    }),
    listWeek: Object.assign({}, views.listWeek, {
      buttonText: 'Εβδ.',
      titleFormat: { year: 'numeric', month: 'long', day: 'numeric' },
      displayEventTime: false
    })
  }));
  if (phone && (calendar.view.type === 'timeGridWeek' || calendar.view.type === 'dayGridWeek')) {
    calendar.changeView('listWeek');
  }
  if (!phone && calendar.view.type === 'listWeek') {
    calendar.changeView('timeGridWeek');
  }
  bindCalendarControls();
  syncCalendarControls();
  applyCalendarEventTitles();
  schedulePaintCalendarToolbarTitle();
  paintMonthDayCounts();
  syncPhoneWeekBoard();
}

function customerFirstName(name) {
  const raw = String(name || '').trim();
  if (!raw) return 'Χωρίς όνομα';
  return raw.split(/\s+/)[0];
}

function isCompactCalView(viewType) {
  return viewType === 'timeGridWeek' || viewType === 'dayGridWeek' || viewType === 'dayGridMonth';
}

function blockedLabel(item) {
  const reason = String((item && item.notes) || '').trim();
  if (reason && reason !== 'Μη διαθέσιμο') return reason;
  return 'Κλειδωμένες ώρες';
}

function calendarEventTitle(item, viewType) {
  const dayGrid = viewType === 'dayGridMonth' || viewType === 'dayGridWeek';
  const timedWeek = viewType === 'timeGridWeek';
  const timedDay = viewType === 'timeGridDay';
  const time = item && item.start_time ? String(item.start_time).slice(0, 5) : '';

  if (item && item.status === 'REMINDER') {
    const text = reminderTitle(item);
    // list / month / week-grid: ώρα μέσα στον τίτλο. timeGrid: μόνο κείμενο (ώρα = θέση).
    if (viewType === 'listWeek' || dayGrid) return time ? `${time} ${text}` : text;
    return text;
  }
  if (item && item.status === 'BLOCKED') {
    const label = blockedLabel(item);
    if (viewType === 'listWeek' && time) return `${time} ${label}`;
    if (dayGrid && time) return `${time} ${label}`;
    return label;
  }

  const compactName = customerFirstName(item && item.customer_name);
  const fullName = String((item && item.customer_name) || '').trim() || 'Χωρίς όνομα';
  if (viewType === 'listWeek') {
    if (waitlistNeedsTime(item)) return `Ουρά · ${compactName}`;
    return time ? `${time} ${compactName}` : compactName;
  }
  if (dayGrid) {
    if (waitlistNeedsTime(item)) return time ? `${time} Ουρά` : `Ουρά · ${compactName}`;
    return time ? `${time} ${compactName}` : compactName;
  }
  // timeGridWeek: όσο πιο κοντός τίτλος, ώστε να φαίνεται το όνομα στη στενή στήλη.
  if (timedWeek) {
    if (waitlistNeedsTime(item)) return `Ουρά · ${compactName}`;
    return compactName;
  }
  // timeGridDay: περισσότερο χώρος — πλήρες όνομα · υπηρεσία.
  if (timedDay) {
    if (waitlistNeedsTime(item)) return `Ουρά · ${fullName}`;
    const service = String((item && item.service_name) || '').trim();
    return service ? `${fullName} · ${service}` : fullName;
  }
  if (waitlistNeedsTime(item)) return `Ουρά · ${fullName}`;
  const service = String((item && item.service_name) || '').trim();
  return service ? `${fullName} · ${service}` : fullName;
}

function applyCalendarEventTitles() {
  if (!calendar) return;
  const viewType = calendar.view && calendar.view.type;
  calendar.getEvents().forEach(ev => {
    const item = ev.extendedProps || {};
    ev.setProp('title', calendarEventTitle(item, viewType));
  });
}

let calendarTouch = null;
let calendarIgnoreClickUntil = 0;

function markCalendarGestureIgnore(ms = 1000) {
  calendarIgnoreClickUntil = Math.max(calendarIgnoreClickUntil, Date.now() + ms);
}

function bindCalendarSwipe(calendarEl) {
  // Pinch/zoom = multi-touch· χωρίς ignore ανοίγει ραντεβού από ghost click και «κολλάει» το zoom.
  const noteMultiTouch = (event) => {
    if (!managerIsPhone()) return false;
    if (event.touches && event.touches.length > 1) {
      calendarTouch = null;
      markCalendarGestureIgnore(1100);
      return true;
    }
    return false;
  };

  calendarEl.addEventListener('touchstart', (event) => {
    if (noteMultiTouch(event)) return;
    if (!managerIsPhone() || !event.touches || event.touches.length !== 1) {
      calendarTouch = null;
      return;
    }
    const touch = event.touches[0];
    calendarTouch = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });

  calendarEl.addEventListener('touchmove', (event) => {
    noteMultiTouch(event);
  }, { passive: true });

  calendarEl.addEventListener('touchend', (event) => {
    if (noteMultiTouch(event)) return;
    // Ένα δάχτυλο σηκώθηκε αλλά μένει ακόμα άλλο → συνέχεια pinch.
    if (event.touches && event.touches.length > 0) {
      calendarTouch = null;
      markCalendarGestureIgnore(1100);
      return;
    }
    if (calendarClickIgnored()) {
      calendarTouch = null;
      return;
    }
    const start = calendarTouch;
    calendarTouch = null;
    if (!start || !calendar || !managerIsPhone()) return;
    const touch = event.changedTouches && event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy)) return;
    markCalendarGestureIgnore(500);
    if (dx < 0) calendar.next();
    else calendar.prev();
  }, { passive: true });

  calendarEl.addEventListener('touchcancel', () => {
    calendarTouch = null;
  }, { passive: true });
}

function calendarClickIgnored() {
  return Date.now() < calendarIgnoreClickUntil;
}

function initCalendar() {
  const calendarEl = document.getElementById('calendar');
  const phone = managerIsPhone();
  const bounds = calendarSlotBounds();
  calendar = new FullCalendar.Calendar(calendarEl, {
    initialView: phone ? 'listWeek' : 'timeGridWeek',
    height: phone ? calendarPhoneHeight() : 'auto',
    expandRows: !phone,
    nowIndicator: true,
    locale: 'el',
    firstDay: 1,
    fixedWeekCount: false,
    navLinks: false,
    allDayText: 'Ουρά',
    displayEventTime: false,
    moreLinkText: (n) => `+${n}`,
    moreLinkClick: (arg) => {
      openSlotChoice({ date: arg.date, view: { type: arg.view.type } });
    },
    eventShortHeight: 16,
    eventMinHeight: 22,
    slotEventOverlap: false,
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    slotMinTime: bounds.slotMinTime,
    slotMaxTime: bounds.slotMaxTime,
    scrollTime: calendarScrollTime(),
    stickyHeaderDates: true,
    // Στο κινητό το drag συγκρούεται με pinch/zoom και ανοίγει κατά λάθος λεπτομέρειες.
    editable: !phone,
    eventStartEditable: !phone,
    eventDurationEditable: false,
    eventLongPressDelay: 650,
    selectLongPressDelay: 650,
    eventAllow: (dropInfo, dragged) => {
      if (accountPaused()) return false;
      const s = dragged && dragged.extendedProps && dragged.extendedProps.status;
      return s === 'PENDING' || s === 'WAITLIST';
    },
    eventDrop: (info) => {
      const props = info.event.extendedProps || {};
      const status = props.status;
      if (status !== 'PENDING' && status !== 'WAITLIST') {
        info.revert();
        return;
      }
      const start = info.event.start;
      if (!start) {
        info.revert();
        return;
      }
      pendingCalendarRevert = () => info.revert();
      const date = `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`;
      const time = `${pad2(start.getHours())}:${pad2(start.getMinutes())}`;
      const item = Object.assign({}, props, {
        id: info.event.id || props.id,
        date,
        start_time: time
      });
      openAppointmentDetails(item);
      document.getElementById('rescheduleDate').value = date;
      setRescheduleTimeValue(time);
      const immediateBox = document.getElementById('rescheduleImmediate');
      if (immediateBox) immediateBox.checked = false;
      setRescheduleEditorUi(true);
      showToast('Νέο slot από drag — πρότεινε τη νέα ώρα ή κλείσε για αναίρεση.');
    },
    dayHeaderContent: (arg) => {
      const type = arg.view && arg.view.type;
      const timed = type === 'timeGridWeek' || type === 'timeGridDay' || type === 'listWeek';
      if (!timed || !dayHeaderHasOutside(arg.date)) return arg.text;
      return { html: `${arg.text}<span class="outside-mark">εκτός</span>` };
    },
    dayHeaderDidMount: (arg) => {
      const type = arg.view && arg.view.type;
      if (type !== 'timeGridWeek' && type !== 'dayGridWeek' && type !== 'listWeek') return;
      if (!arg.date) return;
      arg.el.classList.add('is-day-action');
      arg.el.addEventListener('click', (event) => {
        if (calendarClickIgnored()) return;
        if (event.target.closest('.fc-event')) return;
        openSlotChoice({ date: arg.date, view: { type: 'dayGridWeek' } });
      });
    },
    headerToolbar: calendarToolbar(),
    buttonText: calendarButtonText(),
    views: {
      timeGridWeek: {
        titleFormat: { year: 'numeric', month: 'long', day: 'numeric' },
        displayEventTime: false
      },
      timeGridDay: {
        // Το πραγματικό κείμενο το βάζει schedulePaintCalendarToolbarTitle («Τρίτη 15 Δεκεμβρίου»).
        titleFormat: { weekday: 'long', day: 'numeric', month: 'long' },
        dayHeaderFormat: { weekday: 'short', day: 'numeric' },
        displayEventTime: false,
        eventMinHeight: 28,
        eventShortHeight: 18
      },
      dayGridWeek: {
        titleFormat: { month: 'long', year: 'numeric' },
        dayHeaderFormat: { weekday: 'short', day: 'numeric' },
        displayEventTime: false,
        dayMaxEventRows: 8
      },
      dayGridMonth: {
        titleFormat: { month: 'long', year: 'numeric' },
        displayEventTime: false,
        dayMaxEventRows: phone ? false : 4
      },
      listWeek: {
        buttonText: 'Εβδ.',
        titleFormat: { year: 'numeric', month: 'long', day: 'numeric' },
        displayEventTime: false,
        listDayFormat: { weekday: 'short', day: 'numeric' },
        listDaySideFormat: false,
        noEventsContent: 'Δεν υπάρχουν ραντεβού αυτή την εβδομάδα.'
      }
    },
    eventClassNames: () => [],
    eventClick: info => {
      if (calendarClickIgnored()) return;
      const props = info.event.extendedProps || {};
      const item = Object.assign({}, props, {
        id: props.id || info.event.id
      });
      openAppointmentDetails(item);
    },
    dateClick: info => {
      if (calendarClickIgnored()) return;
      openSlotChoice(info);
    },
    datesSet: () => {
      if (!calendar) return;
      const type = calendar.view && calendar.view.type;
      if (type === 'timeGridDay' || (type === 'timeGridWeek' && managerIsPhone())) {
        scheduleFitTimedGrid();
      } else if (type === 'timeGridWeek') {
        // Desktop εβδομάδα: φυσικό ύψος, μόνο καθάρισμα συμπίεσης.
        fitTimedGridToViewport();
      } else {
        const nextHeight = calendarHeight();
        if (calendar.getOption('height') !== nextHeight) {
          calendar.setOption('height', nextHeight);
        }
        const root = document.getElementById('calendar');
        if (root) {
          root.style.removeProperty('--timed-slot-h');
          root.style.removeProperty('--day-slot-h');
        }
      }
      applyVisibleSlotBounds();
      syncAllDaySlotVisibility();
      paintMonthDayCounts();
      paintOutsideDayMarks();
      paintMiddayGaps();
      applyCalendarEventTitles();
      schedulePaintCalendarToolbarTitle();
      syncPhoneWeekBoard();
      syncCalendarControls();
    },
    eventsSet: () => {
      syncAllDaySlotVisibility();
    },
    windowResize: applyCalendarLayout
  });
  calendar.render();
  bindCalendarControls();
  syncCalendarControls();
  bindCalendarSwipe(calendarEl);
  const weekBoard = document.getElementById('phoneWeekBoard');
  if (weekBoard) bindCalendarSwipe(weekBoard);
}

function expandManagerGroupSessions(from, to) {
  const groups = (currentTenantData && currentTenantData.groups) || {};
  if (!groupsUnlockedOn() || !groups.enabled) return [];
  // Ημερολόγιο: και ανενεργά μέχρι until (ώστε να φαίνονται κρατήσεις/πρόγραμμα)
  const classes = Array.isArray(groups.classes) ? groups.classes.slice() : [];
  if (!classes.length || !from || !to) return [];
  const out = [];
  const addDays = (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  };
  const weekdayOf = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  };
  const endOf = (time, duration) => {
    const m = String(time || '').match(/^(\d{1,2}):(\d{2})/);
    if (!m) return time;
    const total = Number(m[1]) * 60 + Number(m[2]) + (duration || 60);
    if (total >= 24 * 60) return '23:59';
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };
  const capacityOn = (cls, date) => {
    const cap = Math.min(200, Math.max(1, parseInt(cls.capacity, 10) || 10));
    const fromDay = String(cls.capacity_effective_from || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(fromDay) && date < fromDay) {
      const prior = parseInt(cls.capacity_before, 10);
      if (Number.isFinite(prior) && prior >= 1) return Math.min(200, prior);
    }
    return cap;
  };
  const allows = (cls, date) => {
    const skips = Array.isArray(cls.skip_dates) ? cls.skip_dates : [];
    if (skips.includes(date)) return false;
    const until = String(cls.until || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(until) && date > until) return false;
    return true;
  };
  for (const cls of classes) {
    if (cls.repeat === 'once' && cls.once && cls.once.date >= from && cls.once.date <= to && allows(cls, cls.once.date)) {
      out.push({
        class_id: cls.id,
        name: cls.name,
        color: cls.color || '#e11d48',
        capacity: capacityOn(cls, cls.once.date),
        duration: cls.duration || 60,
        date: cls.once.date,
        time: String(cls.once.time || '').slice(0, 5),
        end_time: endOf(cls.once.time, cls.duration || 60),
        session_key: `${cls.id}|${cls.once.date}|${String(cls.once.time || '').slice(0, 5)}`,
        active: cls.active !== false
      });
      continue;
    }
    if (cls.repeat === 'once') continue;
    let cursor = from;
    while (cursor <= to) {
      if (allows(cls, cursor)) {
        const wd = weekdayOf(cursor);
        for (const slot of cls.slots || []) {
          if (Number(slot.weekday) !== wd) continue;
          const time = String(slot.time || '').slice(0, 5);
          out.push({
            class_id: cls.id,
            name: cls.name,
            color: cls.color || '#e11d48',
            capacity: capacityOn(cls, cursor),
            duration: cls.duration || 60,
            date: cursor,
            time,
            end_time: endOf(time, cls.duration || 60),
            session_key: `${cls.id}|${cursor}|${time}`,
            active: cls.active !== false
          });
        }
      }
      cursor = addDays(cursor, 1);
    }
  }
  return out;
}

function groupSeatsForSession(sessionKey) {
  return (allAppointments || []).filter((item) =>
    item
    && item.group_session_key === sessionKey
    && ['BOOKED', 'PENDING', 'CONFIRMED'].includes(item.status)
    && String(item.hold_status || '') !== 'seat_hold'
    && String(item.customer_name || '') !== '__soft_hold__'
  );
}

async function applyAppointmentsData(list, opts = {}) {
  allAppointments = Array.isArray(list) ? list : [];

  let pending = 0, waitlist = 0, booked = 0, history = 0, unscheduled = 0;
  if (calendar) calendar.removeAllEvents();

  allAppointments.forEach(item => {
    if (isActiveBucketItem(item)) unscheduled++;
    const isSoftHold = String(item.hold_status || '') === 'seat_hold' || item.customer_name === '__soft_hold__';
    if (item.status === 'PENDING' && !isUnscheduled(item) && !isSoftHold) pending++;
    if (item.status === 'WAITLIST') waitlist++;
    if ((item.status === 'BOOKED' || item.status === 'CONFIRMED') && !isUnscheduled(item) && !item.group_session_key) {
      if (!isPastAppointment(item)) booked++;
    }
    if (isHistoryItem(item)) history++;

    if (!calendar || isUnscheduled(item)) return;
    // Οι θέσεις group φαίνονται ως ένα shell στο ημερολόγιο
    if (item.group_session_key) return;

    let color = '#059669';
    if (item.status === 'PENDING') color = '#d97706';
    if (item.status === 'WAITLIST') color = '#7c3aed';
    if (item.status === 'BLOCKED') color = '#64748b';
    if (item.status === 'REMINDER') color = '#94a3b8';
    if (item.status === 'REJECTED') color = '#ef4444';
    if (item.status === 'CANCELLED') color = '#facc15';
    if (item.status === 'NO_SHOW') color = '#ea580c';

    if (item.status === 'REMINDER') {
      reminderDates(item).forEach((dateStr) => {
        const shown = Object.assign({}, item, { occurrence_date: dateStr });
        calendar.addEvent({
          id: `${item.id}__${dateStr}`,
          title: calendarEventTitle(shown, calendar.view && calendar.view.type),
          start: `${dateStr}T${item.start_time}`,
          end: reminderDisplayEnd(Object.assign({}, item, { date: dateStr })),
          backgroundColor: color,
          borderColor: color,
          textColor: '#1e293b',
          extendedProps: shown
        });
      });
      return;
    }

    const floating = waitlistNeedsTime(item);
    calendar.addEvent({
      id: item.id,
      title: calendarEventTitle(item, calendar.view && calendar.view.type),
      allDay: floating,
      start: floating ? item.date : `${item.date}T${item.start_time}`,
      end: floating ? undefined : (item.status === 'REMINDER' ? reminderDisplayEnd(item) : `${item.date}T${item.end_time}`),
      backgroundColor: color,
      borderColor: color,
      textColor: (item.status === 'CANCELLED' || item.status === 'NO_SHOW') ? '#713f12' : '#ffffff',
      extendedProps: item
    });
  });

  if (calendar) {
    const view = calendar.view;
    let from = todayISO();
    let to = from;
    try {
      if (view && view.activeStart && view.activeEnd) {
        const s = view.activeStart;
        const e = new Date(view.activeEnd.getTime() - 86400000);
        from = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
        to = `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
      }
    } catch (err) {}
    // Ευρύτερο παράθυρο για month swipe
    const padFrom = (() => {
      const [y, m, d] = from.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - 7));
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    })();
    const padTo = (() => {
      const [y, m, d] = to.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + 45));
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    })();
    expandManagerGroupSessions(padFrom, padTo).forEach((session) => {
      const seats = groupSeatsForSession(session.session_key);
      const taken = seats.length;
      const capacity = session.capacity || 10;
      const title = `${session.name} · ${taken}/${capacity}`;
      calendar.addEvent({
        id: `group:${session.session_key}`,
        title,
        start: `${session.date}T${session.time}`,
        end: `${session.date}T${session.end_time}`,
        backgroundColor: session.color,
        borderColor: session.color,
        textColor: '#fff',
        classNames: ['fc-event-group'],
        extendedProps: {
          status: 'GROUP',
          is_group_session: true,
          group_session_key: session.session_key,
          group_class_id: session.class_id,
          service_name: session.name,
          customer_name: title,
          date: session.date,
          start_time: session.time,
          end_time: session.end_time,
          duration: session.duration,
          seats_taken: taken,
          capacity,
          attendees: seats
        }
      });
    });
  }

  document.getElementById('statTotal').innerText = allAppointments.filter(isTodayOpenAppointment).length;
  const pendingEl = document.getElementById('statPending');
  const waitEl = document.getElementById('statWaitlist');
  pendingEl.innerText = pending;
  // «Νέο αίτημα» μόνο για αιτήματα πελάτη (εκκρεμή/ουρά) — όχι για bucket που βάζει ο admin
  pendingEl.dataset.open = String(pending + waitlist);
  pendingEl.closest('.stat-card')?.classList.toggle('has-pending', (pending + waitlist) > 0);
  if (waitEl) {
    waitEl.textContent = `ουρά ${waitlist}`;
    waitEl.hidden = waitlist < 1;
  }
  document.getElementById('statBooked').innerText = booked;
  document.getElementById('statHistory').innerText = history;
  const unsEl = document.getElementById('statUnscheduled');
  if (unsEl) unsEl.innerText = unscheduled;
  if (!opts.offline) loadCustomers();
  renderTodayList();
  if (calendar) {
    const bounds = calendarSlotBounds();
    calendar.setOption('slotMinTime', bounds.slotMinTime);
    calendar.setOption('slotMaxTime', bounds.slotMaxTime);
    calendar.setOption('scrollTime', calendarScrollTime());
  }
  paintMonthDayCounts();
  paintOutsideDayMarks();
  applyCalendarEventTitles();
  syncPhoneWeekBoard();
  renderHoldRiskBanner();
  appointmentsLoaded = true;
  noteOpenRequests();
  await applyPendingNav();
  if (document.getElementById('dayBriefModal')?.style.display === 'flex') renderDayBrief();
  if (document.getElementById('listModal').style.display === 'flex') {
    renderAppointmentList();
  }
  refreshQuestionBadge();
  if (!opts.offline) scheduleMorningPrompts();
  await paintOfflineBanner();
}

async function fetchAppointments() {
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/appointments`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : [];
    await applyAppointmentsData(list);
    await saveOfflineSnapshot({ appointments: list, settings: currentTenantData });
  } catch (e) {
    console.error(e);
    if (isNetworkError(e) || isAppOffline()) {
      const snap = await loadOfflineSnapshot(currentBusinessCode);
      if (snap && Array.isArray(snap.appointments)) {
        setAppOffline(true, { toast: true, message: OFFLINE_VIEW_MSG });
        await applyAppointmentsData(snap.appointments, { offline: true });
      } else {
        setAppOffline(true, {
          toast: true,
          message: 'Χωρίς σύνδεση. Άνοιξε μία φορά online για να αποθηκευτεί το πρόγραμμα στη συσκευή.'
        });
        await paintOfflineBanner();
      }
    }
  }
}

// [SECTION: JS-LISTS] — εγκεκριμένα = μέλλον · ιστορικό = μόνο όσα έχουν ήδη περάσει
function hasClockTime(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function isUnscheduled(item) {
  if (!hasClockTime(item && item.start_time)) return true;
  const date = String(item && item.date || '').trim();
  return !date || date === 'unscheduled';
}

function isActiveBucketItem(item) {
  if (!isUnscheduled(item)) return false;
  const status = String((item && item.status) || '');
  return status !== 'BLOCKED' && status !== 'REJECTED' && status !== 'CANCELLED' && status !== 'NO_SHOW';
}

function waitlistNeedsTime(item) {
  return item && item.status === 'WAITLIST'
    && /χωρίς συγκεκριμένη ώρα/i.test(String(item.notes || ''));
}

function needsDayOrTime(item) {
  return isUnscheduled(item) || waitlistNeedsTime(item) || !item.start_time;
}

function appointmentTimeLabel(item) {
  if (isUnscheduled(item)) {
    const date = String(item && item.date || '').trim();
    if (date && date !== 'unscheduled') return formatGreekDate(date);
    return 'Χωρίς ημερομηνία';
  }
  return waitlistNeedsTime(item) ? 'Ουρά' : (item.start_time || '-');
}

function isPastAppointment(item) {
  if (!item || isUnscheduled(item)) return false;
  if (waitlistNeedsTime(item)) return item.date < todayISO();
  const end = item.end_time || item.start_time || '00:00';
  const stamp = new Date(`${item.date}T${end}`).getTime();
  return Number.isFinite(stamp) && stamp < Date.now();
}

function isHistoryItem(item) {
  if (!item || isUnscheduled(item)) return false;
  if (item.status === 'PENDING' || item.status === 'WAITLIST') return false;
  return isPastAppointment(item);
}

function formatGreekDate(dateStr) {
  if (!dateStr || dateStr === 'unscheduled') return 'Χωρίς ημερομηνία';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

function formatLongGreekDate(dateStr) {
  if (!dateStr || dateStr === 'unscheduled') return 'Χωρίς ημερομηνία';
  const d = new Date(`${dateStr}T12:00:00`);
  if (!Number.isFinite(d.getTime())) return formatGreekDate(dateStr);
  return d.toLocaleDateString('el-GR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function appointmentsOnDate(dateStr) {
  return allAppointments.filter(item => {
    if (item.date !== dateStr || isUnscheduled(item)) return false;
    return item.status !== 'BLOCKED' && item.status !== 'REJECTED' && item.status !== 'CANCELLED' && item.status !== 'NO_SHOW' && item.status !== 'REMINDER';
  });
}

function monthDotColor(status) {
  if (status === 'PENDING') return '#d97706';
  if (status === 'WAITLIST') return '#7c3aed';
  if (status === 'BLOCKED') return '#64748b';
  if (status === 'REMINDER') return '#94a3b8';
  if (status === 'REJECTED') return '#ef4444';
  if (status === 'CANCELLED') return '#facc15';
  if (status === 'NO_SHOW') return '#ea580c';
  return '#059669';
}

function paintMonthDayCounts() {
  document.querySelectorAll('#calendar .month-day-count').forEach((badge) => badge.remove());
  document.querySelectorAll('#calendar .has-month-count').forEach((cell) => cell.classList.remove('has-month-count'));
  const cells = document.querySelectorAll('#calendar .fc-daygrid-day');
  const show = !!(calendar && managerIsPhone() && calendar.view && calendar.view.type === 'dayGridMonth');
  cells.forEach((cell) => {
    const old = cell.querySelector('.month-dots');
    if (old) old.remove();
    cell.classList.remove('has-month-dots');
    if (!show) return;
    const rows = rowsOnDate(cell.getAttribute('data-date'))
      .filter((item) => item.status !== 'REJECTED' && item.status !== 'CANCELLED' && item.status !== 'NO_SHOW')
      .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
    if (!rows.length) return;
    const wrap = document.createElement('span');
    wrap.className = 'month-dots';
    rows.slice(0, 3).forEach((item) => {
      const dot = document.createElement('i');
      dot.style.background = monthDotColor(item.status);
      wrap.appendChild(dot);
    });
    const frame = cell.querySelector('.fc-daygrid-day-frame') || cell;
    frame.appendChild(wrap);
    cell.classList.add('has-month-dots');
  });
}

function todayISO() {
  const n = new Date();
  return `${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}`;
}

function renderTodayList() {
  const today = todayISO();
  document.getElementById('todayDateLabel').textContent = formatGreekDate(today);
  const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
  const rows = allAppointments
    .filter((item) => {
      if (item.status === 'REMINDER') return reminderOccursOn(item, today);
      if (item.date !== today || item.status === 'BLOCKED') return false;
      if (isUnscheduled(item) && !waitlistNeedsTime(item)) return false;
      if (item.status === 'CANCELLED' || item.status === 'REJECTED' || item.status === 'NO_SHOW') return false;
      if (waitlistNeedsTime(item)) return true;
      const [hh, mm] = String(item.start_time).slice(0, 5).split(':').map(Number);
      const startMins = (hh || 0) * 60 + (mm || 0);
      return startMins >= nowMins - 15;
    })
    .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));

  const list = document.getElementById('todayList');
  if (!rows.length) {
    list.innerHTML = '<p class="today-empty">Δεν υπάρχουν επερχόμενα ραντεβού για σήμερα.</p>';
    return;
  }

  list.innerHTML = rows.map(item => {
    const name = item.status === 'REMINDER' ? reminderTitle(item) : customerFirstName(item.customer_name);
    const time = item.start_time ? String(item.start_time).slice(0, 5) : '';
    const service = item.status === 'REMINDER' ? '' : String(item.service_name || '').trim();
    const repeat = item.status === 'REMINDER' ? reminderRepeatLabel(item) : '';
    const line = `${name}${time ? ' ' + time : ''}${service ? ' (' + service + ')' : ''}${repeat ? ' · ' + repeat : ''}`;
    return `<button type="button" class="today-line" data-id="${escapeHtml(item.id)}"><i style="background:${monthDotColor(item.status)}"></i><span>${escapeHtml(line)}</span></button>`;
  }).join('');

  list.querySelectorAll('.today-line').forEach(btn => {
    btn.addEventListener('click', () => {
      const found = allAppointments.find(a => a.id === btn.getAttribute('data-id'));
      if (found) openAppointmentDetails(Object.assign({}, found, { occurrence_date: today }));
    });
  });
}

function dayBriefKey() {
  return `qb_daybrief_${currentBusinessCode || ''}_${todayISO()}`;
}

function dayProgramRows() {
  const today = todayISO();
  return allAppointments
    .filter((item) => item.date === today && (item.status === 'BOOKED' || item.status === 'CONFIRMED') && !isUnscheduled(item))
    .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
}

function dayReminderRows() {
  const today = todayISO();
  return allAppointments
    .filter((item) => reminderOccursOn(item, today))
    .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')));
}

function dayBriefLine(item) {
  const reminder = item.status === 'REMINDER';
  const bucket = isUnscheduled(item);
  const time = bucket ? appointmentTimeLabel(item) : String(item.start_time || '').slice(0, 5);
  const title = reminder ? reminderTitle(item) : (item.customer_name || 'Χωρίς όνομα');
  const meta = reminder ? (reminderRepeatLabel(item) || 'Συμβάν') : (item.service_name || '—');
  return `
    <button type="button" class="apt-row" data-id="${escapeHtml(item.id)}">
      <div class="apt-time${bucket ? ' is-bucket' : ''}">${escapeHtml(time)}</div>
      <div>
        <div style="font-weight:650;">${escapeHtml(title)}</div>
        <div class="apt-row-meta">${escapeHtml(meta)}</div>
      </div>
    </button>`;
}

function renderDayBrief() {
  const rows = dayProgramRows();
  const reminders = dayReminderRows();
  const bucket = featureOn('bucket') ? allAppointments.filter(isActiveBucketItem) : [];
  const pending = (allAppointments || []).filter((item) => (
    item
    && !isUnscheduled(item)
    && item.date === todayISO()
    && (item.status === 'PENDING' || item.status === 'WAITLIST')
  ));
  const sub = document.getElementById('dayBriefSubtitle');
  if (sub) sub.textContent = formatLongGreekDate(todayISO());
  const stats = document.getElementById('dayBriefStats');
  if (stats) {
    const chips = [
      `${rows.length} ραντεβού`,
      reminders.length ? `${reminders.length} συμβάντα` : '',
      pending.length ? `${pending.length} εκκρεμή` : '',
      bucket.length ? `${bucket.length} bucket` : ''
    ].filter(Boolean);
    stats.hidden = !chips.length;
    stats.innerHTML = chips.map((label) => `<span class="day-brief-chip">${escapeHtml(label)}</span>`).join('');
  }
  const list = document.getElementById('dayBriefList');
  if (!list) return;
  const program = rows.length
    ? `<h3 class="apt-day">Ραντεβού</h3>${rows.map(dayBriefLine).join('')}`
    : '<p class="today-empty">Δεν υπάρχουν ραντεβού για σήμερα.</p>';
  const reminderHtml = reminders.length
    ? `<h3 class="apt-day">Συμβάντα</h3>${reminders.map(dayBriefLine).join('')}`
    : '';
  const bucketHtml = bucket.length
    ? `<h3 class="apt-day">Bucket List</h3>${bucket.map(dayBriefLine).join('')}`
    : '';
  list.innerHTML = program + reminderHtml + bucketHtml;
  list.querySelectorAll('.apt-row[data-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = allAppointments.find((row) => row.id === btn.getAttribute('data-id'));
      if (found) openAppointmentDetails(Object.assign({}, found, { occurrence_date: todayISO() }));
    });
  });
}

let dayBriefOffered = false;
let morningPromptsScheduled = false;

function openDayBrief(force) {
  const rows = dayProgramRows();
  const reminders = dayReminderRows();
  if (!force && !rows.length && !reminders.length) return false;
  let seen = false;
  try { seen = localStorage.getItem(dayBriefKey()) === '1'; } catch (err) { seen = false; }
  if (!force && seen) return false;
  if (!force && overlayStack.length) return false;
  renderDayBrief();
  openModal('dayBriefModal');
  try { localStorage.setItem(dayBriefKey(), '1'); } catch (err) {}
  return true;
}

function maybeOpenDayBrief() {
  if (dayBriefOffered) return false;
  // Αυτόματη σύνοψη μόνο πρωί (≥ 06:00 τοπική)· τη νύχτα όχι.
  if (new Date().getHours() < 6) return false;
  dayBriefOffered = true;
  return openDayBrief(false);
}

function scheduleMorningPrompts() {
  if (morningPromptsScheduled) return;
  if (welcomeTourOn || welcomeIsDue()) return;
  if (!currentBusinessCode || !appointmentsLoaded) return;
  morningPromptsScheduled = true;
  const openedBrief = maybeOpenDayBrief();
  if (!openedBrief) {
    window.setTimeout(() => maybeShowPushNudge(), 500);
  }
}

function pushNudgeNeverKey() {
  return `qb_push_nudge_never_${currentBusinessCode || ''}`;
}

function pushNudgeDayKey() {
  return `qb_push_nudge_day_${currentBusinessCode || ''}_${todayISO()}`;
}

function pushNudgeNeverPreferred() {
  // Μόνο αυτή η συσκευή (localStorage) — όχι λογαριασμός / άλλες συσκευές.
  try {
    return localStorage.getItem(pushNudgeNeverKey()) === '1';
  } catch (err) {
    return false;
  }
}

function syncPushNudgeNeverLocal(never) {
  try {
    if (never) localStorage.setItem(pushNudgeNeverKey(), '1');
    else localStorage.removeItem(pushNudgeNeverKey());
  } catch (err) {}
}

function persistPushNudgeNever(never) {
  syncPushNudgeNeverLocal(never);
}

function pushNudgeEligible() {
  if (!currentBusinessCode || !currentTenantData) return false;
  if (!currentTenantData.push_public_key) return false;
  if (currentTenantData.features && currentTenantData.features.push === false) return false;
  if (pushNudgeNeverPreferred()) return false;
  if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) return false;
  // Μόνο αν δεν έχει αποφασίσει ακόμα ο browser (`default`)
  if (Notification.permission !== 'default') return false;
  if (devicePushLooksOn()) return false;
  return true;
}

async function maybeShowPushNudge() {
  const banner = document.getElementById('pushNudgeBanner');
  if (!banner) return;
  if (welcomeTourOn || welcomeIsDue()) return;
  if (isOverlayVisible('modal', 'dayBriefModal') || isOverlayVisible('modal', 'homeGuideModal')) return;
  if (pushNudgeNeverPreferred()) {
    banner.hidden = true;
    syncPushNudgeNeverLocal(true);
    return;
  }
  try {
    if (localStorage.getItem(pushNudgeDayKey()) === '1') return;
  } catch (err) {}
  // Αν είναι ήδη granted, φρέσκαρε subscription και μην δείξεις nudge
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      pushDeviceOn = !!sub;
      if (!sub) await ensureAdminPush();
    } catch (err) {}
    banner.hidden = true;
    return;
  }
  if (!pushNudgeEligible()) {
    banner.hidden = true;
    return;
  }
  const never = document.getElementById('pushNudgeNever');
  if (never) never.checked = false;
  banner.hidden = false;
  try { localStorage.setItem(pushNudgeDayKey(), '1'); } catch (err) {}
}

function hidePushNudge(opts = {}) {
  const banner = document.getElementById('pushNudgeBanner');
  if (banner) banner.hidden = true;
  if (opts.never) persistPushNudgeNever(true);
}

async function enablePushFromNudge() {
  const never = document.getElementById('pushNudgeNever')?.checked === true;
  try {
    await enableAdminPush();
  } finally {
    // Μόνο αν τσεκάρισε «αυτή τη συσκευή»· δεν επηρεάζει άλλες συσκευές.
    hidePushNudge({ never });
  }
}

function dismissPushNudge() {
  const never = document.getElementById('pushNudgeNever')?.checked === true;
  hidePushNudge({ never });
}

function statusBadge(item) {
  const past = isPastAppointment(item);
  let cls = 'badge-booked';
  if (item.status === 'PENDING') cls = 'badge-pending';
  if (item.status === 'WAITLIST') cls = 'badge-waitlist';
  if (item.status === 'BLOCKED') cls = 'badge-blocked';
  if (item.status === 'REMINDER') cls = 'badge-reminder';
  if (item.status === 'REJECTED') cls = 'badge-rejected';
  if (item.status === 'CANCELLED') cls = 'badge-cancelled';
  if (item.status === 'NO_SHOW') cls = 'badge-rejected';
  const pendingReason = item.status === 'PENDING' && item.hold_status === 'failed' ? ' · αδυναμία εγγύησης' : '';
  const bits = [`<span class="badge ${cls}">${escapeHtml(statusLabel(item.status))}${pendingReason}</span>`];
  if (past && currentListKind !== 'history') bits.push('<span class="badge badge-past">Παρελθόν</span>');
  if (item.proposed_date && item.propose_token) {
    bits.push(`<span class="badge badge-pending">Πρόταση ${escapeHtml(formatGreekDate(item.proposed_date))} ${escapeHtml((item.proposed_start_time || '').slice(0, 5))}</span>`);
  }
  return bits.join(' ');
}

function isSoftHoldSeat(item) {
  return !!item && (String(item.hold_status || '') === 'seat_hold' || item.customer_name === '__soft_hold__');
}

function isTodayOpenAppointment(item) {
  if (!item || item.date !== todayISO() || isUnscheduled(item) || isSoftHoldSeat(item)) return false;
  return item.status === 'PENDING' || item.status === 'BOOKED' || item.status === 'CONFIRMED';
}

function appointmentsForKind(kind) {
  return allAppointments.filter(item => {
    if (isSoftHoldSeat(item)) return false;
    if (kind === 'unscheduled') {
      return isActiveBucketItem(item);
    }
    if (kind === 'all') return isTodayOpenAppointment(item);
    if (kind === 'pending') {
      return !isUnscheduled(item) && (item.status === 'PENDING' || item.status === 'WAITLIST');
    }
    if (kind === 'booked') {
      return !isUnscheduled(item) && (item.status === 'BOOKED' || item.status === 'CONFIRMED') && !isPastAppointment(item);
    }
    if (kind === 'history') return isHistoryItem(item);
    return true;
  });
}

function foldSearch(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ς/g, 'σ')
    .replace(/[ϊΐ]/g, 'ι')
    .replace(/[ϋΰ]/g, 'υ');
}

function matchesQuery(item, q) {
  if (!q) return true;
  const hay = foldSearch([item.customer_name, item.customer_phone, item.instagram, item.extra_2, item.extra_3, item.service_name, item.notes, item.date].join(' '));
  const needle = foldSearch(q);
  if (!searchRelaxed) return hay.includes(needle);
  return needle.split(/\s+/).filter(Boolean).every((part) => hay.includes(part));
}

function syncSearchModeBtn(show) {
  const input = document.getElementById('listSearch');
  const btn = document.getElementById('searchModeBtn');
  if (!input || !btn) return;
  if (show === true) {
    btn.hidden = false;
    return;
  }
  const apply = () => {
    const active = document.activeElement;
    btn.hidden = active !== input && active !== btn;
  };
  if (show === false) {
    setTimeout(apply, 0);
    return;
  }
  apply();
}

function toggleSearchMode() {
  searchRelaxed = !searchRelaxed;
  const btn = document.getElementById('searchModeBtn');
  if (btn) {
    btn.classList.toggle('is-on', searchRelaxed);
    btn.setAttribute('aria-pressed', searchRelaxed ? 'true' : 'false');
  }
  renderAppointmentList();
}

function paintFilterMenu(menuId, selectId, btnId) {
  const menu = document.getElementById(menuId);
  const select = document.getElementById(selectId);
  const btn = document.getElementById(btnId);
  if (!menu || !select) return;
  menu.innerHTML = [...select.options].filter((opt) => !opt.hidden).map((opt) =>
    `<button type="button" class="${opt.selected ? 'is-on' : ''}" data-value="${escapeHtml(opt.value)}">${escapeHtml(opt.textContent)}</button>`
  ).join('');
  menu.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => {
      select.value = button.getAttribute('data-value') || '';
      menu.hidden = true;
      if (btn) {
        btn.setAttribute('aria-expanded', 'false');
        btn.classList.toggle('is-on', !!select.value && select.value !== 'all');
      }
      select.dispatchEvent(new Event('change'));
    });
  });
}

function closeListFilter() {
  const menu = document.getElementById('listFilterMenu');
  const btn = document.getElementById('listFilterBtn');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function closePayFilter() {
  const menu = document.getElementById('payFilterMenu');
  const btn = document.getElementById('payFilterBtn');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function toggleListFilter() {
  const menu = document.getElementById('listFilterMenu');
  const btn = document.getElementById('listFilterBtn');
  if (!menu) return;
  const willOpen = menu.hidden;
  closeListFilter();
  closePayFilter();
  if (!willOpen) return;
  paintFilterMenu('listFilterMenu', 'listStatusFilter', 'listFilterBtn');
  menu.hidden = false;
  if (btn) btn.setAttribute('aria-expanded', 'true');
}

function togglePayFilter() {
  const menu = document.getElementById('payFilterMenu');
  const btn = document.getElementById('payFilterBtn');
  if (!menu) return;
  const willOpen = menu.hidden;
  closePayFilter();
  closeListFilter();
  if (!willOpen) return;
  paintFilterMenu('payFilterMenu', 'paymentsFilter', 'payFilterBtn');
  menu.hidden = false;
  if (btn) btn.setAttribute('aria-expanded', 'true');
}

function openAppointmentList(kind) {
  if (kind === 'pending') clearFreshRequests();
  currentListKind = kind;
  const titles = {
    all: 'Σήμερα',
    pending: 'Εκκρεμή ραντεβού',
    booked: 'Εγκεκριμένα ραντεβού',
    history: 'Ιστορικό ραντεβού',
    unscheduled: 'Bucket List'
  };
  const subtitles = {
    all: 'Εκκρεμή και εγκεκριμένα της σημερινής μέρας.',
    pending: 'Αιτήματα που περιμένουν έγκριση.',
    booked: 'Μόνο μελλοντικά εγκεκριμένα.',
    history: 'Ραντεβού, συμβάντα και κλειστά slots που έχουν ήδη περάσει.',
    unscheduled: 'Κράτα εδώ ραντεβού που δεν έχουν κλείσει ακόμα μέρα και ώρα, για να μην τα ξεχάσεις (π.χ. ο Κωνσταντίνος ζήτησε -αόριστα- συνεδρία και περιμένει να του πεις πότε βολεύει). Αποθήκευσε το εδώ και αργότερα μπορείς να ορίσεις μέρα και ώρα, για να μπει κανονικά το ραντεβού στο ημερολόγιο. Πρόσθεσε email και ενημερώνεται αυτόματα και ο πελάτης.'
  };
  document.getElementById('listTitle').textContent = titles[kind] || 'Ραντεβού';
  document.getElementById('listSubtitle').textContent = subtitles[kind] || '';
  document.getElementById('listSearch').value = '';
  syncSearchModeBtn();
  const statusFilter = document.getElementById('listStatusFilter');
  const reminderOption = statusFilter && statusFilter.querySelector('option[value="REMINDER"]');
  if (reminderOption) reminderOption.hidden = kind !== 'history';
  if (statusFilter) statusFilter.value = '';
  const filterPop = document.getElementById('listFilterPop');
  if (filterPop) filterPop.hidden = kind === 'pending' || kind === 'booked' || kind === 'unscheduled';
  closeListFilter();
  const addBucketBtn = document.getElementById('listAddBucketBtn');
  if (addBucketBtn) addBucketBtn.hidden = kind !== 'unscheduled';
  openModal('listModal');
  lucide.createIcons();
  renderAppointmentList();
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAppointmentList() {
  const q = (document.getElementById('listSearch').value || '').trim();
  const status = document.getElementById('listStatusFilter').value;
  const dayDir = currentListKind === 'booked' || currentListKind === 'pending' ? 1 : -1;
  const showBadge = currentListKind === 'all';
  const rows = appointmentsForKind(currentListKind)
    .filter(item => !status || item.status === status)
    .filter(item => matchesQuery(item, q))
    .sort((a, b) => {
      if (currentListKind === 'pending') {
        const aw = a.status === 'WAITLIST' ? 0 : 1;
        const bw = b.status === 'WAITLIST' ? 0 : 1;
        if (aw !== bw) return aw - bw;
        if (a.status === 'WAITLIST' && b.status === 'WAITLIST') {
          return String(a.created_at || '').localeCompare(String(b.created_at || ''));
        }
      }
      const byDay = String(a.date || '').localeCompare(String(b.date || '')) * dayDir;
      if (byDay) return byDay;
      return String(a.start_time || '').localeCompare(String(b.start_time || ''));
    });

  const waitlistRank = new Map();
  if (currentListKind === 'pending') {
    rows.filter((r) => r.status === 'WAITLIST').forEach((r, i) => waitlistRank.set(r.id, i + 1));
  }

  const list = document.getElementById('aptList');
  list.classList.toggle('is-history', currentListKind === 'history');
  if (!rows.length) {
    list.innerHTML = `<div class="list-empty">${status === 'REMINDER' ? 'Δεν βρέθηκαν υπενθυμίσεις.' : 'Δεν βρέθηκαν ραντεβού.'}</div>`;
    syncBulkBar();
    return;
  }

  const groups = [];
  rows.forEach((item) => {
    const last = groups[groups.length - 1];
    if (!last || last.date !== item.date) groups.push({ date: item.date, items: [item] });
    else last.items.push(item);
  });

  const bucketList = currentListKind === 'unscheduled';
  list.innerHTML = groups.map((group) => `
    <section class="apt-day-group">
      <h3 class="apt-day">${escapeHtml(formatLongGreekDate(group.date))} · ${group.items.length}</h3>
      <div class="apt-day-box">
      ${group.items.map((item) => {
        const blocked = item.status === 'BLOCKED';
        const start = String(item.start_time || '').slice(0, 5);
        const end = String(item.end_time || '').slice(0, 5);
        const timeText = isUnscheduled(item)
          ? appointmentTimeLabel(item)
          : (blocked ? [start, end].filter(Boolean).join('–') : start);
        const historyTone = currentListKind !== 'history' ? ''
          : item.status === 'REMINDER' ? ' is-reminder'
          : blocked ? ' is-blocked'
          : item.status === 'CANCELLED' ? ' is-cancelled'
          : (item.status === 'REJECTED' || item.status === 'NO_SHOW') ? ' is-rejected'
          : ' is-booked';
        return `
        <div class="apt-row${historyTone}${bucketList ? ' apt-row-bucket' : ''}" data-id="${escapeHtml(item.id)}">
          ${bucketList ? '' : `<input type="checkbox" class="bulk-check" data-id="${escapeHtml(item.id)}" onclick="event.stopPropagation(); syncBulkBar()">`}
          <div class="apt-time${isUnscheduled(item) ? ' is-bucket' : ''}${blocked ? ' is-range' : ''}">${escapeHtml(timeText || '—')}</div>
          <button type="button" class="apt-row-main">
            <div class="apt-row-title">
              ${waitlistRank.has(item.id) ? `<span class="badge badge-waitlist">#${waitlistRank.get(item.id)}</span> ` : ''}
              ${blocked
                ? `<span>${escapeHtml(blockedLabel(item))}</span>`
                : (item.status === 'REMINDER'
                  ? `<span>${escapeHtml(reminderTitle(item))}</span>`
                  : `<span class="client-name-btn" data-phone="${escapeHtml(item.customer_phone || '')}" data-email="${escapeHtml(item.customer_email || '')}">${escapeHtml(item.customer_name || 'Χωρίς όνομα')}</span>`)}
            </div>
            ${blocked || item.status === 'REMINDER' ? (item.status === 'REMINDER' ? '<div class="apt-row-meta">Συμβάν</div>' : '') : `<div class="apt-row-meta">${escapeHtml(item.service_name || '-')}${item.customer_phone ? ' · ' + escapeHtml(item.customer_phone) : ''}</div>`}
          </button>
          ${bucketList ? `<button type="button" class="btn btn-quiet-danger apt-bucket-del paused-lock" data-del-id="${escapeHtml(item.id)}" title="Διαγραφή από τη Bucket List" aria-label="Διαγραφή"><i data-lucide="trash-2" size="16"></i></button>` : ''}
          ${showBadge ? `<div class="apt-badges">${statusBadge(item)}</div>` : ''}
        </div>
      `;
      }).join('')}
      </div>
    </section>
  `).join('');

  list.querySelectorAll('.apt-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.bulk-check')) return;
      if (e.target.closest('.apt-bucket-del')) {
        e.stopPropagation();
        deleteAppointmentById(e.target.closest('.apt-bucket-del').getAttribute('data-del-id'));
        return;
      }
      if (e.target.closest('.client-name-btn') && !bucketList) {
        e.stopPropagation();
        const btn = e.target.closest('.client-name-btn');
        openClientDrawer(btn.getAttribute('data-phone'), btn.textContent, btn.getAttribute('data-email'));
        return;
      }
      const found = allAppointments.find(a => a.id === row.getAttribute('data-id'));
      openAppointmentDetails(found);
    });
  });
  if (typeof lucide !== 'undefined') lucide.createIcons();
  syncBulkBar();
  applyPausedUi();
}

function statusLabel(status) {
  const labels = { BOOKED: 'Εγκεκριμένο', PENDING: 'Εκκρεμές', WAITLIST: 'Ουρά', BLOCKED: 'Κλειδωμένο', REMINDER: 'Συμβάν', REJECTED: 'Απορρίφθηκε', CONFIRMED: 'Εγκεκριμένο', CANCELLED: 'Ακυρώθηκε', NO_SHOW: 'Δεν προσήλθε' };
  return labels[status] || status;
}

function appointmentOwnNotes(item) {
  return String((item && item.notes) || '')
    .replace(/\n?Λίστα αναμονής — χωρίς συγκεκριμένη ώρα/gi, '')
    .trim();
}

function notesDetailRow(item) {
  const notes = appointmentOwnNotes(item);
  if (!notes) return '';
  return `<div class="detail-row"><span class="detail-k">Σημειώσεις</span> <strong class="detail-v" style="white-space:pre-wrap;">${escapeHtml(notes)}</strong></div>`;
}

// [SECTION: JS-ACTIONS] — overlap προτάσεις, reschedule, CANCELLED ≠ REJECTED
function hideOverlapBox() {
  const box = document.getElementById('overlapBox');
  if (box) box.style.display = 'none';
}

function showOverlapBox(message, suggestions, onPick) {
  const box = document.getElementById('overlapBox');
  document.getElementById('overlapText').textContent = message + (suggestions && suggestions.length ? ' Κοντινές διαθέσιμες ώρες:' : '');
  const wrap = document.getElementById('overlapSuggestions');
  wrap.innerHTML = (suggestions || []).map((slot) =>
    `<button type="button" class="btn btn-outline" data-slot="${escapeHtml(slot)}">${escapeHtml(slot)}</button>`
  ).join('');
  wrap.querySelectorAll('button').forEach((btn) => {
    btn.onclick = () => onPick(btn.getAttribute('data-slot'));
  });
  box.style.display = 'block';
}

function isReminder(item) {
  return !!(item && item.status === 'REMINDER');
}

function reminderRepeat(item) {
  const value = String(item && item.reminder_repeat || '');
  return value === 'daily' || value === 'weekly' ? value : '';
}

function reminderRepeatLabel(item) {
  const until = String(item && item.reminder_until || '').trim();
  const untilBit = /^\d{4}-\d{2}-\d{2}$/.test(until) ? ` μέχρι ${formatGreekDate(until)}` : '';
  if (reminderRepeat(item) === 'daily') return `Κάθε μέρα${untilBit}`;
  if (reminderRepeat(item) === 'weekly') return `Κάθε εβδομάδα${untilBit}`;
  return '';
}

function isoWeekday(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return -1;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addIsoDaysClient(iso, days) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function parseReminderSkipDates(raw) {
  if (Array.isArray(raw)) {
    return raw.map((day) => String(day || '').trim()).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day));
  }
  const text = String(raw || '').trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.map((day) => String(day || '').trim()).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day));
    }
  } catch (err) {}
  return text.split(/[\s,]+/).map((day) => day.trim()).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day));
}

function reminderOccursOn(item, dateStr) {
  if (!isReminder(item) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return false;
  const anchor = String(item.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor)) return false;
  const done = String(item.reminder_done_on || '');
  const until = String(item.reminder_until || '').trim();
  const skips = parseReminderSkipDates(item.reminder_skip_dates);
  const repeat = reminderRepeat(item);
  if (!repeat) return anchor === dateStr && !done && !skips.includes(dateStr);
  if (dateStr < anchor || done === dateStr || skips.includes(dateStr)) return false;
  // reminder_until = inclusive τελευταία μέρα
  if (until && /^\d{4}-\d{2}-\d{2}$/.test(until) && dateStr > until) return false;
  if (repeat === 'daily') return true;
  return isoWeekday(anchor) === isoWeekday(dateStr);
}

function reminderDates(item) {
  const anchor = String(item && item.date || '');
  if (!reminderRepeat(item)) return reminderOccursOn(item, anchor) ? [anchor] : [];
  const start = anchor > addIsoDaysClient(todayISO(), -45) ? anchor : addIsoDaysClient(todayISO(), -45);
  const until = String(item && item.reminder_until || '').trim();
  let end = addIsoDaysClient(todayISO(), 120);
  if (/^\d{4}-\d{2}-\d{2}$/.test(until) && until < end) end = until;
  const dates = [];
  for (let day = start; day <= end; day = addIsoDaysClient(day, 1)) {
    if (reminderOccursOn(item, day)) dates.push(day);
  }
  return dates;
}

function rowsOnDate(dateStr) {
  const rows = [];
  (allAppointments || []).forEach((item) => {
    if (!item || isUnscheduled(item)) return;
    if (isReminder(item)) {
      if (reminderOccursOn(item, dateStr)) rows.push(Object.assign({}, item, { occurrence_date: dateStr }));
      return;
    }
    if (item.date === dateStr) rows.push(item);
  });
  return rows;
}

function greekWeekday(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString('el-GR', { weekday: 'long' });
}

function reminderWhenLabel(item) {
  const eventTime = String(item && item.start_time || '').slice(0, 5);
  const alertBit = ` · ${reminderAlertLabel(reminderAlertBeforeMinsOf(item))}`;
  const until = String(item && item.reminder_until || '').trim();
  const untilBit = /^\d{4}-\d{2}-\d{2}$/.test(until) ? ` · μέχρι ${formatGreekDate(until)}` : '';
  if (reminderRepeat(item) === 'daily') return `Κάθε μέρα · ${eventTime}${alertBit}${untilBit}`;
  if (reminderRepeat(item) === 'weekly') return `Κάθε εβδομάδα · ${greekWeekday(item.date)} · ${eventTime}${alertBit}${untilBit}`;
  return `${formatGreekDate(item.occurrence_date || item.date)} · ${eventTime}${alertBit}`;
}

function reminderTitle(item) {
  // Μόνο το κείμενο — η ώρα φαίνεται ήδη στη στήλη / στη θέση του event (όχι «… στις 11:00 11:00»).
  const line = stripReminderTitleTime(String((item && item.notes) || '').trim().split('\n')[0] || '');
  return line || 'Συμβάν';
}

function reminderDisplayEnd(item) {
  const match = String(item && item.start_time || '').match(/^(\d{1,2}):(\d{2})/);
  if (!match || !item.date) return `${item.date || ''}T${String(item.start_time || '').slice(0, 5)}`;
  const total = Number(match[1]) * 60 + Number(match[2]) + 20;
  if (total >= 24 * 60) return `${item.date}T23:59`;
  return `${item.date}T${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

function syncReminderRepeatNote() {
  const repeat = document.getElementById('reminderRepeat')?.value || '';
  const label = document.getElementById('reminderDateLabel');
  const untilWrap = document.getElementById('reminderUntilWrap');
  const untilEl = document.getElementById('reminderUntil');
  const startEl = document.getElementById('reminderDate');
  if (label) label.textContent = repeat ? 'Από' : 'Ημέρα';
  if (untilWrap) untilWrap.hidden = !repeat;
  if (!repeat && untilEl) untilEl.value = '';
  if (repeat && untilEl && startEl && untilEl.value && untilEl.value < startEl.value) {
    untilEl.value = startEl.value;
  }
  if (repeat && untilWrap) {
    requestAnimationFrame(() => {
      untilWrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
}

function openReminderModal(slot, item) {
  if (denyIfPaused()) return;
  const idEl = document.getElementById('reminderId');
  const bodyEl = document.getElementById('reminderBody');
  const dateEl = document.getElementById('reminderDate');
  const eventHourEl = document.getElementById('reminderEventHour');
  const eventMinuteEl = document.getElementById('reminderEventMinute');
  const repeatEl = document.getElementById('reminderRepeat');
  const title = document.getElementById('reminderModalTitle');
  const eventWrap = document.getElementById('reminderEventClockWrap');
  const alertWrap = document.getElementById('reminderAlertClockWrap');
  if (!idEl || !bodyEl || !dateEl || !eventHourEl || !eventMinuteEl) return;
  bindReminderAlertPresets();
  idEl.value = item ? item.id : '';
  bodyEl.value = item ? stripReminderTitleTime(item.notes || '') : '';
  dateEl.value = (item && item.date) || (slot && slot.date) || todayISO();
  let eventTime = '';
  if (item && item.start_time) {
    eventTime = String(item.start_time).slice(0, 5);
  } else if (slot && slot.hasTime) {
    eventTime = `${pad2(Number(slot.hour))}:${pad2(Number(slot.minute))}`;
    rememberReminderDefaultTime(eventTime);
  } else {
    eventTime = reminderDefaultTime();
  }
  const beforeMins = item ? reminderAlertBeforeMinsOf(item) : 0;
  reminderEventClock.outside = true;
  reminderAlertClock.outside = true;
  setReminderEventTimeValue(eventTime);
  syncReminderAlertClockMax();
  setReminderAlertBeforeMins(beforeMins);
  if (eventWrap) eventWrap.hidden = true;
  if (alertWrap) alertWrap.hidden = true;
  if (repeatEl) repeatEl.value = item ? reminderRepeat(item) : '';
  const untilEl = document.getElementById('reminderUntil');
  if (untilEl) {
    const until = item ? String(item.reminder_until || '').trim() : '';
    untilEl.value = /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : '';
  }
  if (title) title.textContent = item ? 'Συμβάν / υπενθύμιση' : 'Νέο συμβάν / υπενθύμιση';
  syncReminderRepeatNote();
  openModalReplacing('reminderModal', ['slotChoiceModal', 'actionModal', 'listModal']);
  setTimeout(() => bodyEl.focus({ preventScroll: true }), 40);
}

function openReminderFromDetails() {
  const item = allAppointments.find((row) => row.id === selectedEventId);
  if (item) openReminderModal(null, item);
}

function hideReminderActions() {
  ['btnReminderDone', 'btnReminderEdit'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = true;
    el.style.display = 'none';
  });
}

function showReminderActions(occurrence) {
  const done = document.getElementById('btnReminderDone');
  const edit = document.getElementById('btnReminderEdit');
  if (done) {
    done.hidden = false;
    done.style.display = 'inline-flex';
    done.setAttribute('data-occurrence', occurrence || todayISO());
  }
  if (edit) {
    edit.hidden = false;
    edit.style.display = 'inline-flex';
  }
}

function completeReminderFromDetails() {
  const button = document.getElementById('btnReminderDone');
  completeReminder(selectedEventId, button ? button.getAttribute('data-occurrence') : todayISO());
}

async function completeReminder(id, date) {
  if (denyIfPaused() || denyIfOffline()) return;
  const item = allAppointments.find((row) => row.id === id);
  if (!id || !date) return;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/reminder-done`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, date })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Η υπενθύμιση δεν ολοκληρώθηκε.');
    closeModal('actionModal');
    const repeat = reminderRepeat(item);
    const today = date === todayISO();
    let message = 'Η υπενθύμιση ολοκληρώθηκε.';
    if (repeat === 'daily' && today) message = 'Έφυγε από τη Σήμερα. Θα ξανάρθει αύριο.';
    else if (repeat === 'weekly' && today) message = 'Έφυγε από τη Σήμερα. Θα ξανάρθει την επόμενη εβδομάδα.';
    else if (repeat) message = 'Ολοκληρώθηκε για αυτή την ημέρα.';
    showToast(message);
    await fetchAppointments();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Η υπενθύμιση δεν ολοκληρώθηκε.', true);
  }
}

async function saveDayReminder(event) {
  event.preventDefault();
  if (denyIfPaused() || denyIfOffline()) return;
  const body = stripReminderTitleTime(document.getElementById('reminderBody')?.value.trim() || '');
  const date = document.getElementById('reminderDate')?.value || '';
  const time = selectedReminderEventTime();
  const beforeMins = selectedReminderAlertBeforeMins();
  const id = document.getElementById('reminderId')?.value || '';
  const repeat = document.getElementById('reminderRepeat')?.value || '';
  let until = '';
  if (repeat) {
    until = String(document.getElementById('reminderUntil')?.value || '').trim();
    if (until && until < date) {
      showToast('Η τελική ημερομηνία πρέπει να είναι από την έναρξη και μετά.', true);
      return;
    }
  }
  if (!body) {
    showToast('Γράψε τίτλο για το συμβάν.', true);
    return;
  }
  if (!date || !time) {
    showToast('Βάλε ημέρα και ώρα συμβάντος.', true);
    return;
  }
  if (beforeMins < 0) {
    showToast('Η ειδοποίηση πρέπει να είναι μέχρι την ώρα του συμβάντος.', true);
    return;
  }
  rememberReminderDefaultTime(time);
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/reminder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        date,
        time,
        alert_before_mins: beforeMins,
        body,
        repeat,
        until: until || ''
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Το συμβάν δεν αποθηκεύτηκε.');
    closeModal('reminderModal');
    const repeatLabel = repeat === 'daily' || repeat === 'weekly';
    showToast(id ? 'Το συμβάν ενημερώθηκε.' : (repeatLabel ? 'Το συμβάν μπήκε στο πρόγραμμα.' : 'Το συμβάν μπήκε στη μέρα.'));
    await fetchAppointments();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Το συμβάν δεν αποθηκεύτηκε.', true);
  }
}

let selectedReminderOccurrence = '';

function openReminderDetails(item) {
  const occurrence = item.occurrence_date || (reminderRepeat(item) ? todayISO() : item.date);
  selectedReminderOccurrence = occurrence || '';
  const eventTime = String(item.start_time || '').slice(0, 5);
  document.getElementById('actTitle').textContent = 'Συμβάν / υπενθύμιση';
  document.getElementById('actDetails').innerHTML = `
    <div>
      <p style="margin:0 0 0.85rem; font-size:1.05rem; font-weight:700; line-height:1.4; white-space:pre-wrap;">${escapeHtml(stripReminderTitleTime(item.notes || '') || '—')}</p>
      <div class="detail-row"><span class="detail-k">Πότε</span> <strong class="detail-v">${escapeHtml(reminderWhenLabel(item))}</strong></div>
      <div class="detail-row"><span class="detail-k">Συμβάν</span> <strong class="detail-v">${escapeHtml(eventTime || '—')}</strong></div>
      <div class="detail-row"><span class="detail-k">Ειδοποίηση</span> <strong class="detail-v">${escapeHtml(reminderAlertLabel(reminderAlertBeforeMinsOf(item)))}</strong></div>
    </div>`;
  document.getElementById('rescheduleGroup').style.display = 'none';
  const editGroup = document.getElementById('editApptGroup');
  if (editGroup) editGroup.style.display = 'none';
  hideOverlapBox();
  ['btnApprove', 'btnReject', 'btnCancelAppt', 'btnNoShow', 'btnNoShowWaive', 'btnHoldCapture', 'btnHoldRefund', 'btnReschedule', 'btnEditAppt'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  document.getElementById('reasonGroup').style.display = 'none';
  const deleteBtn = document.getElementById('btnDeleteAppt');
  deleteBtn.style.display = 'inline-flex';
  deleteBtn.innerHTML = '<i data-lucide="trash-2" size="16"></i> Διαγραφή';
  showReminderActions(occurrence);
  openModal('actionModal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openGroupEnrollee(id) {
  const found = (allAppointments || []).find((row) => row && row.id === id);
  if (found) openAppointmentDetails(found);
}

function openGroupSessionDetails(item) {
  selectedEventId = item.id || `group:${item.group_session_key}`;
  const attendees = Array.isArray(item.attendees)
    ? item.attendees
    : groupSeatsForSession(item.group_session_key);
  const taken = attendees.length;
  const capacity = item.capacity || 10;
  document.getElementById('actTitle').textContent = item.service_name || 'Group';
  const rows = attendees.length
    ? attendees.map((row) => `
        <button type="button" class="detail-row group-enrollee-btn" onclick="openGroupEnrollee('${jsString(row.id)}')" style="width:100%; text-align:left; background:transparent; border:0; padding:0.45rem 0; cursor:pointer; border-bottom:1px solid #e2e8f0;">
          <span class="detail-k">${escapeHtml(statusLabel(row.status))}</span>
          <strong class="detail-v">${escapeHtml(row.customer_name || 'Χωρίς όνομα')}${row.customer_phone ? ` · ${escapeHtml(row.customer_phone)}` : ''}</strong>
        </button>`).join('')
    : '<p class="muted" style="margin:0.5rem 0 0;">Καμία εγγραφή ακόμα.</p>';
  document.getElementById('actDetails').innerHTML = `
    <div>
      <div class="detail-row"><span class="detail-k">Πότε</span> <strong class="detail-v">${escapeHtml(formatGreekDate(item.date))} · ${escapeHtml(String(item.start_time || '').slice(0, 5))}</strong></div>
      <div class="detail-row"><span class="detail-k">Πληρότητα</span> <strong class="detail-v">${taken} / ${capacity}</strong></div>
      <p class="settings-hint" style="margin:0.75rem 0 0.35rem;">Εγγεγραμμένοι — πάτα για έγκριση / ακύρωση / επιστροφή</p>
      ${rows}
    </div>`;
  document.getElementById('rescheduleGroup').style.display = 'none';
  const editGroup = document.getElementById('editApptGroup');
  if (editGroup) editGroup.style.display = 'none';
  hideOverlapBox();
  hideReminderActions();
  hideNoShowChoice();
  ['btnApprove', 'btnReject', 'btnCancelAppt', 'btnNoShow', 'btnNoShowWaive', 'btnHoldCapture', 'btnHoldRefund', 'btnReschedule', 'btnEditAppt', 'btnDeleteAppt'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  document.getElementById('reasonGroup').style.display = 'none';
  openModal('actionModal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openAppointmentDetails(item, opts) {
  if (!item) return;
  selectedEventId = item.id;
  hideOverlapBox();
  rescheduleClock.outside = false;
  const detailsBox = document.getElementById('actDetails');
  if (detailsBox) detailsBox.style.display = '';

  hideReminderActions();
  if (item.is_group_session || item.status === 'GROUP') {
    openGroupSessionDetails(item);
    return;
  }
  if (isReminder(item)) {
    openReminderDetails(item);
    return;
  }
  if (item.status === 'BLOCKED') {
    openBlockModal(null, item);
    return;
  }

  if (isUnscheduled(item)) {
    document.getElementById('actTitle').textContent = item.customer_name || 'Χωρίς όνομα';
    document.getElementById('actDetails').innerHTML = `
      <div>
        <p class="guide-note" style="margin-top:0;">Δεν έχει κλείσει ακόμα μέρα και ώρα. Όταν τις ορίσεις, μπαίνει στο ημερολόγιο. Αν έχεις βάλει email, ενημερώνεται και ο πελάτης.</p>
        <div class="detail-row"><span class="detail-k">Τηλέφωνο</span> <strong class="detail-v">${escapeHtml(item.customer_phone || '-')}</strong></div>
        <div class="form-group" style="margin:1.15rem 0 0;">
          <label for="bucketServiceSelect">Υπηρεσία</label>
          <select class="field" id="bucketServiceSelect" onchange="syncBucketCustomDuration()">${bucketServiceOptionsHtml(item.service_name, item.duration)}</select>
          <div class="form-group" id="bucketDurationGroup" style="margin:1.15rem 0 0;" ${isCustomSession(item.service_name) ? '' : 'hidden'}>
            <label for="bucketCustomDuration">Διάρκεια</label>
            <select class="field" id="bucketCustomDuration">${durationOptionHtml(isCustomSession(item.service_name) ? (Number(item.duration) || 60) : 60)}</select>
          </div>
          <p class="muted" style="margin:0.35rem 0 0;">Μπορείς να την αλλάξεις πριν το βάλεις σε μέρα.</p>
        </div>
        ${notesDetailRow(item)}
        <div class="form-group" style="margin:1.15rem 0 0;">
          <label for="bucketCustomerEmail">Email πελάτη (προαιρετικό)</label>
          <input class="field" type="email" id="bucketCustomerEmail" value="${escapeHtml(item.customer_email || '')}" placeholder="για επιβεβαίωση όταν μπει στο πρόγραμμα" maxlength="120">
          <p class="muted" style="margin:0.35rem 0 0;">Αν δεν έχει email, ενημέρωσέ τον κατ’ ιδίαν (τηλ./μήνυμα) αφού το βάλεις σε μέρα.</p>
        </div>
      </div>
    `;
    const rescheduleHint = document.getElementById('rescheduleHint');
    if (rescheduleHint) rescheduleHint.textContent = 'Διάλεξε μέρα και ώρα για να μπει στο ημερολόγιο.';
    const storedDate = String(item.date || '').trim();
    document.getElementById('rescheduleDate').value = /^\d{4}-\d{2}-\d{2}$/.test(storedDate) ? storedDate : '';
    rescheduleClock.outside = false;
    setRescheduleTimeValue('');
    hideNoShowChoice();
    const immediateBox = document.getElementById('rescheduleImmediate');
    if (immediateBox) {
      immediateBox.checked = true;
      const immLabel = immediateBox.closest('label');
      if (immLabel) immLabel.style.display = 'none';
    }
    document.getElementById('btnApprove').style.display = 'none';
    document.getElementById('btnReject').style.display = 'none';
    document.getElementById('btnCancelAppt').style.display = 'none';
    const captureBtn = document.getElementById('btnHoldCapture');
    const refundBtn = document.getElementById('btnHoldRefund');
    if (captureBtn) captureBtn.style.display = 'none';
    if (refundBtn) refundBtn.style.display = 'none';
    document.getElementById('reasonGroup').style.display = 'none';
    document.getElementById('actReason').value = '';
    document.getElementById('rescheduleGroup').style.display = 'grid';
    const editGroup = document.getElementById('editApptGroup');
    if (editGroup) editGroup.style.display = 'none';
    const editBtn = document.getElementById('btnEditAppt');
    if (editBtn) {
      editBtn.style.display = 'inline-flex';
      editBtn.innerHTML = '<i data-lucide="pencil" size="16"></i> Επεξεργασία';
    }
    const rescheduleBtn = document.getElementById('btnReschedule');
    rescheduleBtn.style.display = 'inline-flex';
    rescheduleBtn.innerHTML = '<i data-lucide="calendar-plus" size="16"></i> Βάλε σε μέρα';
    const deleteBtn = document.getElementById('btnDeleteAppt');
    deleteBtn.style.display = 'inline-flex';
    deleteBtn.innerHTML = '<i data-lucide="trash-2" size="16"></i> Διαγραφή';
    openModal('actionModal');
    renderRescheduleTimePicker();
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  const past = isPastAppointment(item);
  const pastPendingApprove = past && (item.status === 'PENDING' || item.status === 'WAITLIST');
  const pastNote = past
    ? (pastPendingApprove
      ? '<p class="guide-note guide-note-warn">Αυτή η έγκριση αφορά ραντεβού στο παρελθόν. Δεν θα φύγει email έγκρισης (θα μιλούσε για παρελθοντική ώρα). Μπορείς να στείλεις μόνο το email αξιολόγησης.</p>'
      : '<div class="detail-row"><span class="detail-k">Ετικέτα</span> <strong class="detail-v">Παρελθόν</strong></div>')
    : '';

  const waitlistNote = item.status === 'WAITLIST'
    ? '<p class="guide-note">Ουρά ακύρωσης — δεν κλείνει ώρα. Επικοινώνησε και όρισε εσύ πότε βολεύει. Αν ανοίξει θέση, εσύ επιλέγεις αν θα στείλεις πρόταση.</p>'
    : '';
  const paired = item.paired_appointment_id
    ? allAppointments.find((a) => a.id === item.paired_appointment_id)
    : null;
  const pairNote = paired
    ? (item.status === 'WAITLIST'
      ? `<p class="guide-note">Συνδεδεμένο με κύριο ραντεβού: <strong>${escapeHtml(formatGreekDate(paired.date))}${paired.start_time ? ` · ${escapeHtml(String(paired.start_time).slice(0, 5))}` : ''}</strong> (${escapeHtml(statusLabel(paired.status))}). Αν αποδεχτεί πρόταση λίστας, το κύριο ακυρώνεται. Ισχύει έως 1 μέρα πριν το κύριο.</p>`
      : `<p class="guide-note">Έχει και λίστα αναμονής για <strong>${escapeHtml(formatGreekDate(paired.date))}</strong> (${escapeHtml(statusLabel(paired.status))}).</p>`)
    : '';
  const holdFailed = (item.hold_status || '') === 'failed';
  const requestNote = holdFailed
    ? '<p class="guide-note guide-note-warn">Εκκρεμές λόγω αδυναμίας εγγύησης. Η κάρτα δεν δέχτηκε τη δέσμευση. Ενημερώθηκαν ο πελάτης και εσύ. Η έγκριση το κρατάει χωρίς εγγύηση.</p>'
    : '';
  const noEmail = item.status !== 'BLOCKED' && !(item.customer_email || '').trim();
  const emailNote = noEmail
    ? '<p class="guide-note guide-note-warn">Χωρίς email: δεν στέλνονται σύνδεσμος ακύρωσης, πρόταση ώρας ή υπενθύμιση. Μόνο τηλέφωνο / άμεση εφαρμογή.</p>'
    : '';
  const hold = item.hold_status || '';
  const holdRiskNote = hold === 'authorized' && (item.status === 'BOOKED' || item.status === 'CONFIRMED')
    ? (isPastAppointment(item)
      ? '<p class="guide-note">Η εγγύηση είναι δεσμευμένη. «Ακύρωση · χωρίς χρέωση» την αποδεσμεύει. «Δεν προσήλθε» τη χρεώνει.</p>'
      : '<p class="guide-note">Εγγύηση δεσμευμένη. Αν δεν έρθει, πάτα «Δεν προσήλθε» (χρεώνει). Χωρίς ενέργεια μετά τη μέρα, απελευθερώνεται αυτόματα.</p>')
    : (isPastAppointment(item) && hold === 'captured' && (item.status === 'BOOKED' || item.status === 'CONFIRMED')
      ? '<p class="guide-note">Η πληρωμή έχει χρεωθεί. Η ακύρωση την επιστρέφει, χωρίς χρέωση στον πελάτη.</p>'
      : '');

  document.getElementById('actTitle').innerHTML = item.status === 'BLOCKED'
    ? escapeHtml(blockedLabel(item))
    : `<button type="button" class="client-name-btn" onclick="openClientDrawer('${jsString(item.customer_phone || '')}', '${jsString(item.customer_name || '')}', '${jsString(item.customer_email || '')}')">${escapeHtml(item.customer_name || 'Ραντεβού')}</button>`;
  const contactForPhone = findContactForAppointment(item);
  const contactPhoneLine = contactForPhone
    ? [contactForPhone.phone, contactForPhone.phone_alt].map((v) => String(v || '').trim()).filter(Boolean).join(' · ')
    : '';
  const bookingPhone = String(item.customer_phone || '').trim();
  const phoneDetail = contactPhoneLine || bookingPhone || '-';
  const phoneDetailNote = (contactPhoneLine && bookingPhone && !phonesMatchLocal(contactForPhone.phone, bookingPhone)
    && !phonesMatchLocal(contactForPhone.phone_alt, bookingPhone))
    ? `<div class="detail-row"><span class="detail-k">Σε αυτή την κράτηση</span> <strong class="detail-v">${escapeHtml(bookingPhone)}</strong></div>`
    : '';
  document.getElementById('actDetails').innerHTML = `
    <div>
      <div class="detail-row"><span class="detail-k">Ημερομηνία</span> <strong class="detail-v">${escapeHtml(formatGreekDate(item.date))}</strong></div>
      <div class="detail-row"><span class="detail-k">Ώρα</span> <strong class="detail-v">${waitlistNeedsTime(item) ? 'χωρίς συγκεκριμένη ώρα' : `${escapeHtml(item.start_time || '-')} – ${escapeHtml(item.end_time || '-')}`}</strong></div>
      <div class="detail-row"><span class="detail-k">Τηλέφωνο</span> <strong class="detail-v">${escapeHtml(phoneDetail)}</strong></div>
      ${phoneDetailNote}
      <div class="detail-row"><span class="detail-k">Email</span> <strong class="detail-v">${escapeHtml(item.customer_email || '-')}</strong></div>
      ${extraDetailRows(item)}
      <div class="detail-row"><span class="detail-k">Υπηρεσία</span> <strong class="detail-v">${escapeHtml(item.service_name || '-')}${item.duration ? ` · ${escapeHtml(String(item.duration))} λεπτά` : ''}</strong></div>
      ${notesDetailRow(item)}
      ${item.proposed_date && item.propose_token ? `<div class="detail-row"><span class="detail-k">Πρόταση</span> <strong class="detail-v">${escapeHtml(formatGreekDate(item.proposed_date))} · ${escapeHtml((item.proposed_start_time || '').slice(0, 5))} (εκκρεμεί αποδοχή)</strong></div>` : ''}
      <div class="detail-row"><span class="detail-k">Κατάσταση</span> <strong class="detail-v">${escapeHtml(statusLabel(item.status))}</strong></div>
      ${holdLabel(item.hold_status, item) ? `<div class="detail-row"><span class="detail-k">Κάρτα</span> <strong class="detail-v">${escapeHtml(holdLabel(item.hold_status, item))}${item.hold_cents ? ` · ${(Number(item.hold_cents) / 100).toFixed(2)}€` : ''}</strong></div>` : ''}
      ${phoneConflictHtml(item)}
      ${pastNote}
      ${emailNote}
      ${holdRiskNote}
      ${waitlistNote}
      ${pairNote}
      ${requestNote}
    </div>
  `;
  if (!shopCustomers.length) {
    loadCustomers().then(() => {
      if (selectedEventId !== item.id) return;
      if (!appointmentPhoneConflict(item)) return;
      const box = document.getElementById('phoneConflictBox');
      if (box) return;
      openAppointmentDetails(item);
    });
  }
  const rescheduleHint = document.getElementById('rescheduleHint');
  if (rescheduleHint) {
    if (item.status === 'CANCELLED' || item.status === 'REJECTED') {
      rescheduleHint.textContent = 'Διάλεξε νέα μέρα/ώρα — το ραντεβού ξαναγίνεται εγκεκριμένο (πράσινο).';
    } else if (needsDayOrTime(item)) {
      rescheduleHint.textContent = 'Διάλεξε σε ποια μέρα και ώρα θα μπει αυτό το ραντεβού.';
    } else {
      rescheduleHint.textContent = 'Πρότεινε νέα ώρα στον πελάτη. Μπαίνει στο πρόγραμμα ως εκκρεμές. Ο πελάτης πρέπει να αποδεχτεί τη νέα ώρα στο email που θα του σταλεί για να γίνει εγκεκριμένη.';
    }
  }
  document.getElementById('rescheduleDate').value = item.proposed_date || item.date || '';
  setRescheduleTimeValue(item.proposed_start_time || item.start_time || '');
  hideNoShowChoice();
  const immediateBox = document.getElementById('rescheduleImmediate');
  const reviveItem = item.status === 'CANCELLED' || item.status === 'REJECTED';
  if (immediateBox) {
    immediateBox.checked = waitlistNeedsTime(item) || reviveItem || !(item.customer_email || '').trim();
    const immLabel = immediateBox.closest('label');
    if (immLabel) immLabel.style.display = reviveItem ? 'none' : '';
  }
  const actionable = item.status === 'PENDING' || item.status === 'WAITLIST';
  const approved = item.status === 'BOOKED' || item.status === 'CONFIRMED';
  const historyItem = past || item.status === 'REJECTED' || item.status === 'CANCELLED' || item.status === 'NO_SHOW';
  const missingSlot = needsDayOrTime(item);
  document.getElementById('btnApprove').style.display = (item.status === 'BLOCKED' || approved || missingSlot || item.status === 'CANCELLED' || item.status === 'REJECTED' || item.status === 'NO_SHOW') ? 'none' : 'inline-flex';
  document.getElementById('btnReject').style.display = actionable && !past ? 'inline-flex' : 'none';
  const pastFeedbackWrap = document.getElementById('pastApproveFeedbackWrap');
  const pastFeedbackBox = document.getElementById('pastApproveFeedback');
  const canSendPastFeedback = pastPendingApprove
    && !missingSlot
    && !!(item.customer_email || '').trim()
    && ((currentTenantData && currentTenantData.features) ? currentTenantData.features.feedback !== false : true);
  if (pastFeedbackWrap) pastFeedbackWrap.style.display = canSendPastFeedback ? '' : 'none';
  if (pastFeedbackBox) pastFeedbackBox.checked = canSendPastFeedback;
  const cancelBtn = document.getElementById('btnCancelAppt');
  cancelBtn.style.display = approved ? 'inline-flex' : 'none';
  cancelBtn.textContent = past ? 'Ακύρωση · χωρίς χρέωση' : 'Ακύρωση ραντεβού';
  const captureBtn = document.getElementById('btnHoldCapture');
  const refundBtn = document.getElementById('btnHoldRefund');
  const noShowBtn = document.getElementById('btnNoShow');
  const noShowWaiveBtn = document.getElementById('btnNoShowWaive');
  const startMs = appointmentStartMsLocal(item);
  const canNoShow = approved && startMs && Date.now() >= startMs - 30 * 60 * 1000 && item.status !== 'NO_SHOW';
  if (noShowBtn) {
    noShowBtn.style.display = canNoShow ? 'inline-flex' : 'none';
    noShowBtn.innerHTML = hold === 'authorized'
      ? '<i data-lucide="user-x" size="16"></i> Δεν προσήλθε · χρέωση'
      : '<i data-lucide="user-x" size="16"></i> Δεν προσήλθε';
  }
  // Opt-out χωρίς χρέωση μόνο όταν υπάρχει authorized εγγύηση
  if (noShowWaiveBtn) noShowWaiveBtn.style.display = (canNoShow && hold === 'authorized') ? 'inline-flex' : 'none';
  hideNoShowChoice();
  // Χρέωση εγγύησης μόνο όταν υπάρχει authorized και δεν δείχνουμε ήδη το «Δεν προσήλθε»
  if (captureBtn) captureBtn.style.display = (!canNoShow && hold === 'authorized') ? 'inline-flex' : 'none';
  if (refundBtn) {
    refundBtn.style.display = hold === 'captured' ? 'inline-flex' : 'none';
    if (item.group_session_key && hold === 'captured') {
      const seatEur = Number(item.seat_cents) > 0
        ? (Number(item.seat_cents) / 100).toFixed(2)
        : '';
      refundBtn.innerHTML = seatEur
        ? `<i data-lucide="undo-2" size="16"></i> Επιστροφή θέσης · ${seatEur}€`
        : '<i data-lucide="undo-2" size="16"></i> Μερική επιστροφή θέσης';
    }
  }
  const deleteBtn = document.getElementById('btnDeleteAppt');
  deleteBtn.style.display = canDeleteAppointment(item) ? 'inline-flex' : 'none';
  deleteBtn.innerHTML = historyItem
    ? '<i data-lucide="trash-2" size="16"></i> Διαγραφή'
    : '<i data-lucide="trash-2" size="16"></i> Διαγραφή οριστικά';
  const canReschedule = item.status !== 'BLOCKED' && item.status !== 'NO_SHOW' && !past && !item.group_session_key;
  document.getElementById('rescheduleGroup').style.display = 'none';
  const editGroup = document.getElementById('editApptGroup');
  if (editGroup) editGroup.style.display = 'none';
  const editBtn = document.getElementById('btnEditAppt');
  if (editBtn) {
    // Όχι στο πρώτο πάνελ έγκρισης/απόρριψης — μόνο μετά (BOOKED / REJECTED / CANCELLED / …)
    const canEditAppt = !actionable && item.status !== 'BLOCKED';
    editBtn.style.display = canEditAppt ? 'inline-flex' : 'none';
    editBtn.innerHTML = '<i data-lucide="pencil" size="16"></i> Επεξεργασία';
  }
  const rescheduleBtn = document.getElementById('btnReschedule');
  rescheduleBtn.style.display = canReschedule ? 'inline-flex' : 'none';
  rescheduleBtn.innerHTML = waitlistNeedsTime(item)
    ? '<i data-lucide="calendar-plus" size="16"></i> Βάλε σε μέρα'
    : (reviveItem
      ? '<i data-lucide="calendar-check" size="16"></i> Νέα ώρα · επανενεργοποίηση'
      : '<i data-lucide="clock" size="16"></i> Αλλαγή ώρας');
  // Μήνυμα προς πελάτη: μόνο σε εκκρεμές (απόρριψη/έγκριση με σχόλιο). Σε εγκεκριμένο δεν χρησιμεύει.
  document.getElementById('reasonGroup').style.display = actionable ? 'block' : 'none';
  document.getElementById('actReason').value = actionable ? (item.status_reason || '') : '';
  openModal('actionModal');
  if (!accountPaused() && missingSlot && canReschedule && !(opts && opts.parent)) setRescheduleEditorUi(true);
  applyPausedUi();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function jsString(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, '\\\'')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\u0022')
    .replace(/&/g, '\\u0026')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
}

async function withLock(fn) {
  if (actionLock) return;
  actionLock = true;
  try {
    await fn();
  } finally {
    actionLock = false;
  }
}

function statusQueueLabel(status) {
  if (status === 'BOOKED') return 'Έγκριση';
  if (status === 'REJECTED') return 'Απόρριψη';
  if (status === 'CANCELLED') return 'Ακύρωση';
  return 'Ενημέρωση';
}

async function applyOptimisticStatus(id, status, reason) {
  const idx = allAppointments.findIndex((a) => a.id === id);
  if (idx < 0) return null;
  const prev = allAppointments[idx];
  const next = Object.assign({}, prev, {
    status,
    status_reason: reason || prev.status_reason || ''
  });
  allAppointments[idx] = next;
  await applyAppointmentsData(allAppointments, { offline: true });
  await saveOfflineSnapshot({ appointments: allAppointments, settings: currentTenantData });
  return prev;
}

async function queueStatusUpdate(id, status, reason, extra, previous) {
  await enqueueOutbox({
    path: `/api/${currentBusinessCode}/admin/update-status`,
    method: 'POST',
    body: { id, status, reason, ...(extra || {}) },
    label: statusQueueLabel(status)
  });
  setAppOffline(true);
  pendingCalendarRevert = null;
  closeModal('actionModal');
  lastUndo = previous ? { type: 'status', id: previous.id, status: previous.status } : null;
  showToast('Αποθηκεύτηκε χωρίς σύνδεση. Θα σταλεί όταν επανέλθει το δίκτυο.');
}

async function updateStatus(status, extra) {
  await withLock(async () => {
    const reason = (document.getElementById('actReason').value || '').trim();
    const current = allAppointments.find((a) => a.id === selectedEventId);
    if (status === 'BOOKED' && needsDayOrTime(current)) {
      showToast('Πρώτα βάλε μέρα και ώρα, μετά έγκρινε.', true);
      setRescheduleEditorUi(true);
      return;
    }
    const queueable = status === 'BOOKED' || status === 'REJECTED' || status === 'CANCELLED';
    try {
      // Αν είναι ανοιχτό το παράθυρο αλλαγής ώρας με νέα τιμή, εφάρμοσέ την πριν την έγκριση
      if (status === 'BOOKED' && current) {
        const group = document.getElementById('rescheduleGroup');
        if (group && group.style.display === 'grid') {
          const date = document.getElementById('rescheduleDate')?.value || '';
          const time = getRescheduleTimeValue();
          const curDate = String(current.date || '');
          const curTime = String(current.start_time || '').slice(0, 5);
          if (date && time && (date !== curDate || time !== curTime)) {
            if (isAppOffline()) {
              showToast('Η αλλαγή ώρας θέλει σύνδεση. Έγκρινε χωρίς αλλαγή ώρας ή δοκίμασε όταν επανέλθει.', true);
              return;
            }
            const moved = await rescheduleAppointment(time, { immediate: true, keepOpen: true, silent: true, skipLock: true });
            if (!moved) return;
          }
        }
      }
      if (queueable && isAppOffline()) {
        const previous = await applyOptimisticStatus(selectedEventId, status, reason);
        await queueStatusUpdate(selectedEventId, status, reason, extra, previous);
        return;
      }
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/update-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedEventId, status, reason, ...(extra || {}) })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.overlap) {
        showOverlapBox(data.error || 'Το slot είναι κατειλημμένο.', data.suggestions || [], async (slot) => {
          setRescheduleTimeValue(slot);
          await rescheduleAppointment(slot, { immediate: true, keepOpen: true, skipLock: true });
          await approveAppointment();
        });
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Σφάλμα ενημέρωσης');
      pendingCalendarRevert = null;
      closeModal('actionModal');
      lastUndo = current ? { type: 'status', id: current.id, status: current.status } : null;
      let statusToast = status === 'CANCELLED' ? 'Το ραντεβού ακυρώθηκε.' : 'Η κατάσταση ενημερώθηκε.';
      if (status === 'BOOKED' && current && isPastAppointment(current)) {
        statusToast = data.feedback_sent
          ? 'Εγκρίθηκε (παρελθόν). Στάλθηκε email αξιολόγησης.'
          : 'Εγκρίθηκε (παρελθόν). Χωρίς email έγκρισης.';
      }
      showToast(statusToast, false, true);
      if (status === 'CANCELLED' && data.waitlist_offer) showWaitlistOffer(data.waitlist_offer);
      fetchAppointments();
    } catch (e) {
      if (queueable && isNetworkError(e)) {
        const previous = await applyOptimisticStatus(selectedEventId, status, reason);
        await queueStatusUpdate(selectedEventId, status, reason, extra, previous || current);
        return;
      }
      if (e.message !== 'Unauthorized') showToast(e.message || 'Σφάλμα ενημέρωσης.', true);
    }
  });
}

function holdLabel(status, item) {
  if (status === 'captured' && item && item.pay_mode === 'online') return 'Πληρωμένη online';
  return {
    awaiting_card: 'Αναμονή κάρτας',
    authorized: 'Δεσμευμένη εγγύηση — χρέωση μόνο με «Δεν προσήλθε»',
    card_saved: 'Κάρτα αποθηκευμένη (δέσμευση αργότερα)',
    captured: 'Εγγύηση χρεωμένη',
    released: 'Εγγύηση αποδεσμευμένη',
    refunded: 'Επιστράφηκε',
    failed: 'Αδυναμία εγγύησης — η κάρτα δεν δέχτηκε τη δέσμευση'
  }[status] || '';
}

function atRiskAuthorizedHolds() {
  return (allAppointments || []).filter((item) => (
    item.hold_status === 'authorized'
    && (item.status === 'BOOKED' || item.status === 'CONFIRMED')
    && isPastAppointment(item)
  ));
}

function renderHoldRiskBanner() {
  const banner = document.getElementById('holdRiskBanner');
  const text = document.getElementById('holdRiskText');
  if (!banner || !text) return;
  const rows = atRiskAuthorizedHolds();
  if (!rows.length) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  const names = rows.slice(0, 3).map((r) => r.customer_name || 'Πελάτης').join(', ');
  const more = rows.length > 3 ? ` (+${rows.length - 3})` : '';
  text.textContent = `${rows.length} δεσμευμένη${rows.length === 1 ? '' : 'ες'} εγγύηση${rows.length === 1 ? '' : 'ες'} σε παρελθόντα ραντεβού (${names}${more}). Πάτα «Δεν προσήλθε» για χρέωση — αλλιώς απελευθερώνονται αυτόματα.`;
}

async function settleHold(action) {
  await withLock(async () => {
    try {
      const item = (allAppointments || []).find((row) => row && row.id === selectedEventId);
      const body = { id: selectedEventId, action };
      if (action === 'refund' && item && item.group_session_key) {
        const suggested = Number(item.seat_cents) > 0
          ? Number(item.seat_cents)
          : Number(item.hold_cents) || 0;
        const euros = suggested > 0 ? (suggested / 100).toFixed(2) : '';
        const ok = window.confirm(
          euros
            ? `Επιστροφή ${euros}€ για αυτή τη θέση group;`
            : 'Μερική επιστροφή για αυτή τη θέση group;'
        );
        if (!ok) return;
        if (suggested > 0) body.amount_cents = suggested;
        body.partial = true;
      }
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/hold`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Η κάρτα δεν ενημερώθηκε.');
      closeModal('actionModal');
      const text = action === 'refund' ? 'Η επιστροφή καταχωρήθηκε.' : (action === 'capture' ? 'Η εγγύηση χρεώθηκε.' : 'Η εγγύηση αποδεσμεύτηκε.');
      showToast(text);
      fetchAppointments();
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message || 'Η κάρτα δεν ενημερώθηκε.', true);
    }
  });
}

function paymentRows() {
  return (allAppointments || []).filter((item) => {
    const hold = String(item.hold_status || '');
    return hold && hold !== 'none' && hold !== 'awaiting_card';
  }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.start_time || '').localeCompare(String(a.start_time || '')));
}

async function refreshQuestionBadge() {
  if (!currentBusinessCode) return;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/questions`);
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const rows = Array.isArray(data.questions) ? data.questions : [];
    window.__qbQuestions = rows;
    const dot = document.getElementById('questionUnreadDot');
    const open = rows.filter((row) => !row.replied_at).length;
    if (dot) dot.hidden = open < 1;
    syncMobileMoreMarks();
    if (document.getElementById('questionsModal')?.style.display === 'flex') renderQuestions();
  } catch (err) {}
}

function syncMobileMoreMarks() {
  const questions = (window.__qbQuestions || []).filter((row) => !row.replied_at).length;
  const support = Number(currentTenantData && currentTenantData.support_unread) || 0;
  const qDot = document.getElementById('mobileQuestionDot');
  const qBtn = document.getElementById('mobileQuestionsBtn');
  if (qDot) qDot.hidden = questions < 1;
  if (qBtn) qBtn.classList.toggle('has-unread', questions > 0);
  const moreDot = document.getElementById('mobileMoreDot');
  const moreBtn = document.getElementById('mobileMoreBtn');
  // Dot στο Περισσότερα για μηνύματα / υποστήριξη (το feedback έχει δικό του κουμπί στο dock).
  if (moreDot) moreDot.hidden = !(questions > 0 || support > 0);
  if (moreBtn) {
    moreBtn.classList.toggle('has-unread', questions > 0 || support > 0);
    moreBtn.classList.toggle('has-fresh-feedback', false);
  }
}

function openQuestionsModal(focusId) {
  window.__qbQuestionFocus = /^q_[0-9]+$/.test(String(focusId || '')) ? String(focusId) : '';
  openModal('questionsModal');
  const list = document.getElementById('questionsList');
  if (list && !(window.__qbQuestions || []).length) list.innerHTML = '<p class="muted">Φόρτωση…</p>';
  refreshQuestionBadge();
}

function questionStamp(iso) {
  if (!iso) return '';
  const when = new Date(iso);
  if (!Number.isFinite(when.getTime())) return '';
  return when.toLocaleString('el-GR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function renderQuestions() {
  const list = document.getElementById('questionsList');
  if (!list) return;
  const rows = window.__qbQuestions || [];
  const drafts = {};
  const openBoxes = new Set();
  list.querySelectorAll('[data-mail-for]').forEach((box) => {
    drafts[box.getAttribute('data-mail-for')] = box.value;
  });
  list.querySelectorAll('[data-mail-box]').forEach((box) => {
    if (!box.hidden) openBoxes.add(box.getAttribute('data-mail-box'));
  });
  if (!rows.length) {
    list.innerHTML = '<p class="muted">Δεν έχει έρθει μήνυμα από τη φόρμα.</p>';
    return;
  }
  const focus = window.__qbQuestionFocus || '';
  list.innerHTML = rows.map((row) => {
    const when = questionStamp(row.created_at);
    const id = escapeHtml(row.id);
    const email = escapeHtml(row.customer_email || '');
    const sentWhen = questionStamp(row.replied_at);
    const replied = row.reply_body
      ? `<div class="question-sent"><div class="question-sent-label">Η απάντηση που έστειλες${sentWhen ? ' · ' + escapeHtml(sentWhen) : ''}</div><p>${escapeHtml(row.reply_body)}</p></div>`
      : '';
    const mailOpen = focus === row.id || openBoxes.has(row.id) ? '' : 'hidden';
    const draft = escapeHtml(drafts[row.id] || '');
    return `<article class="apt-row question-card${focus === row.id ? ' is-focus' : ''}" data-question-id="${id}" style="display:block;">
      <div style="font-weight:700;">
        <button type="button" class="question-email" data-open-mail="${id}">${email || 'Χωρίς email'}</button>${row.customer_phone ? ' · ' + escapeHtml(row.customer_phone) : ''}
      </div>
      <div class="apt-row-meta">${escapeHtml(when)} · #${escapeHtml(row.code || '')}</div>
      <p style="margin:0.45rem 0 0; white-space:pre-wrap;">${escapeHtml(row.body || '')}</p>
      ${replied}
      <div class="support-reply" data-mail-box="${id}" ${mailOpen} style="margin-top:0.55rem;">
        <p class="muted" style="margin:0 0 0.35rem;">Γράψε την απάντηση. Φεύγει το ίδιο email είτε από εδώ είτε από το Telegram.</p>
        <textarea class="field" rows="3" maxlength="4000" data-mail-for="${id}" placeholder="Η απάντηση">${draft}</textarea>
        <button type="button" class="btn paused-lock" data-send-mail="${id}" style="margin-top:0.4rem;">Αποστολή</button>
      </div>
    </article>`;
  }).join('');
  const openMailBox = (id) => {
    const box = list.querySelector(`[data-mail-box="${id}"]`);
    if (!box) return;
    box.hidden = false;
    box.querySelector('textarea')?.focus();
  };
  list.querySelectorAll('.question-card').forEach((card) => {
    card.addEventListener('click', (event) => {
      if (event.target.closest('.support-reply')) return;
      openMailBox(card.getAttribute('data-question-id'));
    });
  });
  list.querySelectorAll('[data-open-mail]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      openMailBox(btn.getAttribute('data-open-mail'));
    });
  });
  list.querySelectorAll('[data-send-mail]').forEach((btn) => {
    btn.addEventListener('click', () => sendCustomerMail(btn.getAttribute('data-send-mail'), btn));
  });
  if (focus) {
    const card = list.querySelector(`[data-question-id="${focus}"]`);
    if (card) {
      card.scrollIntoView({ block: 'center' });
      window.__qbQuestionFocus = '';
    }
  }
  applyPausedUi();
}

async function sendCustomerMail(id, btn) {
  if (denyIfPaused()) return;
  const box = document.querySelector(`[data-mail-for="${id}"]`);
  const body = (box && box.value || '').trim();
  if (!body) {
    showToast('Γράψε το email.', true);
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/questions/mail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, body })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Το email δεν στάλθηκε.');
    showToast('Το email στάλθηκε στον πελάτη.');
    await refreshQuestionBadge();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Το email δεν στάλθηκε.', true);
    if (btn) btn.disabled = false;
  }
}

async function sendQuestionReply(id, btn) {
  if (denyIfPaused()) return;
  const box = document.querySelector(`[data-reply-for="${id}"]`);
  const body = (box && box.value || '').trim();
  if (!body) {
    showToast('Γράψε την απάντηση.', true);
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/questions/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, body })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Το email δεν στάλθηκε.');
    showToast('Η απάντηση στάλθηκε με email.');
    await refreshQuestionBadge();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Το email δεν στάλθηκε.', true);
    if (btn) btn.disabled = false;
  }
}

function openPaymentsModal() {
  const filter = document.getElementById('paymentsFilter');
  if (filter) filter.value = 'all';
  renderPaymentsList();
  openModal('paymentsModal');
  loadShopNet();
  lucide.createIcons();
}

async function loadShopNet() {
  const el = document.getElementById('paymentsNet');
  if (!el || !currentBusinessCode) return;
  const from = (document.getElementById('paymentsExportFrom') || {}).value || '';
  const to = (document.getElementById('paymentsExportTo') || {}).value || '';
  const range = from || to ? ` (${from || '…'} – ${to || '…'})` : '';
  el.innerHTML = '<strong>Καθαρά έσοδα</strong><span class="payments-net-sum">…</span>';
  try {
    const params = new URLSearchParams({ format: 'json', mode: 'accountant', by: 'settled' });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/payments/export?${params}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Τα έσοδα δεν φορτώθηκαν.');
    const totals = data.totals || {};
    el.innerHTML = `<strong>Καθαρά έσοδα${escapeHtml(range)}</strong><span class="payments-net-sum">${escapeHtml(totals.net_eur || '0.00')} €</span><small>Χρεώσεις ${escapeHtml(totals.income_eur || '0.00')} € · επιστροφές ${escapeHtml(totals.refund_eur || '0.00')} €</small>`;
  } catch (err) {
    el.innerHTML = `<strong>Καθαρά έσοδα</strong><small>${escapeHtml(err.message || 'Δεν φορτώθηκαν.')}</small>`;
  }
}

function renderPaymentsList() {
  const wrap = document.getElementById('paymentsList');
  if (!wrap) return;
  const filter = (document.getElementById('paymentsFilter') || {}).value || 'all';
  let rows = paymentRows();
  if (filter !== 'all') rows = rows.filter((item) => item.hold_status === filter);
  if (!rows.length) {
    wrap.innerHTML = '<p class="guide-note">Δεν υπάρχουν ακόμη κινήσεις κάρτας.</p>';
    return;
  }
  wrap.innerHTML = rows.map((item) => {
    const amount = item.hold_cents ? `${(Number(item.hold_cents) / 100).toFixed(2)}€` : '—';
    const mode = item.pay_mode === 'online' ? 'Online' : (item.pay_mode === 'shop' ? 'Κατάστημα' : '');
    return `<button type="button" class="apt-row payment-row" onclick="openPaymentAppointment('${jsString(item.id)}')">
      <div>
        <strong>${escapeHtml(item.customer_name || 'Πελάτης')}</strong>
        <div style="color:var(--text-muted);font-size:0.82rem;margin-top:0.15rem;">${escapeHtml(formatGreekDate(item.date))} · ${escapeHtml(item.start_time || '')} · ${escapeHtml(item.service_name || '')}</div>
      </div>
      <div class="payment-meta">
        <span>${escapeHtml(holdLabel(item.hold_status, item))}</span>
        <strong>${escapeHtml(amount)}</strong>
        ${mode ? `<span class="payment-mode">${escapeHtml(mode)}</span>` : ''}
      </div>
    </button>`;
  }).join('');
}

function openPaymentAppointment(id) {
  closeModal('paymentsModal');
  const item = (allAppointments || []).find((row) => row.id === id);
  if (item) openAppointmentDetails(item);
}

async function exportPaymentsCsv() {
  const from = (document.getElementById('paymentsExportFrom') || {}).value || '';
  const to = (document.getElementById('paymentsExportTo') || {}).value || '';
  const params = new URLSearchParams({ format: 'csv', mode: 'accountant', by: 'settled' });
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/payments/export?${params.toString()}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Η εξαγωγή απέτυχε');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payments-${currentBusinessCode || 'shop'}-${from || 'all'}-${to || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Η εξαγωγή για λογιστή κατέβηκε.');
  } catch (e) {
    if (e.message !== 'Unauthorized') showToast(e.message || 'Η εξαγωγή απέτυχε.', true);
  }
}

async function exportAccountantNote() {
  const from = (document.getElementById('paymentsExportFrom') || {}).value || '';
  const to = (document.getElementById('paymentsExportTo') || {}).value || '';
  const params = new URLSearchParams({ format: 'json', mode: 'accountant', by: 'settled' });
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/payments/export?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Η εξαγωγή απέτυχε');
    const shop = (currentTenantData && currentTenantData.name) || currentBusinessCode || 'Κατάστημα';
    const t = data.totals || {};
    const holds = data.open_holds || {};
    const period = `${from || 'αρχή'} → ${to || 'σήμερα'}`;
    const lines = [
      'ΣΗΜΕΙΩΜΑ ΓΙΑ ΛΟΓΙΣΤΗ — QuickBook',
      `Κατάστημα: ${shop}`,
      `Κωδικός: ${currentBusinessCode || ''}`,
      `Περίοδος: ${period}`,
      '',
      `Χρεώσεις (captures): ${t.income_eur || '0.00'} €`,
      `Επιστροφές (refunds): ${t.refund_eur || '0.00'} €`,
      `Καθαρό: ${t.net_eur || '0.00'} €`,
      `Γραμμές ledger: ${t.rows || 0}`,
      '',
      `Ανοιχτές δεσμεύσεις κάρτας (ΔΕΝ είναι έσοδα): ${holds.count || 0} · ${((Number(holds.hold_cents) || 0) / 100).toFixed(2)} €`,
      '',
      'Σημειώσεις:',
      '- Τα ποσά προέρχονται από payment_ledger (μόνο capture / refund).',
      '- authorized / card_saved / released δεν δηλώνονται ως έσοδα.',
      '- Για ανάλυση ανά κίνηση χρησιμοποίησε το CSV εξαγωγής.',
      '',
      `Ημερομηνία έκδοσης: ${new Date().toLocaleString('el-GR')}`
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `simeioma-logisti-${currentBusinessCode || 'shop'}-${from || 'all'}-${to || 'all'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Το σημείωμα λογιστή κατέβηκε.');
  } catch (e) {
    if (e.message !== 'Unauthorized') showToast(e.message || 'Το σημείωμα απέτυχε.', true);
  }
}

function publicBookingUrl() {
  const code = String(currentBusinessCode || '').trim().toLowerCase();
  if (window.QBShopUrl && window.QBShopUrl.shopPublicUrl) {
    return window.QBShopUrl.shopPublicUrl(code);
  }
  return code
    ? `https://quickbook.gr/?business_code=${encodeURIComponent(code)}`
    : 'https://quickbook.gr/';
}

async function copyInstagramPack() {
  if (!currentBusinessCode) return;
  const name = (currentTenantData && currentTenantData.name) || 'το κατάστημα';
  const url = publicBookingUrl();
  const text = [
    `Κλείσε ραντεβού online στο ${name}`,
    '',
    url,
    '',
    'Διάλεξε ώρα από τον σύνδεσμο — χωρίς εγγραφή και χωρίς εφαρμογή.'
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    showToast('Αντιγράφηκε για Share.');
  } catch (err) {
    window.prompt('Αντίγραψε για Share:', text);
  }
}

function myQrThemeColor() {
  const fromTenant = String((currentTenantData && currentTenantData.brand_color) || '').trim();
  if (/^#[0-9a-fA-F]{6}$/i.test(fromTenant)) return fromTenant.toLowerCase();
  const fromCss = String(getComputedStyle(document.documentElement).getPropertyValue('--brand-color') || '').trim();
  if (/^#[0-9a-fA-F]{6}$/i.test(fromCss)) return fromCss.toLowerCase();
  return '#0f172a';
}

function myQrColor() {
  const value = String(document.getElementById('myQrColor')?.value || '').trim();
  return /^#[0-9a-fA-F]{6}$/i.test(value) ? value.toLowerCase() : myQrThemeColor();
}

function myQrTransparentOn() {
  return !!document.getElementById('myQrTransparent')?.checked;
}

function hexToRgbChannels(hex) {
  const raw = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return [15, 23, 42];
  return [0, 2, 4].map((i) => parseInt(raw.slice(i, i + 2), 16));
}

function recolorMyQrCanvas(src, { color, transparent }) {
  const w = src.width || src.naturalWidth || 240;
  const h = src.height || src.naturalHeight || 240;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(src, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const [cr, cg, cb] = hexToRgbChannels(color);
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
    if (lum > 200) {
      if (transparent) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      } else {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
      }
    } else {
      data[i] = cr;
      data[i + 1] = cg;
      data[i + 2] = cb;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

let myQrRenderTimer = 0;

function resetMyQrColor() {
  const color = document.getElementById('myQrColor');
  if (color) color.value = myQrThemeColor();
  renderMyQr(true);
}

function scheduleMyQrRender(force = false) {
  window.clearTimeout(myQrRenderTimer);
  myQrRenderTimer = window.setTimeout(() => renderMyQr(force), force ? 0 : 40);
}

function renderMyQr(force = false) {
  const box = document.getElementById('myQrBox');
  if (!box || !currentBusinessCode) return;
  const url = publicBookingUrl();
  const color = myQrColor();
  const transparent = myQrTransparentOn();
  if (
    !force
    && box.dataset.url === url
    && box.dataset.color === color
    && box.dataset.transparent === String(transparent)
    && box.querySelector('canvas, img')
  ) return;
  box.innerHTML = '';
  box.dataset.url = url;
  box.dataset.color = color;
  box.dataset.transparent = String(transparent);
  if (typeof QRCode === 'undefined') {
    box.textContent = url;
    return;
  }
  new QRCode(box, {
    text: url,
    width: 240,
    height: 240,
    colorDark: '#0f172a',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
  const src = box.querySelector('canvas') || box.querySelector('img');
  if (!src) return;
  const painted = recolorMyQrCanvas(src, { color, transparent });
  box.replaceChildren(painted);
}

function bindMyQrColorLive() {
  const color = document.getElementById('myQrColor');
  const transparent = document.getElementById('myQrTransparent');
  if (color && color.dataset.liveBound !== '1') {
    color.dataset.liveBound = '1';
    color.addEventListener('input', () => scheduleMyQrRender(true));
    color.addEventListener('change', () => renderMyQr(true));
  }
  if (transparent && transparent.dataset.liveBound !== '1') {
    transparent.dataset.liveBound = '1';
    transparent.addEventListener('change', () => renderMyQr(true));
  }
}

function openMyQr() {
  if (!currentBusinessCode) return;
  bindMyQrColorLive();
  if (typeof window.qbEnhanceColors === 'function') window.qbEnhanceColors(document.getElementById('myQrModal'));
  const color = document.getElementById('myQrColor');
  if (color) color.value = myQrThemeColor();
  const transparent = document.getElementById('myQrTransparent');
  if (transparent) transparent.checked = false;
  renderMyQr(true);
  const nameEl = document.getElementById('myQrName');
  if (nameEl) nameEl.textContent = (currentTenantData && currentTenantData.name) || '';
  openModal('myQrModal');
}

function myQrSource() {
  const box = document.getElementById('myQrBox');
  if (!box) return null;
  return box.querySelector('canvas') || box.querySelector('img');
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  });
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  const start = y - ((shown.length - 1) * lineHeight) / 2;
  shown.forEach((row, i) => ctx.fillText(row, x, start + i * lineHeight));
}

async function buildMyQrModuleCanvas(size) {
  const url = publicBookingUrl();
  if (!url || typeof QRCode === 'undefined') return null;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;';
  document.body.appendChild(host);
  try {
    new QRCode(host, {
      text: url,
      width: size,
      height: size,
      colorDark: '#0f172a',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    const src = host.querySelector('canvas') || host.querySelector('img');
    if (!src) return null;
    if (src.decode) {
      try { await src.decode(); } catch (err) {}
    }
    return recolorMyQrCanvas(src, {
      color: myQrColor(),
      transparent: myQrTransparentOn()
    });
  } finally {
    host.remove();
  }
}

async function myQrImageBlob() {
  const transparent = myQrTransparentOn();
  const color = myQrColor();
  if (transparent) {
    const qr = await buildMyQrModuleCanvas(640);
    if (!qr) return null;
    return new Promise((resolve) => qr.toBlob(resolve, 'image/png'));
  }
  const qr = await buildMyQrModuleCanvas(640);
  if (!qr) return null;
  if (document.fonts && document.fonts.load) {
    try { await document.fonts.load('700 46px "IBM Plex Sans"'); } catch (err) {}
  }
  const name = ((currentTenantData && currentTenantData.name) || 'QuickBook').trim();
  const canvas = document.createElement('canvas');
  const w = 900;
  const h = 1120;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 46px "IBM Plex Sans", sans-serif';
  wrapCanvasText(ctx, name, w / 2, 88, w - 120, 56);
  const qrSize = 640;
  const qrX = (w - qrSize) / 2;
  const qrY = 170;
  ctx.drawImage(qr, qrX, qrY, qrSize, qrSize);
  ctx.fillStyle = color;
  ctx.font = '600 34px "IBM Plex Sans", sans-serif';
  ctx.fillText('Κλείσε ραντεβού', w / 2, qrY + qrSize + 78);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 24px "IBM Plex Sans", sans-serif';
  ctx.fillText('Σκάναρε τον κωδικό', w / 2, qrY + qrSize + 124);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function myQrFileName() {
  const code = String(currentBusinessCode || 'quickbook').replace(/[^\w.-]+/g, '-');
  return myQrTransparentOn() ? `qr-${code}-transparent.png` : `qr-${code}.png`;
}

async function downloadMyQr() {
  const blob = await myQrImageBlob();
  if (!blob) {
    showToast('Το QR δεν είναι έτοιμο.', true);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = myQrFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Η εικόνα κατέβηκε.');
}

async function copyMyQrLink() {
  const page = publicBookingUrl();
  if (!page || !currentBusinessCode) {
    showToast('Ο σύνδεσμος δεν είναι έτοιμος.', true);
    return;
  }
  try {
    await navigator.clipboard.writeText(page);
    showToast('Ο σύνδεσμος αντιγράφηκε.');
  } catch (err) {
    window.prompt('Αντιγραφή συνδέσμου:', page);
  }
}

async function shareMyQr() {
  const blob = await myQrImageBlob();
  const name = (currentTenantData && currentTenantData.name) || 'QuickBook';
  const page = publicBookingUrl();
  if (blob && navigator.share) {
    const file = new File([blob], myQrFileName(), { type: 'image/png' });
    try {
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: name,
          text: `Κλείσε ραντεβού στο ${name}`,
          files: [file]
        });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    try {
      await navigator.share({ title: name, text: `Κλείσε ραντεβού στο ${name}`, url: page });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  await copyMyQrLink();
}

let pendingWaitlistOffer = null;

function appointmentStartMsLocal(item) {
  if (!item || !item.date || !item.start_time) return 0;
  const [y, m, d] = String(item.date).split('-').map(Number);
  const [hh, mm] = String(item.start_time).slice(0, 5).split(':').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0).getTime();
}

async function markNoShow(charge = true) {
  hideNoShowChoice();
  await withLock(async () => {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/no-show`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedEventId, charge: charge !== false })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Δεν καταχωρήθηκε.');
      closeModal('actionModal');
      let msg = 'Καταχωρήθηκε «δεν προσήλθε».';
      if (data.captured) msg = 'Καταχωρήθηκε «δεν προσήλθε» · χρεώθηκε η εγγύηση.';
      else if (data.released) msg = 'Καταχωρήθηκε «δεν προσήλθε» · χωρίς χρέωση (αποδεσμεύτηκε).';
      showToast(msg);
      fetchAppointments();
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message || 'Αποτυχία.', true);
    }
  });
}

function showNoShowWaive() {
  const choice = document.getElementById('noShowChoice');
  if (choice) {
    choice.hidden = false;
    choice.scrollIntoView({ block: 'nearest' });
  }
}

function hideNoShowChoice() {
  const choice = document.getElementById('noShowChoice');
  if (choice) choice.hidden = true;
}

function dismissWaitlistOffer() {
  pendingWaitlistOffer = null;
  const bar = document.getElementById('waitlistOfferBar');
  if (bar) bar.hidden = true;
}

function showWaitlistOffer(offer) {
  const bar = document.getElementById('waitlistOfferBar');
  const text = document.getElementById('waitlistOfferText');
  const select = document.getElementById('waitlistOfferSelect');
  if (!bar || !text || !select || !offer || !offer.candidates || !offer.candidates.length) return;
  pendingWaitlistOffer = offer;
  const when = `${formatGreekDate(offer.date)} · ${offer.time || ''}`;
  text.textContent = `Άδειο slot ${when}. Διάλεξε πελάτη από τη λίστα αναμονής και στείλε πρόταση (email) για επιβεβαίωση.`;
  select.innerHTML = offer.candidates.map((c, i) => {
    const pri = c.priority || (i + 1);
    const phone = c.customer_phone ? ` · ${c.customer_phone}` : '';
    const mail = c.customer_email ? '' : ' · χωρίς email';
    const pair = c.paired_note ? String(c.paired_note) : '';
    return `<option value="${escapeHtml(c.id)}"${i === 0 ? ' selected' : ''}>#${pri} ${escapeHtml(c.customer_name || 'Πελάτης')}${escapeHtml(phone)}${escapeHtml(mail)}${escapeHtml(pair)}</option>`;
  }).join('');
  bar.hidden = false;
}

async function acceptWaitlistOffer() {
  const offer = pendingWaitlistOffer;
  if (!offer || !offer.candidates || !offer.candidates.length) return;
  const select = document.getElementById('waitlistOfferSelect');
  const pickId = select ? select.value : offer.candidates[0].id;
  const picked = offer.candidates.find((c) => c.id === pickId) || offer.candidates[0];
  if (!picked.customer_email) {
    showToast('Αυτός ο πελάτης δεν έχει email — βάλε email πρώτα ή διάλεξε άλλον.', true);
    return;
  }
  await withLock(async () => {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/waitlist-offer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: picked.id,
          date: offer.date,
          time: offer.time
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Η πρόταση δεν στάλθηκε.');
      dismissWaitlistOffer();
      showToast(data.email_sent
        ? `Στάλθηκε πρόταση σε ${picked.customer_name || 'πελάτη'} — περιμένει αποδοχή.`
        : (data.email_error || 'Η πρόταση αποθηκεύτηκε χωρίς email.'));
      fetchAppointments();
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message || 'Η πρόταση απέτυχε.', true);
    }
  });
}

function approveAppointment(extra) {
  const current = allAppointments.find((a) => a.id === selectedEventId);
  const payload = { ...(extra || {}) };
  if (current && isPastAppointment(current)) {
    const box = document.getElementById('pastApproveFeedback');
    const wrap = document.getElementById('pastApproveFeedbackWrap');
    const wrapVisible = wrap && wrap.style.display !== 'none';
    payload.send_feedback = wrapVisible && box ? !!box.checked : false;
  }
  return updateStatus('BOOKED', payload);
}

function forceApprove() {
  hideOverlapBox();
  approveAppointment({ force: true });
}

function setRescheduleEditorUi(open) {
  const group = document.getElementById('rescheduleGroup');
  const current = allAppointments.find((a) => a.id === selectedEventId);
  const approve = document.getElementById('btnApprove');
  const reject = document.getElementById('btnReject');
  const btn = document.getElementById('btnReschedule');
  if (!group || !btn) return;
  if (!open) {
    group.style.display = 'none';
    return;
  }
  group.style.display = 'grid';
  if (approve) approve.style.display = 'none';
  if (reject) reject.style.display = 'none';
  const pastFeedbackWrap = document.getElementById('pastApproveFeedbackWrap');
  if (pastFeedbackWrap) pastFeedbackWrap.style.display = 'none';
  ['btnCancelAppt', 'btnDeleteAppt', 'btnNoShow', 'btnNoShowWaive', 'btnHoldCapture', 'btnHoldRefund', 'btnEditAppt'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const editGroup = document.getElementById('editApptGroup');
  if (editGroup) editGroup.style.display = 'none';
  const revive = current && (current.status === 'CANCELLED' || current.status === 'REJECTED');
  const immediateBox = document.getElementById('rescheduleImmediate');
  if (immediateBox && revive) {
    immediateBox.checked = true;
    const immLabel = immediateBox.closest('label');
    if (immLabel) immLabel.style.display = 'none';
  }
  syncRescheduleProposeCopy();
  renderRescheduleTimePicker();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function backFromReschedule() {
  const current = allAppointments.find((a) => a.id === selectedEventId);
  if (!current) {
    closeModal('actionModal');
    return;
  }
  openAppointmentDetails(current, { parent: true });
}

function selectedEditService() {
  const sel = document.getElementById('editServiceSelect');
  if (!sel) return null;
  const opt = sel.options[sel.selectedIndex];
  if (!opt) return null;
  const custom = opt.getAttribute('data-custom') === '1';
  const current = allAppointments.find((a) => a.id === selectedEventId);
  const sameName = current && String(opt.value || '').trim() === String(current.service_name || '').trim();
  let duration = custom
    ? sessionMinutes(document.getElementById('editCustomDuration')?.value)
    : (Number(opt.getAttribute('data-duration')) || 60);
  if (!custom && sameName && current) duration = Number(current.duration) || duration;
  return {
    service_name: String(opt.value || '').trim(),
    duration,
    custom
  };
}

function syncEditCustomDuration() {
  const sel = document.getElementById('editServiceSelect');
  const group = document.getElementById('editDurationGroup');
  const input = document.getElementById('editCustomDuration');
  if (!sel || !group || !input) return;
  const opt = sel.options[sel.selectedIndex];
  const custom = !!(opt && opt.getAttribute('data-custom') === '1');
  group.hidden = !custom;
  if (!custom) return;
  const current = allAppointments.find((a) => a.id === selectedEventId);
  const minutes = Number(current && current.duration) || Number(opt.getAttribute('data-duration')) || 60;
  input.innerHTML = durationOptionHtml(minutes);
}

function extraDetailRows(item) {
  const labels = formFieldsFromTenant(currentTenantData).extras || [];
  const values = [item && item.instagram, item && item.extra_2, item && item.extra_3];
  return values.map((value, index) => {
    const text = String(value || '').trim();
    if (!text) return '';
    const label = labels[index] || 'Επιπλέον';
    return `<div class="detail-row"><span class="detail-k">${escapeHtml(label)}</span> <strong class="detail-v">${escapeHtml(text)}</strong></div>`;
  }).join('');
}

function paintEditExtra(index, label, value) {
  const group = document.getElementById(index === 1 ? 'editExtraGroup' : 'editExtraGroup' + index);
  const labelEl = document.getElementById(index === 1 ? 'editExtraLabel' : 'editExtraLabel' + index);
  const input = document.getElementById(index === 1 ? 'editCustExtra' : 'editCustExtra' + index);
  const text = String(value || '').trim();
  const show = Boolean(label) || Boolean(text);
  if (group) group.hidden = !show;
  if (labelEl) labelEl.textContent = label || 'Επιπλέον';
  if (input) input.value = text;
}

function editExtraValue(index) {
  const group = document.getElementById(index === 1 ? 'editExtraGroup' : 'editExtraGroup' + index);
  const input = document.getElementById(index === 1 ? 'editCustExtra' : 'editCustExtra' + index);
  if (!group || group.hidden || !input) return '';
  return input.value.trim();
}

function fillEditAppointmentForm(item) {
  const fields = formFieldsFromTenant(currentTenantData);
  document.getElementById('editCustName').value = item.customer_name || '';
  document.getElementById('editCustPhone').value = item.customer_phone || '';
  document.getElementById('editCustEmail').value = item.customer_email || '';
  const labels = fields.extras || [];
  paintEditExtra(1, labels[0] || '', item.instagram);
  paintEditExtra(2, labels[1] || '', item.extra_2);
  paintEditExtra(3, labels[2] || '', item.extra_3);
  const service = document.getElementById('editServiceSelect');
  if (service) service.innerHTML = bucketServiceOptionsHtml(item.service_name, item.duration);
  document.getElementById('editApptNotes').value = appointmentOwnNotes(item);
  const hint = document.getElementById('editApptHint');
  if (hint) {
    hint.textContent = isUnscheduled(item)
      ? 'Αλλάζεις όνομα, επικοινωνία, υπηρεσία και σημειώσεις. Η μέρα και η ώρα ορίζονται από «Βάλε σε μέρα».'
      : 'Αλλάζεις όνομα, επικοινωνία, υπηρεσία και σημειώσεις. Η κατάσταση μένει ίδια. Για άλλη μέρα ή ώρα χρησιμοποίησε «Αλλαγή ώρας».';
  }
  const emailHint = document.getElementById('editEmailHint');
  if (emailHint) {
    if (isUnscheduled(item)) {
      emailHint.textContent = 'Η επιβεβαίωση φεύγει όταν το βάλεις σε μέρα. Οι ανοιχτές υπενθυμίσεις φεύγουν 3 μέρες, 1 μέρα και 1 ώρα πριν.';
    } else if (item.status === 'PENDING' || item.status === 'WAITLIST') {
      emailHint.textContent = 'Το email μένει για την έγκριση ή την πρόταση ώρας. Οι ανοιχτές υπενθυμίσεις φεύγουν 3 μέρες, 1 μέρα και 1 ώρα πριν από εγκεκριμένο ραντεβού.';
    } else if (item.status === 'BOOKED' || item.status === 'CONFIRMED') {
      if (isPastAppointment(item)) {
        emailHint.textContent = 'Σε περασμένο ραντεβού δεν φεύγει επιβεβαίωση.';
      } else if ((item.customer_email || '').trim()) {
        emailHint.textContent = 'Αν αλλάξεις τη διεύθυνση, σε ρωτάει αν θα φύγει επιβεβαίωση στη νέα. Οι ανοιχτές υπενθυμίσεις πάνε εκεί, 3 μέρες, 1 μέρα και 1 ώρα πριν.';
      } else {
        emailHint.textContent = 'Αν το προσθέσεις τώρα, φεύγει η επιβεβαίωση. Οι ανοιχτές υπενθυμίσεις φεύγουν 3 μέρες, 1 μέρα και 1 ώρα πριν.';
      }
    } else {
      emailHint.textContent = 'Ακύρωση, νέα ώρα και υπενθύμιση πάνε σε αυτή τη διεύθυνση.';
    }
  }
  syncEditCustomDuration();
}

function setEditAppointmentUi(open) {
  const group = document.getElementById('editApptGroup');
  const btn = document.getElementById('btnEditAppt');
  const current = allAppointments.find((a) => a.id === selectedEventId);
  if (!group || !btn) return;
  if (!open) {
    group.style.display = 'none';
    return;
  }
  if (!current || current.status === 'BLOCKED') return;
  const reschedule = document.getElementById('rescheduleGroup');
  if (reschedule) reschedule.style.display = 'none';
  const details = document.getElementById('actDetails');
  if (details) details.style.display = 'none';
  hideOverlapBox();
  fillEditAppointmentForm(current);
  group.style.display = 'grid';
  ['btnApprove', 'btnReject', 'btnCancelAppt', 'btnDeleteAppt', 'btnNoShow', 'btnNoShowWaive', 'btnHoldCapture', 'btnHoldRefund', 'btnReschedule'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const reason = document.getElementById('reasonGroup');
  if (reason) reason.style.display = 'none';
  btn.style.display = 'inline-flex';
  btn.innerHTML = '<i data-lucide="check" size="16"></i> Αποθήκευση';
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function backFromEditAppointment() {
  const current = allAppointments.find((a) => a.id === selectedEventId);
  if (!current) {
    closeModal('actionModal');
    return;
  }
  openAppointmentDetails(current, { parent: true });
}

function toggleEditAppointment() {
  const group = document.getElementById('editApptGroup');
  if (group && group.style.display === 'grid') {
    saveAppointmentDetails();
    return;
  }
  setEditAppointmentUi(true);
}

function editSavedToast(data) {
  if (data.email_sent && data.email_kind === 'confirm') {
    return 'Τα στοιχεία ενημερώθηκαν. Στάλθηκε η επιβεβαίωση. Οι ανοιχτές υπενθυμίσεις φεύγουν 3 μέρες, 1 μέρα και 1 ώρα πριν.';
  }
  if (data.email_sent && data.email_kind === 'propose') {
    return 'Τα στοιχεία ενημερώθηκαν. Στάλθηκε η πρόταση ώρας στον πελάτη.';
  }
  if (data.email_sent && data.email_kind === 'waitlist') {
    return 'Τα στοιχεία ενημερώθηκαν. Στάλθηκε η πρόταση από την ουρά.';
  }
  if (!data.email_sent && data.email_kind === 'later') {
    return 'Το email αποθηκεύτηκε. Θα σταλεί όταν εγκριθεί ή μπει σε μέρα. Οι ανοιχτές υπενθυμίσεις φεύγουν 3 μέρες, 1 μέρα και 1 ώρα πριν.';
  }
  if (data.email_moved && data.email_error) {
    const what = data.email_kind === 'propose' ? 'η πρόταση ώρας' : 'η επιβεβαίωση';
    return `Το email άλλαξε. Δεν στάλθηκε ${what}. Οι ανοιχτές υπενθυμίσεις πάνε στη νέα διεύθυνση.`;
  }
  if (data.email_moved) {
    return 'Το email άλλαξε. Οι ανοιχτές υπενθυμίσεις πάνε στη νέα διεύθυνση.';
  }
  if (data.email_error) {
    return 'Τα στοιχεία ενημερώθηκαν. Το email δεν στάλθηκε.';
  }
  return 'Τα στοιχεία του ραντεβού ενημερώθηκαν.';
}

function movedEmailAddress(current, email) {
  const previous = String(current && current.customer_email || '').trim().toLowerCase();
  const next = String(email || '').trim().toLowerCase();
  return !!(previous && next && previous !== next);
}

function proposeOfferOpen(item) {
  const token = String(item && item.propose_token || '');
  if (!/^[a-f0-9]{32}$/.test(token)) return false;
  if (!item.proposed_date) return false;
  const exp = String(item.propose_expires_at || '').trim();
  if (!exp) return true;
  const ms = Date.parse(exp);
  if (Number.isNaN(ms)) return true;
  return ms >= Date.now();
}

function askMovedEmailConfirm(current, email) {
  if (!movedEmailAddress(current, email)) return false;
  if (current.status !== 'BOOKED' && current.status !== 'CONFIRMED') return false;
  if (isUnscheduled(current) || isPastAppointment(current)) return false;
  return confirm(proposeOfferOpen(current)
    ? 'Να σταλεί η πρόταση ώρας στη νέα διεύθυνση;'
    : 'Να σταλεί η επιβεβαίωση στη νέα διεύθυνση;');
}

async function saveAppointmentDetails() {
  await withLock(async () => {
    const current = allAppointments.find((a) => a.id === selectedEventId);
    if (!current) return;
    const name = document.getElementById('editCustName')?.value.trim() || '';
    if (!name) {
      showToast('Γράψε το όνομα του πελάτη.', true);
      document.getElementById('editCustName')?.focus();
      return;
    }
    const email = document.getElementById('editCustEmail')?.value.trim() || '';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast('Το email δεν είναι έγκυρο.', true);
      document.getElementById('editCustEmail')?.focus();
      return;
    }
    const picked = selectedEditService();
    if (!picked || !picked.service_name) {
      showToast('Διάλεξε υπηρεσία.', true);
      return;
    }
    if (picked.custom && !picked.duration) {
      showToast('Η διάρκεια είναι από 15 έως 480 λεπτά.', true);
      return;
    }
    const notifyMoved = askMovedEmailConfirm(current, email);
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/update-details`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedEventId,
          name,
          phone: document.getElementById('editCustPhone')?.value.trim() || '',
          email,
          instagram: editExtraValue(1),
          extra_2: editExtraValue(2),
          extra_3: editExtraValue(3),
          service_name: picked.service_name,
          duration: picked.duration || 60,
          notes: document.getElementById('editApptNotes')?.value.trim() || '',
          notify_moved_email: notifyMoved
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.overlap) {
        showToast(data.error || 'Η νέα διάρκεια πέφτει πάνω σε άλλο ραντεβού.', true);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Σφάλμα αποθήκευσης');
      closeModal('actionModal');
      showToast(editSavedToast(data));
      await fetchAppointments();
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message || 'Σφάλμα αποθήκευσης.', true);
    }
  });
}

function syncRescheduleProposeCopy() {
  const current = allAppointments.find((a) => a.id === selectedEventId);
  const btn = document.getElementById('btnReschedule');
  const hint = document.getElementById('rescheduleHint');
  if (!btn) return;
  const revive = current && (current.status === 'CANCELLED' || current.status === 'REJECTED');
  const placing = needsDayOrTime(current);
  const immediate = document.getElementById('rescheduleImmediate')?.checked === true;
  if (placing) {
    btn.innerHTML = '<i data-lucide="check" size="16"></i> Αποθήκευση μέρας';
  } else if (revive) {
    btn.innerHTML = '<i data-lucide="check" size="16"></i> Επανενεργοποίηση';
  } else if (immediate) {
    btn.innerHTML = '<i data-lucide="check" size="16"></i> Αποθήκευση ώρας';
    if (hint) hint.textContent = 'Μπαίνει αμέσως στο πρόγραμμα ως εγκεκριμένο, χωρίς αποδοχή από email.';
  } else {
    btn.innerHTML = '<i data-lucide="check" size="16"></i> Πρότεινε νέα ώρα';
    if (hint) hint.textContent = 'Πρότεινε νέα ώρα στον πελάτη. Μπαίνει στο πρόγραμμα ως εκκρεμές. Ο πελάτης πρέπει να αποδεχτεί τη νέα ώρα στο email που θα του σταλεί για να γίνει εγκεκριμένη.';
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function toggleRescheduleEditor() {
  const group = document.getElementById('rescheduleGroup');
  if (group.style.display === 'grid') {
    rescheduleAppointment();
    return;
  }
  setRescheduleEditorUi(true);
}

async function rescheduleAppointment(forcedTime, opts = {}) {
  let ok = false;
  const run = async () => {
    const date = document.getElementById('rescheduleDate').value;
    const time = forcedTime || getRescheduleTimeValue();
    if (!date || !time) {
      showToast('Συμπληρώστε ημερομηνία και ώρα.', true);
      return;
    }
    const current = allAppointments.find((a) => a.id === selectedEventId);
    const wasBucket = current && isUnscheduled(current);
    const nextTime = time.length === 5 ? time : time.slice(0, 5);
    const currentTime = String(current && current.start_time || '').slice(0, 5);
    if (current && !wasBucket && !waitlistNeedsTime(current) && currentTime && date === String(current.date || '') && nextTime === currentTime) {
      showToast('Αυτή είναι ήδη η ώρα του ραντεβού.', true);
      return;
    }
    const revive = current && (current.status === 'CANCELLED' || current.status === 'REJECTED');
    const immediate = opts.immediate === true
      || revive
      || document.getElementById('rescheduleImmediate')?.checked === true
      || needsDayOrTime(current);
    const bucketEmail = (document.getElementById('bucketCustomerEmail')?.value || '').trim();
    const bucketService = wasBucket ? selectedBucketService() : null;
    try {
      const payload = {
        id: selectedEventId,
        date,
        time: nextTime,
        immediate
      };
      if (wasBucket && bucketEmail) payload.email = bucketEmail;
      if (bucketService && bucketService.service_name) {
        if (!bucketService.duration) {
          showToast('Η διάρκεια είναι από 15 έως 480 λεπτά.', true);
          return;
        }
        payload.service_name = bucketService.service_name;
        payload.duration = bucketService.duration;
      }
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.overlap) {
        showOverlapBox(data.error || 'Το slot είναι κατειλημμένο.', data.suggestions || [], (slot) => {
          setRescheduleTimeValue(slot);
          rescheduleAppointment(slot, opts);
        });
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Σφάλμα αλλαγής ώρας');
      hideOverlapBox();
      pendingCalendarRevert = null;
      ok = true;
      if (!opts.silent) {
        let msg = 'Η ώρα ενημερώθηκε.';
        if (data.mode === 'proposed') {
          msg = data.email_sent
            ? 'Στάλθηκε πρόταση στον πελάτη για αποδοχή.'
            : 'Η πρόταση αποθηκεύτηκε (το email δεν στάλθηκε).';
        } else if (data.revived || revive) {
          msg = data.email_sent
            ? 'Επανενεργοποιήθηκε (εγκεκριμένο) · ενημερώθηκε ο πελάτης.'
            : 'Επανενεργοποιήθηκε — φαίνεται πράσινο στο πρόγραμμα.';
        } else if (wasBucket || data.from_bucket) {
          msg = data.email_sent
            ? 'Μπήκε στο πρόγραμμα · στάλθηκε επιβεβαίωση.'
            : 'Μπήκε στο πρόγραμμα.';
        } else if (immediate) {
          msg = 'Εφαρμόστηκε άμεσα. Το ραντεβού είναι εγκεκριμένο.';
        }
        if (data.day_cap_warning) {
          showToast(`${msg} ⚠ ${data.day_cap_warning}`, 'warn');
        } else {
          showToast(msg);
        }
      } else if (data.day_cap_warning) {
        showDayCapWarning(data.day_cap_warning);
      }
      if (!opts.keepOpen) {
        closeModal('actionModal');
      }
      await fetchAppointments();
    } catch (e) {
      if (e.message !== 'Unauthorized') showToast(e.message || 'Σφάλμα αλλαγής ώρας.', true);
    }
  };
  if (opts.skipLock || actionLock) {
    await run();
  } else {
    await withLock(run);
  }
  return ok;
}

async function deleteAppointmentById(id) {
  selectedEventId = id;
  await deleteAppointment();
}

function openReminderDeleteChoices(item) {
  const occurrence = selectedReminderOccurrence
    || item.occurrence_date
    || (reminderRepeat(item) ? todayISO() : item.date);
  selectedReminderOccurrence = occurrence || '';
  const lead = document.getElementById('reminderDeleteLead');
  if (lead) {
    const when = occurrence ? formatGreekDate(occurrence) : '';
    lead.textContent = when
      ? `Το συμβάν επαναλαμβάνεται. Για την εμφάνιση στις ${when}, τι θέλεις να διαγραφεί;`
      : 'Αυτό το συμβάν επαναλαμβάνεται. Τι θέλεις να διαγραφεί;';
  }
  openModal('reminderDeleteModal');
}

async function confirmReminderDelete(mode) {
  const current = allAppointments.find((a) => a.id === selectedEventId);
  if (!current || !isReminder(current)) {
    closeModal('reminderDeleteModal');
    return;
  }
  const occurrence = selectedReminderOccurrence
    || current.occurrence_date
    || (reminderRepeat(current) ? todayISO() : current.date);
  closeModal('reminderDeleteModal');
  await runReminderDelete(current, mode, occurrence);
}

async function runReminderDelete(current, mode, occurrence) {
  if (denyIfPaused() || denyIfOffline()) return;
  await withLock(async () => {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/reminder-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: current.id, mode, date: occurrence || '' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Σφάλμα διαγραφής');
      closeModal('actionModal');
      const applied = data.mode || mode;
      if (applied === 'all') {
        lastUndo = { type: 'delete', id: current.id, snapshot: current };
        showToast('Το συμβάν διαγράφηκε σε όλες τις εμφανίσεις.', false, true);
      } else if (applied === 'following') {
        lastUndo = null;
        showToast('Διαγράφηκε αυτή και όλες οι επόμενες εμφανίσεις.');
      } else {
        lastUndo = null;
        showToast('Διαγράφηκε μόνο αυτή η εμφάνιση.');
      }
      await fetchAppointments();
    } catch (e) {
      if (e.message !== 'Unauthorized') showToast(e.message || 'Σφάλμα διαγραφής.', true);
    }
  });
}

async function deleteAppointment() {
  const current = allAppointments.find((a) => a.id === selectedEventId);
  const fromBucket = current && isUnscheduled(current);
  const reminder = current && isReminder(current);
  const blocked = current && current.status === 'BLOCKED';
  if (reminder && reminderRepeat(current)) {
    openReminderDeleteChoices(current);
    return;
  }
  if (!fromBucket && !confirm(
    blocked
      ? 'Ξεκλείδωμα ωρών; Μπορείτε να αναιρέσετε αμέσως μετά.'
      : (reminder ? 'Διαγραφή συμβάντος; Μπορείτε να αναιρέσετε αμέσως μετά.' : 'Διαγραφή ραντεβού; Μπορείτε να αναιρέσετε αμέσως μετά.')
  )) return;
  if (reminder) {
    await runReminderDelete(current, 'all', current.date || '');
    return;
  }
  await withLock(async () => {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedEventId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Σφάλμα διαγραφής');
      closeModal('actionModal');
      closeModal('blockModal');
      const editIdEl = document.getElementById('blockEditId');
      if (editIdEl) editIdEl.value = '';
      lastUndo = current ? { type: 'delete', id: current.id, snapshot: current } : null;
      showToast(
        blocked ? 'Οι ώρες ξεκλειδώθηκαν.' : (fromBucket ? 'Διαγράφηκε από τη Bucket List.' : 'Το ραντεβού διαγράφηκε.'),
        false,
        !fromBucket
      );
      await fetchAppointments();
      if (fromBucket && currentListKind === 'unscheduled' && isOverlayVisible('modal', 'listModal')) {
        renderAppointmentList();
      }
    } catch (e) {
      if (e.message !== 'Unauthorized') showToast(e.message || 'Σφάλμα διαγραφής.', true);
    }
  });
}

async function restoreAppointment(snapshot) {
  if (!snapshot || !snapshot.id) return;
  await restoreAppointments([snapshot], 'Η διαγραφή αναιρέθηκε.');
}

async function restoreAppointments(snapshots, message) {
  const rows = (snapshots || []).filter((snapshot) => snapshot && snapshot.id);
  if (!rows.length) return;
  await withLock(async () => {
    try {
      let dayCapWarning = null;
      for (const snapshot of rows) {
        const res = await adminFetch(`/api/${currentBusinessCode}/admin/restore`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snapshot)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Σφάλμα αναίρεσης');
        if (data.day_cap_warning) dayCapWarning = data.day_cap_warning;
      }
      selectedEventId = rows[0].id;
      showToast(message || 'Η διαγραφή αναιρέθηκε.');
      if (dayCapWarning) showDayCapWarning(dayCapWarning);
      await fetchAppointments();
    } catch (e) {
      if (e.message !== 'Unauthorized') showToast(e.message || 'Σφάλμα αναίρεσης.', true);
    }
  });
}

function selectedBookingDuration() {
  const selectedOpt = document.getElementById('bookingService')?.selectedOptions[0];
  const custom = !!(selectedOpt && selectedOpt.getAttribute('data-custom') === '1');
  let duration = parseInt(selectedOpt && selectedOpt.getAttribute('data-duration'), 10) || 60;
  if (custom) duration = sessionMinutes(document.getElementById('bookDuration').value);
  return { custom, duration, serviceName: selectedOpt ? selectedOpt.value : '' };
}

async function postManualBooking(payload) {
  const res = await adminFetch(`/api/${currentBusinessCode}/admin/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409 && data.overlap) {
    showToast((data.error || 'Το slot είναι κατειλημμένο.') + (data.suggestions && data.suggestions.length ? ` Δοκίμασε: ${data.suggestions.join(', ')}` : ''), true);
    return false;
  }
  if (!res.ok) throw new Error(data.error || 'Αποτυχία κράτησης');
  return data;
}

async function saveBookingToBucket() {
  if (!featureOn('bucket')) {
    showToast('Η Bucket List είναι απενεργοποιημένη στις ρυθμίσεις.', true);
    return;
  }
  const name = document.getElementById('custName')?.value.trim();
  if (!name) {
    showToast('Γράψε το όνομα του πελάτη.', true);
    document.getElementById('custName')?.focus();
    return;
  }
  if (!bookingEmailOk()) {
    showToast('Το email δεν είναι έγκυρο.', true);
    document.getElementById('custEmail')?.focus();
    return;
  }
  const picked = selectedBookingDuration();
  if (picked.custom && !picked.duration) {
    showToast('Η διάρκεια είναι από 15 έως 480 λεπτά.', true);
    return;
  }
  const phoneExtra = await bookingPhonePayloadExtra();
  if (phoneExtra.aborted) return;
  try {
    const ok = await postManualBooking({
      name,
      phone: document.getElementById('custPhone').value.trim(),
      email: bookingEmailValue(),
      service_name: picked.serviceName,
      duration: picked.duration || 60,
      bucket: true,
      unscheduled: true,
      date: optionalBookDate(),
      time: '',
      ...phoneExtra
    });
    if (!ok) return;
    bookingPickedContact = null;
    closeModal('bookingModal');
    closeModal('slotChoiceModal');
    showToast('Μπήκε στη Bucket List.');
    fetchAppointments();
    loadCustomers();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
}

async function handleManualBooking(e) {
  e.preventDefault();
  if (!canScheduleBooking()) {
    showToast('Για να μπει στο πρόγραμμα χρειάζονται όνομα, ημερομηνία και ώρα. Αλλιώς πάτα «Στο Bucket».', true);
    syncBookSaveState();
    return;
  }
  if (!bookingEmailOk()) {
    showToast('Το email δεν είναι έγκυρο.', true);
    document.getElementById('custEmail')?.focus();
    return;
  }
  const picked = selectedBookingDuration();
  if (picked.custom && !picked.duration) {
    showToast('Η διάρκεια είναι από 15 έως 480 λεπτά.', true);
    return;
  }
  const date = optionalBookDate();
  const time = currentBookTimeValue();
  const outsideOn = document.getElementById('bookOutsideToggle')?.classList.contains('is-on');
  if (!outsideOn && !timeWithinWorkingHours(date, time)) {
    if (!confirm(`Η ώρα ${time} είναι εκτός ωραρίου λειτουργίας. Να αποθηκευτεί ως εξαίρεση;`)) return;
  }

  const phoneExtra = await bookingPhonePayloadExtra();
  if (phoneExtra.aborted) return;

  try {
    const ok = await postManualBooking({
      name: document.getElementById('custName').value.trim(),
      phone: document.getElementById('custPhone').value.trim(),
      email: bookingEmailValue(),
      service_name: picked.serviceName,
      duration: picked.duration || 60,
      bucket: false,
      unscheduled: false,
      date,
      time,
      ...phoneExtra
    });
    if (!ok) return;
    const emailed = bookingEmailValue();
    bookingPickedContact = null;
    closeModal('bookingModal');
    closeModal('slotChoiceModal');
    e.target.reset();
    syncBookSaveState();
    const mailNote = ok.email_sent
      ? ' Στάλθηκε email στον πελάτη.'
      : (emailed ? ' Το email δεν στάλθηκε.' : '');
    const baseMsg = (!timeWithinWorkingHours(date, time)
      ? 'Προστέθηκε εκτός ωραρίου — φαίνεται κάτω ως εξαίρεση.'
      : 'Το νέο ραντεβού προστέθηκε.') + mailNote;
    if (ok.day_cap_warning) {
      showToast(`${baseMsg} ⚠ ${ok.day_cap_warning}`, 'warn');
    } else {
      showToast(baseMsg);
    }
    fetchAppointments();
    loadCustomers();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
}

async function handleBlockSlot(e) {
  e.preventDefault();
  const start = `${document.getElementById('blockStartHour').value}:${document.getElementById('blockStartMin').value}`;
  const end = `${document.getElementById('blockEndHour').value}:${document.getElementById('blockEndMin').value}`;
  if (!document.getElementById('blockStartHour').value || !document.getElementById('blockEndHour').value || end <= start) {
    showToast('Η ώρα λήξης πρέπει να είναι μετά την έναρξη.', true);
    return;
  }
  const editId = String(document.getElementById('blockEditId')?.value || '').trim();
  const allDay = !!document.getElementById('blockAllDayBtn')?.classList.contains('is-on');
  const dates = editId
    ? [document.getElementById('blockDate').value].filter(Boolean)
    : selectedBlockDates();
  if (!dates.length) {
    showToast('Διάλεξε τουλάχιστον μία μέρα για κλείδωμα.', true);
    return;
  }
  if (dates.length > BLOCK_RANGE_MAX_DAYS) {
    showToast(`Μέχρι ${BLOCK_RANGE_MAX_DAYS} μέρες κάθε φορά.`, true);
    return;
  }

  try {
    const payload = {
      id: editId || undefined,
      date: dates[0],
      dates: editId ? undefined : dates,
      start_time: start,
      end_time: end,
      all_day: allDay || undefined,
      reason: document.getElementById('blockReason').value
    };
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/block-slot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || (editId ? 'Αποτυχία αποθήκευσης κλειδώματος' : 'Αποτυχία κλεισίματος ωρών'));
    closeModal('blockModal');
    closeModal('slotChoiceModal');
    e.target.reset();
    blockExcludedDates = new Set();
    const editIdEl = document.getElementById('blockEditId');
    if (editIdEl) editIdEl.value = '';
    const n = Number(data.count) || dates.length;
    showToast(
      editId
        ? 'Το κλείδωμα ενημερώθηκε.'
        : (n > 1 ? `Κλειδώθηκαν ${n} μέρες.` : 'Οι ώρες κλειδώθηκαν.')
    );
    fetchAppointments();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
}

async function deleteEditingBlock() {
  const editId = String(document.getElementById('blockEditId')?.value || '').trim();
  if (!editId) return;
  selectedEventId = editId;
  await deleteAppointment();
}

function billingStatusText(data) {
  const end = data.billing_period_end ? new Date(data.billing_period_end) : null;
  const until = end && !Number.isNaN(end.getTime())
    ? end.toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const plan = data.billing_plan === 'year'
    ? 'ετήσια'
    : (data.billing_plan === 'month'
      ? 'μηνιαία'
      : (data.billing_plan === 'lifetime' ? 'εφάπαξ' : ''));
  if (data.billing_plan === 'lifetime' && (data.billing_status === 'active' || data.billing_exempt === true)) {
    return 'Έχεις εφάπαξ άδεια (μία φορά). Δεν χρειάζεται μηνιαία συνδρομή.';
  }
  if (data.billing_status === 'active' || data.billing_status === 'trialing') {
    return `Η συνδρομή είναι ενεργή${plan ? ' (' + plan + ')' : ''}${until ? '. Ισχύει ως ' + until : ''}.`;
  }
  if (data.billing_status === 'past_due') {
    const warn = data.billing_warning;
    if (warn && warn.days_left != null && warn.days_left > 0) {
      return `Η πληρωμή εκκρεμεί. Η σελίδα κρατήσεων μένει ανοιχτή για ${warn.days_left} ακόμη μέρες.`;
    }
    return 'Η πληρωμή εκκρεμεί. Η σελίδα κρατήσεων μένει ανοιχτή για λίγο ακόμα.';
  }
  if (data.billing_status === 'unpaid') {
    return data.billing_hold
      ? 'Η συνδρομή είναι απλήρωτη. Η σελίδα κρατήσεων είναι κλειστή.'
      : 'Η συνδρομή είναι απλήρωτη. Τακτοποίησε την πληρωμή πριν κλείσει η φόρμα.';
  }
  if (data.billing_status === 'canceled') {
    return data.billing_hold
      ? 'Η συνδρομή ακυρώθηκε. Η σελίδα κρατήσεων είναι κλειστή.'
      : 'Η συνδρομή ακυρώθηκε. Υπάρχει ακόμα περίοδος χάριτος πριν κλείσει η φόρμα.';
  }
  return 'Διάλεξε μηνιαία ή ετήσια συνδρομή. Η τιμή φαίνεται στη σελίδα πληρωμής.';
}

let platformNoticeOkStep = 0;

function renderPlatformBanners() {
  const noticeEl = document.getElementById('platformNotice');
  const warnEl = document.getElementById('billingWarnBanner');
  if (!currentTenantData) {
    if (noticeEl) noticeEl.hidden = true;
    if (warnEl) warnEl.hidden = true;
    return;
  }
  const notice = currentTenantData.admin_notice;
  if (noticeEl) {
    if (notice && notice.body) {
      document.getElementById('platformNoticeBody').textContent = notice.body;
      document.getElementById('platformNoticeSign').textContent = notice.signature || 'QuickBook';
      document.getElementById('platformNoticeContact').textContent = notice.contact || '';
      platformNoticeOkStep = 0;
      noticeEl.classList.remove('confirming');
      const hint = document.getElementById('platformNoticeHint');
      const btn = document.getElementById('platformNoticeOk');
      if (hint) hint.textContent = 'Πάτα ΟΚ δύο φορές για επιβεβαίωση.';
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'ΟΚ';
      }
      noticeEl.hidden = false;
      const noticeKey = `notice:${notice.updated_at || ''}:${String(notice.body).slice(0, 80)}`;
      revealAdminMessage(noticeEl, noticeKey);
    } else {
      noticeEl.hidden = true;
      platformNoticeOkStep = 0;
    }
  }
  const trialEl = document.getElementById('trialBanner');
  if (trialEl) {
    const endMs = currentTenantData.trial_ends_at ? Date.parse(currentTenantData.trial_ends_at) : NaN;
    const paid = currentTenantData.billing_status === 'active' || currentTenantData.billing_status === 'trialing';
    const days = Number.isFinite(endMs) ? Math.ceil((endMs - Date.now()) / (24 * 60 * 60 * 1000)) : null;
    const title = document.getElementById('trialBannerTitle');
    const text = document.getElementById('trialBannerText');
    if (!paid && days != null && days <= 3 && days >= -14) {
      const billingOn = currentTenantData.billing_enabled === true;
      const next = billingOn
        ? 'Για να συνεχίσει το κατάστημα χρειάζεται συνδρομή QuickBook.'
        : 'Θα επικοινωνήσουμε για τη συνέχεια.';
      if (days > 0) {
        if (title) title.textContent = 'Η δοκιμαστική περίοδος τελειώνει';
        if (text) text.textContent = `Απομένουν ${days} μέρες. ${next}`;
      } else {
        if (title) title.textContent = 'Η δοκιμαστική περίοδος έληξε';
        if (text) text.textContent = `Η δοκιμή έχει τελειώσει. ${next}`;
      }
      trialEl.hidden = false;
    } else {
      trialEl.hidden = true;
    }
  }
  if (warnEl) {
    const warn = currentTenantData.billing_warning;
    if (currentTenantData.billing_enabled && warn) {
      const title = document.getElementById('billingWarnTitle');
      const text = document.getElementById('billingWarnText');
      if (warn.held) {
        title.textContent = 'Η δημόσια φόρμα κρατήσεων είναι κλειστή';
        text.textContent = 'Η συνδρομή δεν είναι πληρωμένη. Τακτοποίησε την πληρωμή από τις ρυθμίσεις ή επικοινώνησε με την υποστήριξη.';
      } else if (warn.days_left != null && warn.days_left > 0) {
        title.textContent = 'Προσοχή: πρόβλημα πληρωμής συνδρομής';
        text.textContent = `Έχεις ακόμη περίπου ${warn.days_left} μέρες. Μετά η δημόσια σελίδα κρατήσεων θα κλείσει αυτόματα μέχρι να τακτοποιηθεί η πληρωμή.`;
      } else {
        title.textContent = 'Προσοχή: πρόβλημα πληρωμής συνδρομής';
        text.textContent = 'Η περίοδος χάριτος τελειώνει. Τακτοποίησε την πληρωμή για να μην κλείσει η φόρμα.';
      }
      warnEl.hidden = false;
    } else {
      warnEl.hidden = true;
    }
  }
}

async function confirmPlatformNotice() {
  const noticeEl = document.getElementById('platformNotice');
  const hint = document.getElementById('platformNoticeHint');
  const btn = document.getElementById('platformNoticeOk');
  if (!currentBusinessCode || !noticeEl || noticeEl.hidden) return;

  if (platformNoticeOkStep < 1) {
    platformNoticeOkStep = 1;
    noticeEl.classList.add('confirming');
    if (hint) hint.textContent = 'Ξανά ΟΚ για επιβεβαίωση ανάγνωσης.';
    if (btn) btn.textContent = 'ΟΚ — διάβασα';
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/notice/ack`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Η επιβεβαίωση δεν καταχωρήθηκε.');
    currentTenantData.admin_notice = null;
    noticeEl.hidden = true;
    platformNoticeOkStep = 0;
    // Αν μένει unread στο chat, δείξε το banner μετά το ΟΚ
    updateSupportUnreadBadge(currentTenantData.support_unread);
    showToast('Επιβεβαιώθηκε ότι διάβασες το μήνυμα.');
  } catch (err) {
    if (btn) btn.disabled = false;
    if (err.message !== 'Unauthorized') showToast(err.message || 'Η επιβεβαίωση απέτυχε.', true);
  }
}

function renderBillingBox() {
  const box = document.getElementById('billingBox');
  const nav = document.getElementById('settingsNavBilling');
  const offNote = document.getElementById('billingOffNote');
  if (!currentTenantData) return;
  const on = currentTenantData.billing_enabled === true;
  if (nav) nav.hidden = !on;
  if (offNote) offNote.hidden = on;
  if (!box) return;
  box.hidden = !on;
  if (!on) return;
  document.getElementById('billingText').textContent = billingStatusText(currentTenantData);
  const live = currentTenantData.billing_plan === 'lifetime'
    || currentTenantData.billing_status === 'active'
    || currentTenantData.billing_status === 'past_due'
    || currentTenantData.billing_status === 'trialing';
  document.getElementById('billingStart').hidden = live;
  document.getElementById('billingPortal').hidden = !live || currentTenantData.billing_plan === 'lifetime';
}

async function startBilling(plan) {
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/billing/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw new Error(data.error || 'Η πληρωμή δεν ξεκίνησε.');
    location.href = data.url;
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
}

function renderConnectStatus() {
  const el = document.getElementById('connectStatus');
  if (!el || !currentTenantData) return;
  if (currentTenantData.connect_ready) {
    el.textContent = 'Stripe Connect OK — κάρτες πελατών / εγγυήσεις πηγαίνουν στο μαγαζί (όχι στη συνδρομή QuickBook).';
  } else if (currentTenantData.connect_started) {
    el.textContent = 'Η σύνδεση Stripe Connect δεν έχει ολοκληρωθεί. Πάτα ξανά το κουμπί και τελείωσε τη φόρμα.';
  } else {
    el.textContent = 'Χωρίς Stripe Connect, οι πληρωμές/εγγυήσεις πελατών δεν ανοίγουν.';
  }
}

async function startStripeConnect() {
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/connect/start`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw new Error(data.error || 'Η σύνδεση Stripe δεν άνοιξε.');
    location.href = data.url;
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
}

async function refreshStripeConnect() {
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/connect/status`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ο λογαριασμός Stripe δεν διαβάστηκε.');
    currentTenantData.connect_ready = data.connect_ready === true;
    currentTenantData.connect_started = data.connect_started === true;
    renderConnectStatus();
    showToast(data.connect_ready ? 'Το Stripe συνδέθηκε.' : 'Η φόρμα Stripe δεν ολοκληρώθηκε.', !data.connect_ready);
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
}

async function openBillingPortal() {
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/billing/portal`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw new Error(data.error || 'Η διαχείριση δεν άνοιξε.');
    location.href = data.url;
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
}

// [SECTION: JS-SETTINGS]
function showSettingsPanel(name, opts) {
  const list = !!(opts && opts.list);
  const fromPop = !!(opts && opts.fromPop);
  document.querySelectorAll('.settings-panel').forEach((el) => {
    el.classList.toggle('active', el.id === `settingsPanel-${name}`);
  });
  document.querySelectorAll('.settings-nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-settings-panel') === name);
  });
  const shell = document.querySelector('.settings-shell');
  if (shell) shell.classList.toggle('is-detail', !list);
  const main = document.querySelector('.settings-main');
  if (main) main.scrollTop = 0;
  if (managerIsPhone() && !list && !fromPop && !settingsDetailHistory) {
    settingsDetailHistory = true;
    history.pushState({ rhapsodusSettingsDetail: true }, '', location.href);
  }
  if (list) settingsDetailHistory = false;
}

function backSettingsList(fromPop) {
  const shell = document.querySelector('.settings-shell');
  if (shell) shell.classList.remove('is-detail');
  const main = document.querySelector('.settings-main');
  if (main) main.scrollTop = 0;
  if (!fromPop && settingsDetailHistory) {
    settingsDetailHistory = false;
    silentPop += 1;
    history.back();
    return;
  }
  settingsDetailHistory = false;
}

function toggleInfoTip(event, btn) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const pop = btn && btn.nextElementSibling;
  if (!pop) return;
  const willOpen = pop.hasAttribute('hidden');
  document.querySelectorAll('.info-tip-pop').forEach((el) => { el.hidden = true; });
  document.querySelectorAll('.info-tip').forEach((el) => el.setAttribute('aria-expanded', 'false'));
  if (willOpen) {
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  }
}

document.addEventListener('click', (event) => {
  if (event.target.closest && event.target.closest('.info-tip, .info-tip-pop')) return;
  document.querySelectorAll('.info-tip-pop').forEach((el) => { el.hidden = true; });
});

function filterSettingsNav() {
  const input = document.getElementById('settingsSearch');
  const q = String(input && input.value || '').trim().toLocaleLowerCase('el');
  let first = null;
  let currentVisible = false;
  document.querySelectorAll('.settings-nav-btn').forEach((btn) => {
    if (btn.hidden) {
      btn.classList.remove('is-filtered-out');
      return;
    }
    const panel = document.getElementById(`settingsPanel-${btn.getAttribute('data-settings-panel')}`);
    const hay = `${btn.textContent || ''} ${panel ? panel.innerText : ''}`.toLocaleLowerCase('el');
    const match = !q || hay.includes(q);
    btn.classList.toggle('is-filtered-out', !match);
    if (!match) return;
    if (!first) first = btn;
    if (btn.classList.contains('active')) currentVisible = true;
  });
  if (q && !currentVisible && first && !managerIsPhone()) showSettingsPanel(first.getAttribute('data-settings-panel'));
}

function embedSnippetFor(code) {
  const shop = String(code || '').trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(shop)) return '';
  return `<div id="quickbook-${shop}"></div>\n<script src="https://quickbook.gr/widget.js?v=20261210i" data-shop="${shop}" data-target="quickbook-${shop}"></script>`;
}

function fillEmbedSnippet() {
  const box = document.getElementById('embedSnippet');
  if (box) box.value = embedSnippetFor(currentBusinessCode);
}

async function copyEmbedSnippet() {
  const box = document.getElementById('embedSnippet');
  const text = box ? box.value : embedSnippetFor(currentBusinessCode);
  try {
    await navigator.clipboard.writeText(text);
    showToast('Ο κώδικας αντιγράφηκε.');
  } catch (err) {
    if (box) {
      box.focus();
      box.select();
    }
    showToast('Επίλεξε τον κώδικα και αντέγραψέ τον.', true);
  }
}

function syncDepositModeUi() {
  const fixed = document.getElementById('depositModeFixed')?.checked === true;
  const pctWrap = document.getElementById('depositPercentWrap');
  const fixedWrap = document.getElementById('depositFixedWrap');
  if (pctWrap) pctWrap.style.display = fixed ? 'none' : 'block';
  if (fixedWrap) fixedWrap.style.display = fixed ? 'block' : 'none';
  syncPaymentHints();
}

const DEFAULT_FEEDBACK_ASK_TEXT = 'Γεια σου {{name}}.\n\nΗ συνεδρία στο {{shop_service}} τελείωσε. Ελπίζουμε να είσαι ευχαριστημένος.\n\nΈνα σύντομο feedback θα σου πάρει 30″ και θα μας βοηθήσει να εξελιχτούμε!';
const DEFAULT_FEEDBACK_THANKS_TEXT = 'Ευχαριστούμε για το feedback σας. Η γνώμη σας μας βοηθάει να γινόμαστε καλύτεροι.';

function syncFeedbackAskUi() {
  const on = document.getElementById('featFeedback');
  const wrap = document.getElementById('feedbackAskTextWrap');
  const text = document.getElementById('setFeedbackAskText');
  const enabled = !on || on.checked;
  if (wrap) wrap.style.opacity = enabled ? '' : '0.55';
  if (text) text.disabled = !enabled;
}

function syncFeedbackThanksUi() {
  const on = document.getElementById('featFeedbackThanks');
  const wrap = document.getElementById('feedbackThanksTextWrap');
  const text = document.getElementById('setFeedbackThanksText');
  const enabled = !on || on.checked;
  if (wrap) wrap.style.opacity = enabled ? '' : '0.55';
  if (text) text.disabled = !enabled;
}

function syncIntakeModeFields() {
  const requestOn = document.getElementById('intakeModeRequest')?.checked === true;
  const capGroup = document.getElementById('dailyCapGroup');
  if (capGroup) capGroup.hidden = !requestOn;
}

function syncPaymentHints() {
  const shopOn = document.getElementById('setPayShop')?.checked !== false;
  const rulesOn = document.getElementById('holdRulesOn');
  const rulesOff = document.getElementById('holdRulesOff');
  if (rulesOn) rulesOn.hidden = !shopOn;
  if (rulesOff) rulesOff.hidden = shopOn;
  const hoursRaw = Number(document.getElementById('setCancelHours')?.value);
  const hours = Number.isFinite(hoursRaw) ? Math.min(168, Math.max(0, Math.floor(hoursRaw))) : 24;
  const cancelTip = document.getElementById('cancelHoursTip');
  if (cancelTip) {
    const late = hours === 0
      ? 'μετά την έναρξη'
      : (hours === 1 ? 'λιγότερο από 1 ώρα πριν' : `λιγότερο από ${hours} ώρες πριν`);
    cancelTip.textContent = `Ο πελάτης ακυρώνει online μέχρι αυτό το όριο. Η εγγύηση του ραντεβού δεν επιστρέφεται αν ακυρώσει ${late}. Στην πληρωμή online, το ίδιο όριο ισχύει για την επιστροφή του ποσού.`;
  }
  const daysRaw = Number(document.getElementById('setHoldDays')?.value);
  const days = Number.isFinite(daysRaw) ? Math.min(14, Math.max(0, Math.floor(daysRaw))) : 2;
  const holdTip = document.getElementById('holdDaysTip');
  if (holdTip) {
    const when = days === 0
      ? 'αμέσως μετά την κράτηση'
      : (days === 1 ? '1 ημέρα πριν' : `${days} ημέρες πριν`);
    holdTip.textContent = `Τα χρήματα της εγγύησης δεσμεύονται ${when}, ώστε να μην μένουν δεμένα στην κάρτα και να μην δημιουργούν πρόβλημα κινητικότητας στον πελάτη. Τυπικά 1 ή 2 ημέρες πριν, ή όσες βάλεις εδώ. Μέχρι τότε αποθηκεύεται μόνο η κάρτα. Αν την ώρα της δέσμευσης η κάρτα δεν έχει το ποσό, το ραντεβού γίνεται εκκρεμές (αδυναμία εγγύησης) και ενημερώνεστε και οι δύο.`;
  }
}

let settingsSnapshot = '';

function syncOverlapField() {
  const on = document.getElementById('setOverlapOn')?.checked;
  const wrap = document.getElementById('overlapMinutesWrap');
  const input = document.getElementById('setOverlap');
  if (wrap) wrap.hidden = !on;
  if (input) input.disabled = !on;
}

function settingsFormState() {
  const form = document.getElementById('settingsForm');
  if (!form) return '';
  const parts = [];
  form.querySelectorAll('input, select, textarea').forEach((el) => {
    if (el.id === 'currentPassword' || el.id === 'newPassword' || el.id === 'newPassword2') return;
    if (el.type === 'button' || el.type === 'submit' || el.type === 'file') return;
    if (el.type === 'checkbox' || el.type === 'radio') {
      parts.push(`${el.name || el.id}:${el.value}:${el.checked ? '1' : '0'}`);
    } else {
      parts.push(`${el.name || el.id}:${el.value}`);
    }
  });
  return parts.join('\n');
}

function syncSettingsSaveState() {
  const btn = document.getElementById('saveSettingsBtn');
  if (!btn) return;
  btn.disabled = settingsFormState() === settingsSnapshot;
}

function captureSettingsSnapshot() {
  settingsSnapshot = settingsFormState();
  syncSettingsSaveState();
}

function pushKeyBytes(value) {
  const text = String(value || '').trim();
  const pad = text.length % 4 === 0 ? '' : '='.repeat(4 - (text.length % 4));
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function iosNeedsHomeScreen() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  return ios && !standalone;
}

let pushDeviceOn = false;

async function refreshPushUi() {
  const status = document.getElementById('pushStatus');
  const toggle = document.getElementById('pushToggleBtn');
  if (!status || !toggle) return;
  const ready = !!(currentTenantData && currentTenantData.push_public_key);
  if (!ready) {
    status.textContent = 'Οι ειδοποιήσεις δεν είναι έτοιμες στον server ακόμα.';
    toggle.hidden = true;
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    status.textContent = 'Αυτός ο browser δεν δέχεται ειδοποιήσεις.';
    toggle.hidden = true;
    return;
  }
  let on = false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    on = !!(sub && Notification.permission === 'granted');
  } catch (err) {}
  pushDeviceOn = on;
  toggle.hidden = false;
  toggle.textContent = on ? 'Απενεργοποίηση' : 'Ενεργοποίηση';
  toggle.classList.toggle('btn-outline', on);
  toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
  const shopOn = !document.getElementById('pushShopEnabled') || document.getElementById('pushShopEnabled').checked;
  if (!shopOn) status.textContent = 'Κλειστές για το κατάστημα. Άνοιξέ τις και πάτα Αποθήκευση.';
  else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
    status.textContent = 'Ο browser τις έχει μπλοκάρει. Πάτα το κουμπί για τα βήματα.';
  } else status.textContent = on ? 'Ενεργές σε αυτή τη συσκευή.' : 'Κλειστές σε αυτή τη συσκευή.';
  if (on || (typeof Notification !== 'undefined' && Notification.permission === 'granted')) hidePushNudge();
}

async function toggleAdminPush() {
  if (pushDeviceOn) await disableAdminPush();
  else await enableAdminPush();
}

function explainPushBlocked() {
  const text = 'Ο browser έχει μπλοκάρει τις ειδοποιήσεις. Στο Android: Ρυθμίσεις → Εφαρμογές → Chrome → Ειδοποιήσεις → ενεργές. Μετά, στο λουκέτο δίπλα στη διεύθυνση, Ειδοποιήσεις → Να επιτρέπονται, και ξαναπάτα Ενεργοποίηση.';
  const status = document.getElementById('pushStatus');
  if (status) status.textContent = text;
  showToast('Οι ειδοποιήσεις δεν επιτράπηκαν. Δες τα βήματα από κάτω.', true);
}

function requestNotificationPermission() {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value || Notification.permission);
    };
    try {
      const result = Notification.requestPermission(done);
      if (result && typeof result.then === 'function') result.then(done, () => done(Notification.permission));
    } catch (err) {
      done(Notification.permission);
    }
  });
}

function pushOffKey(code) {
  return `qb_push_off_${code || currentBusinessCode || ''}`;
}

function pushOptedOut(code) {
  return localStorage.getItem(pushOffKey(code)) === '1';
}

function setPushOptOut(code, off) {
  const key = pushOffKey(code);
  if (off) localStorage.setItem(key, '1');
  else localStorage.removeItem(key);
}

const MANAGER_SW_URL = 'manager-sw.js?v=20261215i';

async function warmManagerWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register(MANAGER_SW_URL);
  } catch (err) {}
}

// Νέο SW → ένα reload για να πάρει φρέσκο html/js/css (όχι loop).
if ('serviceWorker' in navigator) {
  let swRefreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swRefreshing) return;
    swRefreshing = true;
    window.location.reload();
  });
}

async function ensureAdminPush() {
  if (!currentBusinessCode || !currentTenantData) return;
  if (currentTenantData.features && currentTenantData.features.push === false) return;
  if (pushOptedOut() || iosNeedsHomeScreen()) return;
  if (!window.Notification || Notification.permission !== 'granted') return;
  await subscribeAdminPush({ ask: false, toast: false });
}

async function subscribeAdminPush(options = {}) {
  const ask = options.ask === true;
  const toast = options.toast === true;
  if (!currentBusinessCode || !currentTenantData || !currentTenantData.push_public_key) {
    if (toast) showToast('Οι ειδοποιήσεις δεν είναι έτοιμες στον server.', true);
    return false;
  }
  if (currentTenantData.features && currentTenantData.features.push === false) {
    if (toast) showToast('Οι ειδοποιήσεις είναι κλειστές για το κατάστημα.', true);
    return false;
  }
  if (pushOptedOut()) return false;
  if (iosNeedsHomeScreen()) {
    if (toast) showToast('Στο iPhone πρόσθεσε πρώτα το panel στην αρχική οθόνη.', true);
    return false;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    if (toast) showToast('Αυτός ο browser δεν δέχεται ειδοποιήσεις.', true);
    return false;
  }
  if (Notification.permission === 'denied') {
    if (toast) explainPushBlocked();
    return false;
  }
  let perm = Notification.permission;
  if (perm !== 'granted') {
    if (!ask) return false;
    perm = await requestNotificationPermission();
  }
  if (perm !== 'granted') {
    if (toast) explainPushBlocked();
    return false;
  }
  const reg = await navigator.serviceWorker.register(MANAGER_SW_URL);
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const created = !sub;
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: pushKeyBytes(currentTenantData.push_public_key)
      });
    } catch (err) {
      const friendly = await friendlyPushError(err);
      if (friendly) err.message = friendly;
      throw err;
    }
  }
  const json = sub.toJSON();
  const res = await adminFetch(`/api/${currentBusinessCode}/admin/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: json.endpoint,
      p256dh: json.keys && json.keys.p256dh,
      auth: json.keys && json.keys.auth
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Η εγγραφή δεν ολοκληρώθηκε.');
  const announced = `qb_push_announced_${currentBusinessCode}`;
  if (toast || (created && !localStorage.getItem(announced))) {
    localStorage.setItem(announced, '1');
    showToast('Οι ειδοποιήσεις είναι ενεργές σε αυτή τη συσκευή.');
  }
  refreshPushUi();
  if (devicePushLooksOn()) hidePushNudge();
  return true;
}

async function probePushBlocked() {
  const hints = { permissionDenied: false, pushDenied: false, brave: false };
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      hints.permissionDenied = true;
    }
  } catch (err) {}
  if (navigator.permissions && typeof navigator.permissions.query === 'function') {
    try {
      const note = await navigator.permissions.query({ name: 'notifications' });
      if (note && note.state === 'denied') hints.permissionDenied = true;
    } catch (err) {}
    try {
      const push = await navigator.permissions.query({ name: 'push', userVisibleOnly: true });
      if (push && push.state === 'denied') hints.pushDenied = true;
    } catch (err) {}
  }
  try {
    if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
      hints.brave = !!(await navigator.brave.isBrave());
    }
  } catch (err) {}
  return hints;
}

async function friendlyPushError(err) {
  const msg = String((err && err.message) || '');
  const name = String((err && err.name) || '');
  const blob = `${name} ${msg}`;
  if (/NotAllowedError|denied|not allowed/i.test(blob)) return '';
  const serviceFail = /Push service error|push service|Registration failed|AbortError|NetworkError/i.test(blob);
  if (!serviceFail && !msg) return 'Η εγγραφή δεν ολοκληρώθηκε.';
  if (!serviceFail) return msg || 'Η εγγραφή δεν ολοκληρώθηκε.';
  const hints = await probePushBlocked();
  const bits = [
    'Από ό,τι φαίνεται ο browser μπλοκάρει τις ειδοποιήσεις σε αυτή τη συσκευή.'
  ];
  if (hints.permissionDenied || hints.pushDenied) {
    bits.push('Οι άδειες ειδοποιήσεων φαίνονται κλειστές στις ρυθμίσεις του browser.');
  }
  if (hints.brave) {
    bits.push('Στο Brave συχνά κόβει την υπηρεσία push.');
  }
  bits.push('Δοκίμασε Chrome ή Edge, άνοιξε τις ειδοποιήσεις συστήματος για τον browser, και βεβαιώσου ότι είσαι σε https.');
  return bits.join(' ');
}

async function enableAdminPush() {
  setPushOptOut(currentBusinessCode, false);
  try {
    await subscribeAdminPush({ ask: true, toast: true });
  } catch (err) {
    if (err && (err.name === 'NotAllowedError' || /denied|not allowed/i.test(err.message || ''))) {
      explainPushBlocked();
      return;
    }
    const text = await friendlyPushError(err);
    if (err.message !== 'Unauthorized' && text) showToast(text, true);
  }
}

async function disableAdminPush() {
  if (!currentBusinessCode) return;
  setPushOptOut(currentBusinessCode, true);
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    const endpoint = sub ? sub.endpoint : '';
    if (sub) await sub.unsubscribe();
    if (endpoint) {
      await adminFetch(`/api/${currentBusinessCode}/admin/push/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint })
      });
    }
    showToast('Οι ειδοποιήσεις σταμάτησαν σε αυτή τη συσκευή.');
    refreshPushUi();
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message || 'Η διακοπή δεν ολοκληρώθηκε.', true);
  }
}

function openSettingsModal() {
  if (!currentTenantData) return;
  settingsDetailHistory = false;
  const search = document.getElementById('settingsSearch');
  if (search) search.value = '';
  filterSettingsNav();
  showSettingsPanel('profile', managerIsPhone() ? { list: true } : undefined);
  fillEmbedSnippet();
  const pushShop = document.getElementById('pushShopEnabled');
  if (pushShop) {
    const feats = currentTenantData.features || {};
    pushShop.checked = feats.push !== false;
  }
  const pushActions = document.getElementById('pushActionsEnabled');
  if (pushActions) {
    const feats = currentTenantData.features || {};
    pushActions.checked = feats.push_actions !== false;
  }
  refreshPushUi();
  document.getElementById('setName').value = currentTenantData.name || '';
  document.getElementById('setEmail').value = currentTenantData.email || '';
  const emailNotify = document.getElementById('setEmailNotify');
  if (emailNotify) emailNotify.checked = currentTenantData.email_notify !== false;
  const emailNotifyCustomer = document.getElementById('setEmailNotifyCustomer');
  if (emailNotifyCustomer) emailNotifyCustomer.checked = currentTenantData.email_notify_customer !== false;
  const emailRemind3d = document.getElementById('setEmailRemind3d');
  if (emailRemind3d) emailRemind3d.checked = currentTenantData.email_remind_3d !== false;
  const emailRemind1h = document.getElementById('setEmailRemind1h');
  if (emailRemind1h) emailRemind1h.checked = currentTenantData.email_remind_1h !== false;
  const clientHold = document.getElementById('setClientHold');
  if (clientHold) clientHold.checked = currentTenantData.client_hold_enabled === true;
  const payOnline = document.getElementById('setPayOnline');
  if (payOnline) payOnline.checked = currentTenantData.pay_online_enabled !== false;
  const payShop = document.getElementById('setPayShop');
  if (payShop) payShop.checked = currentTenantData.pay_shop_enabled !== false;
  const depositPct = document.getElementById('setDepositPercent');
  if (depositPct) depositPct.value = currentTenantData.deposit_percent || 50;
  const depositFixed = document.getElementById('setDepositFixed');
  if (depositFixed) depositFixed.value = currentTenantData.deposit_fixed_euros || 1;
  const modeFixed = currentTenantData.deposit_mode === 'fixed';
  const modePct = document.getElementById('depositModePercent');
  const modeFix = document.getElementById('depositModeFixed');
  if (modePct) modePct.checked = !modeFixed;
  if (modeFix) modeFix.checked = modeFixed;
  syncDepositModeUi();
  const cancelHours = document.getElementById('setCancelHours');
  if (cancelHours) cancelHours.value = currentTenantData.cancel_hours === 0 ? 0 : (currentTenantData.cancel_hours || 24);
  const holdDays = document.getElementById('setHoldDays');
  if (holdDays) holdDays.value = currentTenantData.hold_days_before === 0 ? 0 : (currentTenantData.hold_days_before ?? 2);
  const feats = currentTenantData.features || {};
  const featBucket = document.getElementById('featBucket');
  if (featBucket) featBucket.checked = feats.bucket !== false;
  const featWaitlist = document.getElementById('featWaitlist');
  if (featWaitlist) featWaitlist.checked = featureOn('waitlist');
  const featInstagram = document.getElementById('featInstagram');
  if (featInstagram) featInstagram.checked = feats.instagram !== false;
  const featFeedback = document.getElementById('featFeedback');
  if (featFeedback) featFeedback.checked = feats.feedback !== false;
  const featFeedbackThanks = document.getElementById('featFeedbackThanks');
  if (featFeedbackThanks) featFeedbackThanks.checked = feats.feedback_thanks !== false;
  const feedbackAskText = document.getElementById('setFeedbackAskText');
  if (feedbackAskText) {
    feedbackAskText.value = String(currentTenantData.feedback_ask_text || '').trim()
      || DEFAULT_FEEDBACK_ASK_TEXT;
  }
  const feedbackThanksText = document.getElementById('setFeedbackThanksText');
  if (feedbackThanksText) {
    feedbackThanksText.value = currentTenantData.feedback_thanks_text
      || DEFAULT_FEEDBACK_THANKS_TEXT;
  }
  syncFeedbackAskUi();
  syncFeedbackThanksUi();
  fillGroupsSettings(currentTenantData.groups || {});
  renderConnectStatus();
  document.getElementById('setPhone').value = currentTenantData.phone || '';
  document.getElementById('setAddress').value = currentTenantData.address || '';
  const requestMode = currentTenantData.intake_mode === 'request';
  const intakeRequest = document.getElementById('intakeModeRequest');
  const intakeSlots = document.getElementById('intakeModeSlots');
  if (intakeRequest) intakeRequest.checked = requestMode;
  if (intakeSlots) intakeSlots.checked = !requestMode;
  const dailyCap = document.getElementById('setDailyCap');
  if (dailyCap) {
    const cap = Number(currentTenantData.daily_cap);
    dailyCap.value = String(Number.isFinite(cap) && cap > 0 ? Math.min(20, Math.floor(cap)) : 0);
  }
  syncIntakeModeFields();
  syncPaymentHints();
  document.getElementById('setLogo').value = currentTenantData.logo_url || '';
  hostedLogoUrl = isHostedShopLogo(currentTenantData.logo_url) ? String(currentTenantData.logo_url) : '';
  const logoLink = document.getElementById('setLogoLink');
  const logoLinkToggle = document.getElementById('setLogoLinkToggle');
  if (logoLink) {
    logoLink.value = '';
    logoLink.hidden = true;
  }
  if (logoLinkToggle) {
    logoLinkToggle.textContent = 'Πρόσθεσε σύνδεσμο';
    logoLinkToggle.setAttribute('aria-expanded', 'false');
  }
  const savedLogoBg = logoBgColor(currentTenantData.logo_bg);
  const logoBgOn = document.getElementById('setLogoBgOn');
  const logoBg = document.getElementById('setLogoBg');
  if (logoBgOn) logoBgOn.checked = !!savedLogoBg;
  if (logoBg) logoBg.value = savedLogoBg || '#ffffff';
  logoLocalPreview = '';
  document.getElementById('setColor').value = currentTenantData.brand_color || '#4f46e5';
  document.getElementById('setBookingSubtitle').value = currentTenantData.booking_subtitle || '';
  document.getElementById('setWelcomeText').value = currentTenantData.welcome_text || '';
  document.getElementById('setSuccessMessage').value = currentTenantData.success_message || '';
  const savedColors = currentTenantData.theme_colors || {};
  document.querySelectorAll('#setThemeCustom [data-tone]').forEach((input) => {
    const color = String(savedColors[input.dataset.tone] || '');
    if (/^#[0-9a-fA-F]{6}$/.test(color)) input.value = color;
  });
  const savedTheme = currentTenantData.client_theme === 'custom' || Object.prototype.hasOwnProperty.call(CLIENT_THEME_TONES, currentTenantData.client_theme)
    ? currentTenantData.client_theme
    : '';
  if (savedTheme && savedTheme !== 'custom' && CLIENT_THEME_TONES[savedTheme]) {
    lastNonCustomTheme = savedTheme;
  } else if (savedTheme === 'custom') {
    lastNonCustomTheme = lastNonCustomTheme || 'blush';
  }
  // Αν υπάρχουν αποθηκευμένα custom tones (από DB), κράτα τα για επαναφορά.
  if (Object.keys(savedColors).length) {
    savedCustomTheme = {
      tones: Object.assign({}, readCustomThemeTones()),
      brand: /^#[0-9a-fA-F]{6}$/.test(String(currentTenantData.brand_color || ''))
        ? currentTenantData.brand_color
        : (document.getElementById('setColor')?.value || '')
    };
    paintCustomThemeSwatch(savedCustomTheme.tones);
  }
  document.querySelectorAll('input[name="clientTheme"]').forEach(r => {
    r.checked = r.value === savedTheme;
  });
  document.getElementById('setBuffer').value = currentTenantData.buffer_minutes || 0;
  const overlapRaw = currentTenantData.overlap_minutes;
  const overlapSaved = overlapRaw === undefined || overlapRaw === null || overlapRaw === ''
    ? 0
    : Math.max(0, parseInt(overlapRaw, 10) || 0);
  const overlapOn = document.getElementById('setOverlapOn');
  const overlapInput = document.getElementById('setOverlap');
  if (overlapOn) overlapOn.checked = overlapSaved > 0;
  if (overlapInput) overlapInput.value = String(overlapSaved > 0 ? Math.min(180, overlapSaved) : 30);
  syncOverlapField();
  renderBillingBox();
  const fields = formFieldsFromTenant(currentTenantData);
  document.getElementById('formFieldPhone').checked = fields.phone;
  document.getElementById('formFieldEmail').checked = fields.email;
  syncEmailFieldWarn();
  document.getElementById('formFieldNotes').checked = fields.notes;
  const extras = fields.extras || [];
  for (let i = 1; i <= 3; i++) {
    const box = document.getElementById('formFieldExtra' + i);
    const input = document.getElementById('formFieldExtraLabel' + i);
    if (!box || !input) continue;
    box.checked = i <= extras.length;
    input.value = extras[i - 1] || '';
  }
  syncExtraFields();
  syncFormFieldSelect();
  document.getElementById('setTelegramChatId').value = currentTenantData.telegram_chat_id || '';
  const botUser = String(currentTenantData.telegram_bot_username || '').replace(/^@/, '');
  const botWrap = document.getElementById('telegramBotLinkWrap');
  const botLink = document.getElementById('telegramBotLink');
  if (botWrap && botLink && /^[A-Za-z0-9_]{5,32}$/.test(botUser)) {
    botLink.href = `https://t.me/${botUser}`;
    botLink.textContent = `Άνοιξε @${botUser}`;
    botWrap.style.display = 'block';
  } else if (botWrap) {
    botWrap.style.display = 'none';
  }
  const mobileUrl = document.getElementById('managerMobileUrl');
  if (mobileUrl) mobileUrl.value = managerLoginUrl();
  paintCalendarSettings();
  document.getElementById('currentPassword').value = '';
  document.getElementById('newPassword').value = '';
  document.getElementById('newPassword2').value = '';

  const workDays = currentTenantData.work_days || [1, 2, 3, 4, 5];
  const splitHours = splitShopHours(workDays, currentTenantData.working_hours);
  document.querySelectorAll('input[name="w_day"]').forEach(cb => {
    cb.checked = splitHours.baseDays.includes(String(cb.value));
  });
  syncNamedChecks('w_day', 'selectAllDays');
  fillShiftList('setShiftsList', splitHours.baseShifts);
  const exceptionBox = document.getElementById('hoursExceptions');
  if (exceptionBox) exceptionBox.innerHTML = '';
  splitHours.exceptions.forEach((exception) => addHoursException(exception.days, exception.shifts, true));

  const servicesList = document.getElementById('setServicesList');
  servicesList.innerHTML = '';
  (currentTenantData.services || []).forEach(s => {
    const row = document.createElement('div');
    row.className = 'service-row';
    row.innerHTML = serviceRowHtml(s.name, s.duration || 60, optionalPriceInputValue(s.price));
    servicesList.appendChild(row);
  });

  updateAppearancePreview();
  captureSettingsSnapshot();
  openModal('settingsModal');
  lucide.createIcons();
}

let logoLocalPreview = '';
let hostedLogoUrl = '';

function isHostedShopLogo(value) {
  const text = String(value || '');
  return /quickbook\.gr\/logos\/shops\//i.test(text)
    || /github\.io\//i.test(text)
    || /githubusercontent\.com\//i.test(text);
}

function syncLogoLinkField() {
  const link = document.getElementById('setLogoLink');
  const stored = document.getElementById('setLogo');
  if (!link || !stored || link.hidden) return;
  const typed = link.value.trim();
  stored.value = typed || hostedLogoUrl || '';
}

function toggleLogoLinkField() {
  const link = document.getElementById('setLogoLink');
  const toggle = document.getElementById('setLogoLinkToggle');
  const stored = document.getElementById('setLogo');
  if (!link || !stored) return;
  const opening = link.hidden;
  if (opening) {
    link.hidden = false;
    const current = stored.value.trim();
    link.value = current && !isHostedShopLogo(current) ? current : '';
    link.focus();
  } else {
    syncLogoLinkField();
    link.hidden = true;
    link.value = '';
  }
  if (toggle) {
    toggle.textContent = link.hidden ? 'Πρόσθεσε σύνδεσμο' : 'Απόκρυψη συνδέσμου';
    toggle.setAttribute('aria-expanded', link.hidden ? 'false' : 'true');
  }
  updateAppearancePreview();
}

function logoBgColor(value) {
  const text = String(value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(text) ? text : '';
}

function applyLogoBackground(el, color) {
  if (!el) return;
  const hex = logoBgColor(color);
  el.classList.toggle('has-logo-bg', !!hex);
  el.style.backgroundColor = hex;
}

function applyStoreLogo(tenant) {
  const img = document.getElementById('storeLogo');
  if (!img) return;
  const name = String((tenant && tenant.name) || '').trim();
  const remote = displayLogoUrl(String((tenant && tenant.logo_url) || '').trim());
  const fallback = 'logos/quickbook_cropped.png';
  img.alt = name ? `Λογότυπο ${name}` : 'Λογότυπο';
  img.referrerPolicy = 'no-referrer';
  img.hidden = false;
  img.onerror = () => {
    img.onerror = null;
    if (!img.src.endsWith(fallback)) img.src = fallback;
  };
  img.src = remote || fallback;
  applyLogoBackground(img, tenant && tenant.logo_bg);
}

function displayLogoUrl(value) {
  let text = String(value || '').trim();
  if (!text) return '';
  if (/^http:\/\//i.test(text)) text = `https://${text.slice(7)}`;
  if (!/^https:\/\/\S+$/i.test(text)) return '';
  const driveFile = text.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  const driveQuery = text.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (driveFile || (/drive\.google\.com|docs\.google\.com/i.test(text) && driveQuery)) {
    return `https://lh3.googleusercontent.com/d/${(driveFile || driveQuery)[1]}`;
  }
  if (/dropbox\.com\//i.test(text)) {
    try {
      const url = new URL(text);
      url.searchParams.set('raw', '1');
      url.searchParams.delete('dl');
      return url.toString();
    } catch (err) {}
  }
  return text;
}

function updateAppearancePreview(event) {
  const preview = document.getElementById('clientAppearancePreview');
  if (!preview) return;

  const picked = event && event.target && event.target.name === 'clientTheme' ? event.target.value : '';
  const customBox = document.getElementById('setThemeCustom');
  const leavingCustom = !!(picked && picked !== 'custom' && customBox && !customBox.hidden);
  const enteringCustom = !!(picked === 'custom' && customBox && customBox.hidden);

  if (leavingCustom) snapshotCustomTheme();

  if (picked && picked !== 'custom' && CLIENT_THEME_TONES[picked]) {
    lastNonCustomTheme = picked;
    const color = document.getElementById('setColor');
    if (color) color.value = CLIENT_THEME_TONES[picked].brand;
  }

  if (enteringCustom) {
    // Αν υπάρχει ήδη δικό σου θέμα, επαναφορά · αλλιώς seed από το τελευταίο preset.
    if (!applySavedCustomTheme()) seedThemeCustomFrom(lastNonCustomTheme);
  }

  const checked = (document.querySelector('input[name="clientTheme"]:checked') || {}).value;
  const theme = checked || (currentTenantData && currentTenantData.client_theme) || 'light';
  if (customBox) customBox.hidden = theme !== 'custom';
  if (theme === 'custom') snapshotCustomTheme();

  const rawBrand = document.getElementById('setColor').value || '#4f46e5';
  const brandColor = /^#[0-9a-fA-F]{6}$/.test(rawBrand) ? rawBrand : '#4f46e5';
  const remoteLogo = displayLogoUrl(document.getElementById('setLogo').value.trim());
  const logoUrl = logoLocalPreview || remoteLogo || 'logos/quickbook_cropped.png';
  const logo = document.getElementById('previewLogo');
  const welcome = document.getElementById('setWelcomeText').value.trim();

  preview.dataset.previewTheme = theme;
  preview.style.setProperty('--preview-brand', brandColor);
  preview.style.setProperty('--preview-on', brandInk(brandColor));
  applyAppearancePreviewTones(preview, theme, brandColor);
  document.getElementById('previewName').textContent =
    document.getElementById('setName').value.trim() || 'Η επιχείρησή σας';
  document.getElementById('previewSubtitle').textContent =
    document.getElementById('setBookingSubtitle').value.trim() || 'Κλείστε το ραντεβού σας εύκολα και γρήγορα';
  document.getElementById('previewWelcome').textContent = welcome || 'Καλώς ήρθατε!';
  document.getElementById('previewWelcome').style.display = welcome ? 'block' : 'none';
  document.getElementById('previewSuccess').textContent =
    document.getElementById('setSuccessMessage').value.trim() || 'Η κράτησή σας καταχωρήθηκε!';

  logo.referrerPolicy = 'no-referrer';
  logo.onerror = () => {
    logo.onerror = null;
    logo.src = 'logos/quickbook_cropped.png';
  };
  logo.src = logoUrl;
  const logoBgOn = document.getElementById('setLogoBgOn');
  const logoBg = document.getElementById('setLogoBg');
  if (logoBg && logoBgOn) logoBg.disabled = !logoBgOn.checked;
  applyLogoBackground(logo, logoBgOn && logoBgOn.checked ? logoBg.value : '');
  syncShopLogoCard();
}

const LOGO_MAX_BYTES = 1_500_000;
const LOGO_READ_MAX_BYTES = 8_000_000;
const mgrLogoEdit = {
  img: null,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  drag: null
};

function setLogoFileError(text, soft = false) {
  const el = document.getElementById('setLogoError');
  if (!el) return;
  const msg = String(text || '').trim();
  el.hidden = !msg;
  el.textContent = msg;
  el.classList.toggle('is-soft', !!(msg && soft));
  if (msg) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function setMgrLogoEditError(text) {
  const el = document.getElementById('mgrLogoEditError');
  if (!el) return;
  const msg = String(text || '').trim();
  el.hidden = !msg;
  el.textContent = msg;
}

function clampMgrLogoPan() {
  const stage = document.getElementById('mgrLogoEditStage');
  const img = mgrLogoEdit.img;
  if (!stage || !img) return;
  const size = stage.clientWidth || 240;
  const base = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const scale = base * mgrLogoEdit.zoom;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const maxX = Math.max(0, (dw - size) / 2);
  const maxY = Math.max(0, (dh - size) / 2);
  mgrLogoEdit.offsetX = Math.max(-maxX, Math.min(maxX, mgrLogoEdit.offsetX));
  mgrLogoEdit.offsetY = Math.max(-maxY, Math.min(maxY, mgrLogoEdit.offsetY));
}

function paintMgrLogoEditor() {
  const stage = document.getElementById('mgrLogoEditStage');
  const view = document.getElementById('mgrLogoEditImg');
  if (!stage || !view || !mgrLogoEdit.img) return;
  const size = stage.clientWidth || 240;
  const base = Math.max(size / mgrLogoEdit.img.naturalWidth, size / mgrLogoEdit.img.naturalHeight);
  const scale = base * mgrLogoEdit.zoom;
  const dw = mgrLogoEdit.img.naturalWidth * scale;
  const dh = mgrLogoEdit.img.naturalHeight * scale;
  clampMgrLogoPan();
  view.style.width = `${dw}px`;
  view.style.height = `${dh}px`;
  view.style.transform = `translate(calc(-50% + ${mgrLogoEdit.offsetX}px), calc(-50% + ${mgrLogoEdit.offsetY}px))`;
}

function closeLogoEditorModal() {
  closeModal('logoEditModal');
  mgrLogoEdit.img = null;
  mgrLogoEdit.zoom = 1;
  mgrLogoEdit.offsetX = 0;
  mgrLogoEdit.offsetY = 0;
  mgrLogoEdit.drag = null;
  const zoom = document.getElementById('mgrLogoZoom');
  if (zoom) zoom.value = '1';
  setMgrLogoEditError('');
}

function exportMgrLogoCrop() {
  const img = mgrLogoEdit.img;
  const stage = document.getElementById('mgrLogoEditStage');
  if (!img || !stage) return '';
  const out = 512;
  const size = stage.clientWidth || 240;
  const base = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const scale = base * mgrLogoEdit.zoom;
  const ratio = out / size;
  const canvas = document.createElement('canvas');
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const dw = img.naturalWidth * scale * ratio;
  const dh = img.naturalHeight * scale * ratio;
  const dx = (out - dw) / 2 + mgrLogoEdit.offsetX * ratio;
  const dy = (out - dh) / 2 + mgrLogoEdit.offsetY * ratio;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out, out);
  ctx.drawImage(img, dx, dy, dw, dh);
  try {
    let quality = 0.92;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > LOGO_MAX_BYTES * 1.37 && quality > 0.55) {
      quality -= 0.08;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    return dataUrl;
  } catch (err) {
    return '';
  }
}

function currentShopLogoSrc() {
  const stored = displayLogoUrl(document.getElementById('setLogo')?.value.trim() || '');
  return logoLocalPreview || stored || '';
}

function syncShopLogoCard() {
  const card = document.getElementById('shopLogoCard');
  const thumb = document.getElementById('shopLogoThumb');
  if (!card || !thumb) return;
  const src = currentShopLogoSrc();
  const fallback = 'logos/quickbook_cropped.png';
  const hasOwn = !!(src && src !== fallback);
  card.hidden = !hasOwn;
  if (!hasOwn) return;
  thumb.referrerPolicy = 'no-referrer';
  thumb.onerror = () => {
    thumb.onerror = null;
    card.hidden = true;
  };
  thumb.src = src;
  const logoBgOn = document.getElementById('setLogoBgOn');
  const logoBg = document.getElementById('setLogoBg');
  applyLogoBackground(thumb, logoBgOn && logoBgOn.checked ? logoBg?.value : '');
}

function openLogoEditorWithDataUrl(dataUrl, opts = {}) {
  const src = String(dataUrl || '');
  const isData = /^data:image\/(png|jpeg|jpg|webp)/i.test(src);
  const isBlob = /^blob:/i.test(src);
  const isHttp = /^https?:\/\//i.test(src);
  if (!isData && !isBlob && !isHttp) {
    setLogoFileError('Λάθος τύπος αρχείου. Μόνο PNG, JPG ή WEBP.');
    showToast('Μόνο PNG, JPG ή WEBP.', true);
    return;
  }
  const view = document.getElementById('mgrLogoEditImg');
  const zoom = document.getElementById('mgrLogoZoom');
  const img = new Image();
  if (isHttp) img.crossOrigin = 'anonymous';
  img.onload = () => {
    mgrLogoEdit.img = img;
    mgrLogoEdit.zoom = 1;
    mgrLogoEdit.offsetX = 0;
    mgrLogoEdit.offsetY = 0;
    if (view) {
      if (isHttp) view.crossOrigin = 'anonymous';
      view.src = src;
    }
    if (zoom) zoom.value = '1';
    setMgrLogoEditError(opts.warn || '');
    openModal('logoEditModal');
    requestAnimationFrame(paintMgrLogoEditor);
  };
  img.onerror = () => {
    setLogoFileError('Η εικόνα δεν διαβάστηκε.');
    showToast('Η εικόνα δεν διαβάστηκε.', true);
  };
  img.src = src;
}

async function beginShopLogoEdit(file) {
  if (!file || !currentBusinessCode) return;
  setLogoFileError('');
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
    setLogoFileError('Λάθος τύπος αρχείου. Μόνο PNG, JPG ή WEBP.');
    showToast('Λάθος τύπος αρχείου. Μόνο PNG, JPG ή WEBP.', true);
    return;
  }
  if (file.size > LOGO_READ_MAX_BYTES) {
    setLogoFileError('Η εικόνα είναι πολύ μεγάλη για επεξεργασία. Διάλεξε αρχείο έως 8 MB.');
    showToast('Η εικόνα είναι πολύ μεγάλη για επεξεργασία. Έως 8 MB.', true);
    return;
  }
  if (file.size > LOGO_MAX_BYTES) {
    setLogoFileError('Μεγάλη εικόνα — ρύθμισέ την στο παράθυρο· θα συμπιεστεί πριν το ανέβασμα.', true);
  }
  let dataUrl = '';
  try {
    dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read'));
      reader.readAsDataURL(file);
    });
  } catch (err) {
    setLogoFileError('Η εικόνα δεν διαβάστηκε.');
    showToast('Η εικόνα δεν διαβάστηκε.', true);
    return;
  }
  openLogoEditorWithDataUrl(dataUrl);
}

async function openExistingShopLogoEditor() {
  if (!currentBusinessCode) return;
  const src = currentShopLogoSrc();
  if (!src) {
    showToast('Δεν υπάρχει ακόμα λογότυπο. Ανέβασε ένα αρχείο.', true);
    return;
  }
  setLogoFileError('');
  if (/^data:image\//i.test(src) || /^blob:/i.test(src)) {
    openLogoEditorWithDataUrl(src);
    return;
  }
  try {
    const res = await fetch(src, { mode: 'cors', credentials: 'omit', cache: 'no-cache' });
    if (!res.ok) throw new Error('fetch');
    const blob = await res.blob();
    if (blob.size > LOGO_READ_MAX_BYTES) {
      setLogoFileError('Η εικόνα είναι πολύ μεγάλη για επεξεργασία.');
      showToast('Η εικόνα είναι πολύ μεγάλη για επεξεργασία.', true);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    openLogoEditorWithDataUrl(objectUrl);
  } catch (err) {
    openLogoEditorWithDataUrl(src, {
      warn: 'Αν αποτύχει η αποθήκευση, ξανανέβασε το αρχείο (περιορισμός CORS).'
    });
  }
}

async function applyMgrLogoEdit() {
  const dataUrl = exportMgrLogoCrop();
  if (!dataUrl) {
    setMgrLogoEditError('Δεν μπόρεσε να αποθηκευτεί η επεξεργασία. Ξανανέβασε το αρχείο και δοκίμασε ξανά.');
    return;
  }
  if (dataUrl.length > LOGO_MAX_BYTES * 1.37) {
    setMgrLogoEditError('Η εικόνα έμεινε μεγάλη μετά τη συμπίεση. Ζουμάρισε λιγότερο ή διάλεξε άλλη.');
    return;
  }
  setMgrLogoEditError('');
  closeLogoEditorModal();
  await uploadShopLogoDataUrl(dataUrl);
}

function bindMgrLogoDrag() {
  const stage = document.getElementById('mgrLogoEditStage');
  if (!stage || stage.dataset.dragBound) return;
  stage.dataset.dragBound = '1';
  const point = (event) => {
    if (event.touches && event.touches[0]) {
      return { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }
    return { x: event.clientX, y: event.clientY };
  };
  stage.addEventListener('pointerdown', (event) => {
    if (!mgrLogoEdit.img) return;
    const p = point(event);
    mgrLogoEdit.drag = { x: p.x, y: p.y, ox: mgrLogoEdit.offsetX, oy: mgrLogoEdit.offsetY };
    stage.classList.add('is-dragging');
    event.preventDefault();
  });
  window.addEventListener('pointermove', (event) => {
    if (!mgrLogoEdit.drag) return;
    const p = point(event);
    mgrLogoEdit.offsetX = mgrLogoEdit.drag.ox + (p.x - mgrLogoEdit.drag.x);
    mgrLogoEdit.offsetY = mgrLogoEdit.drag.oy + (p.y - mgrLogoEdit.drag.y);
    paintMgrLogoEditor();
    event.preventDefault();
  });
  const end = () => {
    mgrLogoEdit.drag = null;
    stage.classList.remove('is-dragging');
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

async function uploadShopLogoDataUrl(dataUrl) {
  if (!dataUrl || !currentBusinessCode) return;
  logoLocalPreview = dataUrl;
  updateAppearancePreview();
  const wasClean = settingsFormState() === settingsSnapshot;
  setLogoFileError('');
  showToast('Ανεβαίνει το λογότυπο…');
  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/logo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Το λογότυπο δεν ανέβηκε.');
    document.getElementById('setLogo').value = data.logo_url || '';
    hostedLogoUrl = isHostedShopLogo(data.logo_url) ? String(data.logo_url || '') : '';
    const logoLink = document.getElementById('setLogoLink');
    const logoLinkToggle = document.getElementById('setLogoLinkToggle');
    if (logoLink) {
      logoLink.value = '';
      logoLink.hidden = true;
    }
    if (logoLinkToggle) {
      logoLinkToggle.textContent = 'Πρόσθεσε σύνδεσμο';
      logoLinkToggle.setAttribute('aria-expanded', 'false');
    }
    if (currentTenantData) currentTenantData.logo_url = data.logo_url || '';
    applyStoreLogo(currentTenantData);
    updateAppearancePreview();
    if (wasClean) captureSettingsSnapshot();
    else syncSettingsSaveState();
    showToast('Ανέβηκε. Στη φόρμα του πελάτη φαίνεται σε ένα-δύο λεπτά.');
  } catch (err) {
    logoLocalPreview = '';
    updateAppearancePreview();
    if (err.message !== 'Unauthorized') {
      setLogoFileError(err.message || 'Το λογότυπο δεν ανέβηκε.');
      showToast(err.message || 'Το λογότυπο δεν ανέβηκε.', true);
    }
  }
}

// [SECTION: JS-OVERLAY] — στοίβα overlay + history.back() για Android/iOS Back
function lastOverlayIndex(kind, id) {
  for (let i = overlayStack.length - 1; i >= 0; i--) {
    if (overlayStack[i].kind === kind && overlayStack[i].id === id) return i;
  }
  return -1;
}

function hideOverlay(kind, id) {
  if (kind === 'modal' && id === 'actionModal' && pendingCalendarRevert) {
    const revert = pendingCalendarRevert;
    pendingCalendarRevert = null;
    try { revert(); } catch (e) {}
  }
  if (kind === 'drawer') {
    const drawer = document.getElementById('clientDrawer');
    if (drawer) drawer.classList.remove('open');
    return;
  }
  const el = document.getElementById(id);
  if (el) el.style.display = 'none';
}

function isOverlayVisible(kind, id) {
  if (kind === 'drawer') {
    const drawer = document.getElementById('clientDrawer');
    return !!(drawer && drawer.classList.contains('open'));
  }
  const el = document.getElementById(id);
  return !!(el && el.style.display === 'flex');
}

function pushOverlay(kind, id) {
  if (overlayStack.some(item => item.kind === kind && item.id === id)) return;
  overlayStack.push({ kind, id });
  history.pushState({ rhapsodusOverlay: true, kind, id, n: overlayStack.length }, '', location.href);
}

/** Κλείσιμο χωρίς history.back — μόνο όταν το entry θα ξαναχτιστεί αμέσως από replace/go. */
function detachOverlayQuiet(kind, id) {
  hideOverlay(kind, id);
  const idx = lastOverlayIndex(kind, id);
  if (idx === -1) return false;
  overlayStack.splice(idx, 1);
  return true;
}

/**
 * Ανοίγει modal στη θέση των candidates στο history.
 * drop=1 → replaceState. drop≥2 → history.go(-drop) + νέο push (αλλιώς orphan Back → έξοδος από την εφαρμογή).
 */
function openModalReplacing(id, candidates = []) {
  const want = new Set(Array.isArray(candidates) ? candidates : []);
  let drop = 0;
  while (overlayStack.length) {
    const top = overlayStack[overlayStack.length - 1];
    if (top.kind !== 'modal' || !want.has(top.id)) break;
    hideOverlay('modal', top.id);
    overlayStack.pop();
    drop += 1;
  }
  for (const cand of want) detachOverlayQuiet('modal', cand);

  if (drop <= 0) {
    openModal(id);
    return;
  }
  if (drop === 1) {
    openModal(id, { replaceHistory: true });
    return;
  }
  const prev = afterSilentPops;
  afterSilentPops = () => {
    if (typeof prev === 'function') prev();
    openModal(id);
  };
  silentPop += drop;
  history.go(-drop);
}

function closeOverlay(kind, id) {
  if (!isOverlayVisible(kind, id)) return;
  hideOverlay(kind, id);
  const idx = lastOverlayIndex(kind, id);
  if (idx === -1) return;
  const isTop = idx === overlayStack.length - 1;
  overlayStack.splice(idx, 1);
  if (isTop) {
    silentPop += 1;
    history.back();
  }
}

function dismissTopOverlay() {
  const top = overlayStack[overlayStack.length - 1];
  if (!top) return false;
  closeOverlay(top.kind, top.id);
  return true;
}

function showHomeGuide(kind) {
  const root = document.querySelector('#homeGuideModal .home-guide');
  if (!root) return;
  const android = kind === 'android';
  root.classList.toggle('is-android', android);
  root.classList.toggle('is-ios', !android);
  const iosBtn = document.getElementById('homeGuideIos');
  const androidBtn = document.getElementById('homeGuideAndroid');
  if (iosBtn) {
    iosBtn.classList.toggle('is-on', !android);
    iosBtn.setAttribute('aria-selected', android ? 'false' : 'true');
  }
  if (androidBtn) {
    androidBtn.classList.toggle('is-on', android);
    androidBtn.setAttribute('aria-selected', android ? 'true' : 'false');
  }
}

function homeGuideDefault() {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const touchMac = platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || touchMac) return 'ios';
  return /Android|Linux/i.test(platform) ? 'android' : 'ios';
}

function openModal(id, opts = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  const already = el.style.display === 'flex';
  el.style.display = 'flex';
  if (id === 'homeGuideModal') {
    renderInstallQr();
    showHomeGuide(homeGuideDefault());
  }
  if (!already) {
    if (opts.replaceHistory) {
      if (!overlayStack.some((item) => item.kind === 'modal' && item.id === id)) {
        overlayStack.push({ kind: 'modal', id });
      }
      history.replaceState(
        { rhapsodusOverlay: true, kind: 'modal', id, n: overlayStack.length },
        '',
        location.href
      );
    } else {
      pushOverlay('modal', id);
    }
  }
  el.style.zIndex = String(100 + Math.max(1, overlayStack.length) * 10);
  lucide.createIcons();
}

function closeModal(id) {
  if (id === 'supportModal') stopSupportPoll();
  if (id === 'settingsModal' && settingsDetailHistory) {
    settingsDetailHistory = false;
    silentPop += 1;
    history.back();
  }
  closeOverlay('modal', id);
  if (id === 'dayBriefModal' || id === 'homeGuideModal') {
    window.setTimeout(() => maybeShowPushNudge(), 350);
  }
}

const DAY_LABELS = { 0: 'Κυριακή', 1: 'Δευτέρα', 2: 'Τρίτη', 3: 'Τετάρτη', 4: 'Πέμπτη', 5: 'Παρασκευή', 6: 'Σάββατο' };

function clockPart(value) {
  const match = String(value || '').match(/(\d{1,2}):(\d{2})/);
  const hourNum = match ? Number(match[1]) : 9;
  const minuteNum = match ? Number(match[2]) : 0;
  const hour = match && hourNum <= 23 ? String(hourNum).padStart(2, '0') : '09';
  const minute = match && minuteNum <= 59 ? match[2] : '00';
  return { hour, minute };
}

function shiftClock(value, kind) {
  const picked = clockPart(value);
  const minutes = ['00', '30'];
  if (!minutes.includes(picked.minute)) minutes.push(picked.minute);
  const hourBtns = Array.from({ length: 24 }, (_, i) => {
    const hour = String(i).padStart(2, '0');
    return `<button type="button" class="shift-tick${hour === picked.hour ? ' is-on' : ''}" data-h="${hour}">${hour}</button>`;
  }).join('');
  const minuteBtns = minutes.map((minute) => `<button type="button" class="shift-tick${minute === picked.minute ? ' is-on' : ''}" data-m="${minute}">${minute}</button>`).join('');
  return `
    <div class="shift-clock" data-kind="${kind}">
      <button type="button" class="shift-clock-btn">${picked.hour}:${picked.minute}</button>
      <div class="shift-clock-panel" hidden>
        <div class="shift-clock-col">${hourBtns}</div>
        <div class="shift-clock-col shift-clock-mins">${minuteBtns}</div>
      </div>
      <input type="hidden" class="shift-${kind}-h" value="${picked.hour}">
      <input type="hidden" class="shift-${kind}-m" value="${picked.minute}">
    </div>`;
}

function shiftRowHtml(start, end) {
  return `
    <div class="shift-row">
      <span class="shift-k">Από</span> ${shiftClock(start, 'start')}
      <span class="shift-k">Έως</span> ${shiftClock(end, 'end')}
      <button type="button" class="btn btn-danger paused-lock" onclick="this.parentElement.remove()" style="padding:0.5rem;"><i data-lucide="trash-2" size="14"></i></button>
      <p class="shift-foul" hidden>Η λήξη είναι πριν την έναρξη.</p>
    </div>
  `;
}

function fillShiftList(listId, shifts) {
  const list = document.getElementById(listId);
  if (!list) return;
  list.innerHTML = '';
  (shifts && shifts.length ? shifts : [{ start: '09:00', end: '21:00' }]).forEach(sh => {
    list.insertAdjacentHTML('beforeend', shiftRowHtml(sh.start || '09:00', sh.end || '17:00'));
  });
  list.querySelectorAll('.shift-row').forEach(markShiftRow);
}

function collectShifts(listEl) {
  const hours = [];
  if (!listEl) return hours;
  listEl.querySelectorAll('.shift-row').forEach(row => {
    const start = `${row.querySelector('.shift-start-h')?.value || ''}:${row.querySelector('.shift-start-m')?.value || ''}`;
    const end = `${row.querySelector('.shift-end-h')?.value || ''}:${row.querySelector('.shift-end-m')?.value || ''}`;
    if (/^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end)) hours.push({ start, end });
  });
  return hours;
}

function invalidShift(shifts) {
  return (shifts || []).find((shift) => shift.end <= shift.start) || null;
}

function markShiftRow(row) {
  if (!row) return;
  const start = `${row.querySelector('.shift-start-h')?.value || ''}:${row.querySelector('.shift-start-m')?.value || ''}`;
  const end = `${row.querySelector('.shift-end-h')?.value || ''}:${row.querySelector('.shift-end-m')?.value || ''}`;
  const bad = /^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end) && end <= start;
  row.classList.toggle('is-bad', bad);
  const note = row.querySelector('.shift-foul');
  if (note) note.hidden = !bad;
}

function closeShiftClocks(except) {
  document.querySelectorAll('.shift-clock-panel').forEach((panel) => {
    if (panel !== except) panel.hidden = true;
  });
}

document.addEventListener('click', (event) => {
  const tick = event.target.closest('.shift-tick');
  const opener = event.target.closest('.shift-clock-btn');
  if (!tick && !opener) {
    closeShiftClocks(null);
    return;
  }
  const clock = event.target.closest('.shift-clock');
  const row = clock && clock.closest('.shift-row');
  if (opener && clock) {
    const panel = clock.querySelector('.shift-clock-panel');
    const open = panel.hidden;
    closeShiftClocks(null);
    panel.hidden = !open;
    if (open) panel.querySelector('.is-on')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (!tick || !clock || !row) return;
  const hour = tick.getAttribute('data-h');
  const minute = tick.getAttribute('data-m');
  const kind = clock.getAttribute('data-kind');
  if (hour) clock.querySelector(`.shift-${kind}-h`).value = hour;
  if (minute) clock.querySelector(`.shift-${kind}-m`).value = minute;
  const h = clock.querySelector(`.shift-${kind}-h`).value;
  const m = clock.querySelector(`.shift-${kind}-m`).value;
  clock.querySelector('.shift-clock-btn').textContent = `${h}:${m}`;
  clock.querySelectorAll('.shift-tick').forEach((btn) => {
    const on = (hour && btn.getAttribute('data-h') === hour) || (minute && btn.getAttribute('data-m') === minute);
    if (btn.hasAttribute(hour ? 'data-h' : 'data-m')) btn.classList.toggle('is-on', on);
  });
  if (minute) clock.querySelector('.shift-clock-panel').hidden = true;
  markShiftRow(row);
});

function addShiftRow(listId) {
  const list = document.getElementById(listId);
  if (!list) return;
  list.insertAdjacentHTML('beforeend', shiftRowHtml('09:00', '17:00'));
  lucide.createIcons();
  syncSettingsSaveState();
}

const HOUR_DAY_ORDER = ['1', '2', '3', '4', '5', '6', '0'];
const HOUR_DAY_SHORT = { 0: 'Κυρ', 1: 'Δευ', 2: 'Τρί', 3: 'Τετ', 4: 'Πέμ', 5: 'Παρ', 6: 'Σάβ' };

function hourDayRank(day) {
  const index = HOUR_DAY_ORDER.indexOf(String(day));
  return index === -1 ? 9 : index;
}

function shiftSignature(shifts) {
  return JSON.stringify((shifts || []).map((shift) => ({
    start: String(shift.start || '').slice(0, 5),
    end: String(shift.end || '').slice(0, 5)
  })));
}

function shiftsForStoredDay(hours, day) {
  const fallback = [{ start: '09:00', end: '21:00' }];
  if (Array.isArray(hours)) return hours.length ? hours : fallback;
  if (!hours || typeof hours !== 'object') return fallback;
  const key = String(day);
  const direct = hours[key] || (hours.by_day && hours.by_day[key]);
  if (Array.isArray(direct) && direct.length) return direct;
  if (Array.isArray(hours.shared) && hours.shared.length) return hours.shared;
  return fallback;
}

function splitShopHours(workDays, hours) {
  const days = [...new Set((workDays || []).map((day) => String(Number(day))))].filter((day) => /^[0-6]$/.test(day));
  const fallback = [{ start: '09:00', end: '21:00' }];
  if (!hours || Array.isArray(hours)) {
    return {
      baseDays: days,
      baseShifts: hours && hours.length ? hours : fallback,
      exceptions: []
    };
  }
  if (!days.length) return { baseDays: [], baseShifts: fallback, exceptions: [] };
  const groups = [];
  days.forEach((day) => {
    const shifts = shiftsForStoredDay(hours, day);
    const key = shiftSignature(shifts);
    let group = groups.find((item) => item.key === key);
    if (!group) {
      group = { key, days: [], shifts };
      groups.push(group);
    }
    group.days.push(day);
  });
  groups.sort((a, b) => b.days.length - a.days.length
    || Math.min(...a.days.map(hourDayRank)) - Math.min(...b.days.map(hourDayRank)));
  const base = groups[0];
  return {
    baseDays: base ? base.days : [],
    baseShifts: base ? base.shifts : fallback,
    exceptions: groups.slice(1).map((group) => ({ days: group.days, shifts: group.shifts }))
  };
}

function onBaseDayChange(box) {
  if (box && box.checked) {
    document.querySelectorAll(`#hoursExceptions input[data-hour-day="${box.value}"]`).forEach((el) => {
      el.checked = false;
    });
  }
  syncNamedChecks('w_day', 'selectAllDays');
}

function onExceptionDayChange(box) {
  if (!box || !box.checked) return;
  const base = document.querySelector(`input[name="w_day"][value="${box.value}"]`);
  if (base) base.checked = false;
  document.querySelectorAll(`#hoursExceptions input[data-hour-day="${box.value}"]`).forEach((el) => {
    if (el !== box) el.checked = false;
  });
  syncNamedChecks('w_day', 'selectAllDays');
}

function addHoursException(days, shifts, silent) {
  const box = document.getElementById('hoursExceptions');
  if (!box) return;
  const picked = (days || []).map((day) => String(day));
  const seed = shifts && shifts.length ? shifts : collectShifts(document.getElementById('setShiftsList'));
  const id = `ex${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const dayHtml = HOUR_DAY_ORDER.map((day) => `
    <label><input type="checkbox" data-hour-day="${day}" value="${day}" ${picked.includes(day) ? 'checked' : ''} onchange="onExceptionDayChange(this)"> ${HOUR_DAY_SHORT[day]}</label>
  `).join('');
  const block = document.createElement('div');
  block.className = 'hours-exception';
  block.innerHTML = `
    <div class="hours-exception-head">
      <div class="day-hours-title">Εξαίρεση</div>
      <button type="button" class="btn btn-danger paused-lock" onclick="removeHoursException(this)" style="padding:0.35rem 0.6rem; font-size:0.75rem;">Αφαίρεση</button>
    </div>
    <label>Μέρες</label>
    <div class="checkbox-group">${dayHtml}</div>
    <label class="hours-exception-hours">Ωράριο</label>
    <div id="shifts-${id}" data-exception-shifts></div>
    <button type="button" class="btn paused-lock" onclick="addShiftRow('shifts-${id}')" style="background:#059669; margin-top: 0.4rem; font-size: 0.75rem;">+ Βάρδια</button>
  `;
  box.appendChild(block);
  fillShiftList(`shifts-${id}`, seed.length ? seed : [{ start: '09:00', end: '21:00' }]);
  picked.forEach((day) => {
    const base = document.querySelector(`input[name="w_day"][value="${day}"]`);
    if (base) base.checked = false;
  });
  syncNamedChecks('w_day', 'selectAllDays');
  lucide.createIcons();
  if (!silent) syncSettingsSaveState();
}

function removeHoursException(btn) {
  const block = btn && btn.closest('.hours-exception');
  if (!block) return;
  block.querySelectorAll('input[data-hour-day]:checked').forEach((el) => {
    const base = document.querySelector(`input[name="w_day"][value="${el.value}"]`);
    if (base) base.checked = true;
  });
  block.remove();
  syncNamedChecks('w_day', 'selectAllDays');
  syncSettingsSaveState();
}

function readHourExceptions() {
  return [...document.querySelectorAll('#hoursExceptions .hours-exception')].map((block) => ({
    days: [...block.querySelectorAll('input[data-hour-day]:checked')].map((el) => el.value),
    shifts: collectShifts(block.querySelector('[data-exception-shifts]'))
  }));
}

function addModalShift() {
  addShiftRow('setShiftsList');
}

function serviceRowHtml(name, duration, price) {
  return `
    <input class="field" type="text" value="${escapeHtml(name)}" placeholder="Όνομα" aria-label="Όνομα υπηρεσίας">
    <input class="field" type="number" value="${escapeHtml(duration)}" min="5" aria-label="Διάρκεια σε λεπτά">
    <input class="field" type="number" value="${escapeHtml(price)}" min="0" step="any" aria-label="Τιμή σε ευρώ">
    <button type="button" class="btn btn-danger paused-lock" onclick="this.parentElement.remove()" style="padding:0.5rem;" aria-label="Διαγραφή υπηρεσίας"><i data-lucide="trash-2" size="14"></i></button>
  `;
}

function addModalService() {
  const list = document.getElementById('setServicesList');
  const row = document.createElement('div');
  row.className = 'service-row';
  row.innerHTML = serviceRowHtml('', 60, '');
  list.appendChild(row);
  lucide.createIcons();
  syncSettingsSaveState();
}

const GROUP_WEEKDAY_LABELS = [
  { v: 1, t: 'Δε' }, { v: 2, t: 'Τρ' }, { v: 3, t: 'Τε' },
  { v: 4, t: 'Πε' }, { v: 5, t: 'Πα' }, { v: 6, t: 'Σα' }, { v: 0, t: 'Κυ' }
];

function groupsUnlockedOn() {
  const g = (currentTenantData && currentTenantData.groups) || {};
  if (g.unlocked) return true;
  const feats = (currentTenantData && currentTenantData.features) || {};
  return !!(feats.groups_unlocked || feats.groups_addon);
}

function weekdayFromIsoLocal(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function openGroupSessionCreateModal(slot) {
  if (denyIfPaused()) return;
  if (!groupsUnlockedOn()) {
    showToast('Το Groups δεν είναι ξεκλείδωτο ακόμα.', true);
    return;
  }
  const date = (slot && slot.date) || todayISO();
  const durationEl = document.getElementById('gNewDuration');
  if (durationEl) durationEl.innerHTML = durationOptionHtml(60);
  document.getElementById('gNewName').value = '';
  document.getElementById('gNewCapacity').value = '10';
  document.getElementById('gNewPrice').value = '';
  document.getElementById('gNewColor').value = '#e11d48';
  document.getElementById('gNewActive').checked = true;
  document.getElementById('gNewRepeat').value = 'once';
  document.getElementById('gNewDate').value = date;
  document.getElementById('gNewUntil').value = defaultGroupUntilIso();
  const hourEl = document.getElementById('gNewHour');
  const minEl = document.getElementById('gNewMinute');
  if (slot && slot.hasTime) {
    if (hourEl) hourEl.value = slot.hour;
    if (minEl) minEl.value = slot.minute;
  } else {
    if (hourEl) hourEl.value = '';
    if (minEl) minEl.value = '';
  }
  paintGroupSessionDayChips(weekdayFromIsoLocal(date));
  syncGroupSessionCreateUi();
  openModalReplacing('groupSessionModal', ['slotChoiceModal', 'actionModal', 'listModal']);
  renderGroupSessionTimePicker({ outside: !!(slot && slot.outside) });
  setTimeout(() => document.getElementById('gNewName')?.focus({ preventScroll: true }), 40);
}

function paintGroupSessionDayChips(preferredDay) {
  const list = document.getElementById('gNewDaysList');
  if (!list) return;
  const prefer = Number.isFinite(preferredDay) ? preferredDay : 1;
  list.innerHTML = GROUP_WEEKDAY_LABELS.map((d) => {
    const on = d.v === prefer;
    return `<label class="group-day-chip"><input type="checkbox" data-gnew-day="${d.v}" ${on ? 'checked' : ''}> ${d.t}</label>`;
  }).join('');
}

function syncGroupSessionCreateUi() {
  const repeat = document.getElementById('gNewRepeat')?.value === 'weekly' ? 'weekly' : 'once';
  const weekly = document.getElementById('gNewWeeklyDays');
  const untilWrap = document.getElementById('gNewUntilWrap');
  if (weekly) weekly.hidden = repeat !== 'weekly';
  if (untilWrap) untilWrap.hidden = repeat !== 'weekly';
  if (repeat === 'weekly') {
    const date = document.getElementById('gNewDate')?.value || '';
    const wd = weekdayFromIsoLocal(date);
    const list = document.getElementById('gNewDaysList');
    if (list && Number.isFinite(wd) && !list.querySelector('[data-gnew-day]:checked')) {
      const box = list.querySelector(`[data-gnew-day="${wd}"]`);
      if (box) box.checked = true;
    }
  }
}

function readGroupSessionCreateClass() {
  const name = (document.getElementById('gNewName')?.value || '').trim();
  if (!name) return { error: 'Γράψε όνομα για το group.' };
  const hour = document.getElementById('gNewHour')?.value || '';
  const minute = document.getElementById('gNewMinute')?.value || '';
  if (!hour || !minute) return { error: 'Διάλεξε ώρα έναρξης.' };
  const time = `${hour}:${minute}`;
  const date = document.getElementById('gNewDate')?.value || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Διάλεξε ημερομηνία.' };
  const repeat = document.getElementById('gNewRepeat')?.value === 'weekly' ? 'weekly' : 'once';
  const capacity = Math.min(200, Math.max(1, parseInt(document.getElementById('gNewCapacity')?.value, 10) || 10));
  const duration = Math.min(480, Math.max(15, parseInt(document.getElementById('gNewDuration')?.value, 10) || 60));
  const price = parseOptionalPrice(document.getElementById('gNewPrice')?.value);
  const item = {
    name,
    capacity,
    duration,
    color: document.getElementById('gNewColor')?.value || '#e11d48',
    active: !!(document.getElementById('gNewActive')?.checked),
    repeat,
    skip_dates: []
  };
  if (price != null) item.price = price;
  if (repeat === 'once') {
    item.once = { date, time };
    item.until = date;
    item.slots = [];
  } else {
    const days = [...document.querySelectorAll('#gNewDaysList [data-gnew-day]:checked')]
      .map((el) => Number(el.getAttribute('data-gnew-day')))
      .filter((n) => Number.isFinite(n));
    if (!days.length) return { error: 'Διάλεξε τουλάχιστον μία μέρα για την επανάληψη.' };
    item.slots = days.map((weekday) => ({ weekday, time }));
    item.until = document.getElementById('gNewUntil')?.value || defaultGroupUntilIso();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.until)) item.until = defaultGroupUntilIso();
  }
  return { item };
}

async function persistTenantGroups(groups) {
  if (!currentTenantData) throw new Error('Δεν φορτώθηκαν οι ρυθμίσεις.');
  const res = await adminFetch(`/api/${currentBusinessCode}/admin/update-groups`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groups })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Αποτυχία αποθήκευσης group.');
  }
  if (data.groups) {
    currentTenantData.groups = data.groups;
  } else {
    currentTenantData.groups = Object.assign({}, currentTenantData.groups || {}, groups, { unlocked: true });
  }
  return data;
}

async function handleGroupSessionCreate(e) {
  e.preventDefault();
  if (denyIfPaused()) return;
  if (!groupsUnlockedOn()) {
    showToast('Το Groups δεν είναι ξεκλείδωτο ακόμα.', true);
    return;
  }
  const built = readGroupSessionCreateClass();
  if (built.error) {
    showToast(built.error, true);
    return;
  }
  const prev = (currentTenantData && currentTenantData.groups) || {};
  const classes = Array.isArray(prev.classes) ? prev.classes.slice() : [];
  if (classes.length >= 24) {
    showToast('Μέχρι 24 group classes.', true);
    return;
  }
  classes.push(built.item);
  const groups = {
    enabled: true,
    max_select: Math.min(10, Math.max(1, parseInt(prev.max_select, 10) || 3)),
    horizon_days: Math.min(60, Math.max(1, parseInt(prev.horizon_days, 10) || 14)),
    classes
  };
  const btn = document.getElementById('gNewSaveBtn');
  if (btn) btn.disabled = true;
  try {
    await withLock(async () => {
      await persistTenantGroups(groups);
    });
    closeModal('groupSessionModal');
    closeModal('slotChoiceModal');
    showToast(prev.enabled ? 'Το group προστέθηκε στο ημερολόγιο.' : 'Το group προστέθηκε και ενεργοποιήθηκε στη φόρμα.');
    await loadDashboard(currentBusinessCode);
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function defaultGroupUntilIso() {
  const [y, m, d] = todayISO().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 56));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function addIsoDaysLocal(iso, n) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function paintGroupsExtendBanner(groups) {
  const banner = document.getElementById('groupsExtendBanner');
  if (!banner) return;
  const need = Array.isArray(groups && groups.need_extend) ? groups.need_extend : [];
  const classes = Array.isArray(groups && groups.classes) ? groups.classes : [];
  const today = todayISO();
  const limit = addIsoDaysLocal(today, 21);
  const falling = need.length
    ? need
    : classes.filter((c) => {
      if (!c || c.active === false || c.repeat === 'once') return false;
      const until = String(c.until || '').trim();
      return /^\d{4}-\d{2}-\d{2}$/.test(until) && until >= today && until <= limit;
    }).map((c) => ({ id: c.id, name: c.name, until: c.until }));
  if (!falling.length || !groupsUnlockedOn()) {
    banner.hidden = true;
    banner.innerHTML = '';
    return;
  }
  banner.hidden = false;
  banner.innerHTML = falling.map((row) => `
    <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center; margin:0.35rem 0;">
      <span><strong>${escapeHtml(row.name || 'Group')}</strong> λήγει ${escapeHtml(row.until || '')}</span>
      <button type="button" class="btn paused-lock" style="padding:0.3rem 0.55rem; font-size:0.78rem;" onclick="extendGroupUntil('${jsString(row.id)}', 28)">+4 εβδ.</button>
      <button type="button" class="btn paused-lock" style="padding:0.3rem 0.55rem; font-size:0.78rem;" onclick="extendGroupUntil('${jsString(row.id)}', 56)">+8 εβδ.</button>
      <button type="button" class="btn btn-danger paused-lock" style="padding:0.3rem 0.55rem; font-size:0.78rem;" onclick="stopGroupUntil('${jsString(row.id)}')">Σταμάτα</button>
    </div>`).join('');
}

function extendGroupUntil(classId, days) {
  const row = [...document.querySelectorAll('#setGroupsList .group-class-row')].find((el) =>
    (el.querySelector('[data-g-id]')?.value || '') === classId
  );
  if (!row) return;
  const untilEl = row.querySelector('[data-g-until]');
  if (!untilEl) return;
  const base = untilEl.value || todayISO();
  untilEl.value = addIsoDaysLocal(base, days);
  syncSettingsSaveState();
  showToast('Πάτα Αποθήκευση για να ισχύσει η παράταση.');
}

function stopGroupUntil(classId) {
  const row = [...document.querySelectorAll('#setGroupsList .group-class-row')].find((el) =>
    (el.querySelector('[data-g-id]')?.value || '') === classId
  );
  if (!row) return;
  const untilEl = row.querySelector('[data-g-until]');
  if (untilEl) untilEl.value = todayISO();
  const active = row.querySelector('[data-g-active]');
  if (active) active.checked = false;
  syncSettingsSaveState();
  showToast('Το group θα σταματήσει στο until· αποθήκευσε τις ρυθμίσεις.');
}

function fillGroupsSettings(groups) {
  const unlocked = groupsUnlockedOn();
  const lockedHint = document.getElementById('groupsLockedHint');
  const body = document.getElementById('groupsSettingsBody');
  if (lockedHint) {
    lockedHint.hidden = unlocked;
    lockedHint.textContent = unlocked
      ? ''
      : 'Το Groups ανοίγει με έξτρα πλάνο (+3€/μήνα). Προς το παρόν είναι κλειστό· μπορεί να το ξεκλειδώσει ο Super Admin για δοκιμή.';
  }
  if (body) {
    body.querySelectorAll('input, button, select').forEach((el) => {
      if (el.id === 'addGroupClassBtn' || el.closest('.group-class-row')) {
        el.disabled = !unlocked;
      }
    });
    const enable = document.getElementById('featGroupsEnabled');
    const maxSel = document.getElementById('groupsMaxSelect');
    const horizon = document.getElementById('groupsHorizonDays');
    if (enable) {
      enable.checked = !!(groups && groups.enabled);
      enable.disabled = !unlocked;
    }
    if (maxSel) {
      maxSel.value = String((groups && groups.max_select) || 3);
      maxSel.disabled = !unlocked;
    }
    if (horizon) {
      horizon.value = String((groups && groups.horizon_days) || 14);
      horizon.disabled = !unlocked;
    }
    const addBtn = document.getElementById('addGroupClassBtn');
    if (addBtn) addBtn.disabled = !unlocked;
  }
  const list = document.getElementById('setGroupsList');
  if (!list) return;
  list.innerHTML = '';
  const classes = Array.isArray(groups && groups.classes) ? groups.classes : [];
  if (!classes.length && unlocked) {
    // κενό — ο admin προσθέτει
  } else {
    classes.forEach((cls) => addGroupClassRow(cls));
  }
  syncGroupClassUi();
  paintGroupsExtendBanner(groups || {});
}

function groupClassRowHtml(cls) {
  const item = cls || {};
  const repeat = item.repeat === 'once' ? 'once' : 'weekly';
  const slots = Array.isArray(item.slots) ? item.slots : [];
  const slotMap = new Map(slots.map((s) => [Number(s.weekday), String(s.time || '').slice(0, 5)]));
  const days = GROUP_WEEKDAY_LABELS.map((d) => {
    const on = slotMap.has(d.v);
    const time = slotMap.get(d.v) || '10:00';
    return `<label class="group-day-chip"><input type="checkbox" data-g-day="${d.v}" ${on ? 'checked' : ''}> ${d.t}
      <input class="field" type="time" data-g-day-time="${d.v}" value="${escapeHtml(time)}" ${on ? '' : 'disabled'}></label>`;
  }).join('');
  const onceDate = item.once && item.once.date ? item.once.date : '';
  const onceTime = item.once && item.once.time ? String(item.once.time).slice(0, 5) : '10:00';
  const price = item.price == null || item.price === '' ? '' : String(item.price);
  const until = item.until || defaultGroupUntilIso();
  const skips = Array.isArray(item.skip_dates) ? item.skip_dates.join(', ') : '';
  return `
    <input type="hidden" data-g-id value="${escapeHtml(item.id || '')}">
    <input type="hidden" data-g-capacity-before value="${escapeHtml(String(item.capacity_before || ''))}">
    <input type="hidden" data-g-capacity-from value="${escapeHtml(item.capacity_effective_from || '')}">
    <div class="form-grid" style="grid-template-columns: 1.4fr 0.7fr 0.7fr 0.7fr auto; gap:0.45rem; align-items:end;">
      <div class="form-group" style="margin:0;"><label>Όνομα</label><input class="field" data-g-name type="text" value="${escapeHtml(item.name || '')}" maxlength="80"></div>
      <div class="form-group" style="margin:0;"><label>Χωρητ.</label><input class="field" data-g-capacity type="number" min="1" max="200" value="${escapeHtml(String(item.capacity || 10))}"></div>
      <div class="form-group" style="margin:0;"><label>Διάρκεια</label><input class="field" data-g-duration type="number" min="15" max="480" value="${escapeHtml(String(item.duration || 60))}"></div>
      <div class="form-group" style="margin:0;"><label>Τιμή</label><input class="field" data-g-price type="number" min="0" step="any" value="${escapeHtml(price)}"></div>
      <button type="button" class="btn btn-danger paused-lock" onclick="removeGroupClassRow(this)" style="padding:0.5rem;" aria-label="Διαγραφή"><i data-lucide="trash-2" size="14"></i></button>
    </div>
    <div class="form-grid" style="margin-top:0.45rem; grid-template-columns: auto 1fr auto; gap:0.45rem; align-items:center;">
      <label>Χρώμα <input type="color" data-g-color value="${escapeHtml(item.color || '#e11d48')}"></label>
      <label class="remember-me" style="margin:0;"><input type="checkbox" data-g-active ${item.active === false ? '' : 'checked'}> Ενεργό (ανενεργό = κρύβεται από φόρμα, πρόγραμμα μένει)</label>
    </div>
    <div class="form-grid" style="margin-top:0.45rem; grid-template-columns: 1fr 1.4fr; gap:0.45rem;">
      <div class="form-group" style="margin:0;"><label>Μέχρι (until)</label><input class="field" type="date" data-g-until value="${escapeHtml(until)}"></div>
      <div class="form-group" style="margin:0;"><label>Παράλειψη ημερών (YYYY-MM-DD, κόμμα)</label><input class="field" data-g-skips type="text" value="${escapeHtml(skips)}" placeholder="2026-12-25, 2027-01-01"></div>
    </div>
    <div class="form-group" style="margin-top:0.45rem;">
      <label>Επανάληψη</label>
      <select class="field" data-g-repeat onchange="syncGroupClassUi(this.closest('.group-class-row'))">
        <option value="weekly" ${repeat === 'weekly' ? 'selected' : ''}>Κάθε εβδομάδα</option>
        <option value="once" ${repeat === 'once' ? 'selected' : ''}>Μία φορά</option>
      </select>
    </div>
    <div class="group-weekly" data-g-weekly ${repeat === 'once' ? 'hidden' : ''}>
      <p class="settings-hint" style="margin:0.35rem 0;">Μέρες και ώρες</p>
      <div class="group-days">${days}</div>
    </div>
    <div class="group-once form-grid" data-g-once ${repeat === 'once' ? '' : 'hidden'} style="margin-top:0.35rem; grid-template-columns:1fr 1fr; gap:0.45rem;">
      <div class="form-group" style="margin:0;"><label>Ημερομηνία</label><input class="field" type="date" data-g-once-date value="${escapeHtml(onceDate)}"></div>
      <div class="form-group" style="margin:0;"><label>Ώρα</label><input class="field" type="time" data-g-once-time value="${escapeHtml(onceTime)}"></div>
    </div>
  `;
}

function removeGroupClassRow(btn) {
  const row = btn && btn.closest('.group-class-row');
  if (!row) return;
  const name = (row.querySelector('[data-g-name]')?.value || '').trim() || 'αυτό το group';
  if (!window.confirm(`Διαγραφή «${name}»; Αν υπάρχουν μελλοντικές θέσεις θα ακυρωθούν (με επιβεβαίωση στην αποθήκευση). Για απλό κλείσιμο φόρμας, απενεργοποίησε το «Ενεργό».`)) {
    return;
  }
  row.remove();
  syncSettingsSaveState();
}

function addGroupClassRow(cls) {
  if (!groupsUnlockedOn() && !cls) return;
  const list = document.getElementById('setGroupsList');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'group-class-row';
  row.innerHTML = groupClassRowHtml(cls || {
    name: '',
    capacity: 10,
    duration: 60,
    color: '#e11d48',
    active: true,
    repeat: 'weekly',
    until: defaultGroupUntilIso(),
    skip_dates: [],
    slots: [{ weekday: 1, time: '10:00' }]
  });
  list.appendChild(row);
  row.querySelectorAll('[data-g-day]').forEach((box) => {
    box.addEventListener('change', () => {
      const day = box.getAttribute('data-g-day');
      const time = row.querySelector(`[data-g-day-time="${day}"]`);
      if (time) time.disabled = !box.checked;
      syncSettingsSaveState();
    });
  });
  row.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', syncSettingsSaveState));
  lucide.createIcons();
  syncGroupClassUi(row);
  syncSettingsSaveState();
}

function syncGroupClassUi(scope) {
  const roots = scope ? [scope] : [...document.querySelectorAll('#setGroupsList .group-class-row')];
  roots.forEach((row) => {
    const repeat = row.querySelector('[data-g-repeat]')?.value || 'weekly';
    const weekly = row.querySelector('[data-g-weekly]');
    const once = row.querySelector('[data-g-once]');
    if (weekly) weekly.hidden = repeat !== 'weekly';
    if (once) once.hidden = repeat !== 'once';
  });
}

function readGroupsSettings(confirmFlags) {
  const unlocked = groupsUnlockedOn();
  const classes = [];
  document.querySelectorAll('#setGroupsList .group-class-row').forEach((row) => {
    const name = (row.querySelector('[data-g-name]')?.value || '').trim();
    if (!name) return;
    const repeat = row.querySelector('[data-g-repeat]')?.value === 'once' ? 'once' : 'weekly';
    const skipsRaw = (row.querySelector('[data-g-skips]')?.value || '');
    const skip_dates = skipsRaw.split(/[,;\s]+/).map((s) => s.trim()).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
    const item = {
      id: (row.querySelector('[data-g-id]')?.value || '').trim(),
      name,
      capacity: parseInt(row.querySelector('[data-g-capacity]')?.value, 10) || 10,
      duration: parseInt(row.querySelector('[data-g-duration]')?.value, 10) || 60,
      color: row.querySelector('[data-g-color]')?.value || '#e11d48',
      active: !!(row.querySelector('[data-g-active]')?.checked),
      repeat,
      until: row.querySelector('[data-g-until]')?.value || defaultGroupUntilIso(),
      skip_dates,
      price: parseOptionalPrice(row.querySelector('[data-g-price]')?.value)
    };
    const capFrom = (row.querySelector('[data-g-capacity-from]')?.value || '').trim();
    const capBefore = parseInt(row.querySelector('[data-g-capacity-before]')?.value, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(capFrom)) {
      item.capacity_effective_from = capFrom;
      if (Number.isFinite(capBefore) && capBefore >= 1) item.capacity_before = capBefore;
    }
    if (repeat === 'once') {
      item.once = {
        date: row.querySelector('[data-g-once-date]')?.value || '',
        time: row.querySelector('[data-g-once-time]')?.value || ''
      };
      item.slots = [];
    } else {
      item.slots = [];
      row.querySelectorAll('[data-g-day]:checked').forEach((box) => {
        const day = Number(box.getAttribute('data-g-day'));
        const time = row.querySelector(`[data-g-day-time="${day}"]`)?.value || '';
        if (Number.isFinite(day) && time) item.slots.push({ weekday: day, time });
      });
    }
    classes.push(item);
  });
  const out = {
    enabled: unlocked && !!(document.getElementById('featGroupsEnabled')?.checked),
    max_select: Math.min(10, Math.max(1, parseInt(document.getElementById('groupsMaxSelect')?.value, 10) || 3)),
    horizon_days: Math.min(60, Math.max(1, parseInt(document.getElementById('groupsHorizonDays')?.value, 10) || 14)),
    classes: unlocked ? classes : []
  };
  if (confirmFlags && typeof confirmFlags === 'object') out.confirm = confirmFlags;
  return out;
}

function buildGroupsConfirmFlags() {
  const prev = ((currentTenantData && currentTenantData.groups) || {}).classes || [];
  const prevById = new Map(prev.map((c) => [c.id, c]));
  const next = readGroupsSettings().classes || [];
  const nextIds = new Set(next.map((c) => c.id).filter(Boolean));
  const confirm = {
    delete_class_ids: [],
    schedule_move: false,
    skip_dates: false,
    capacity_from: ''
  };
  for (const old of prev) {
    if (old && old.id && !nextIds.has(old.id)) {
      if (!window.confirm(`Διαγραφή group «${old.name}»; Μελλοντικές θέσεις θα ακυρωθούν και θα ενημερωθούν οι πελάτες.`)) {
        return null;
      }
      confirm.delete_class_ids.push(old.id);
    }
  }
  let scheduleAsk = false;
  let skipAsk = false;
  let capacityAsk = null;
  for (const cls of next) {
    const old = cls.id ? prevById.get(cls.id) : null;
    if (!old) continue;
    const oldSlots = JSON.stringify(old.slots || []) + JSON.stringify(old.once || {}) + String(old.duration || '');
    const newSlots = JSON.stringify(cls.slots || []) + JSON.stringify(cls.once || {}) + String(cls.duration || '');
    if (oldSlots !== newSlots) scheduleAsk = true;
    const oldSkips = new Set(old.skip_dates || []);
    if ((cls.skip_dates || []).some((d) => !oldSkips.has(d))) skipAsk = true;
    if ((cls.capacity || 0) > (old.capacity || 0)) capacityAsk = cls;
  }
  if (scheduleAsk) {
    if (!window.confirm('Άλλαξε το πρόγραμμα group. Οι μελλοντικές θέσεις θα μετακινηθούν (ή θα ακυρωθούν αν βγει μέρα). Συνέχεια;')) {
      return null;
    }
    confirm.schedule_move = true;
  }
  if (skipAsk) {
    if (!window.confirm('Προστέθηκαν ημέρες παράλειψης. Θέσεις σε αυτές τις μέρες θα ακυρωθούν. Συνέχεια;')) {
      return null;
    }
    confirm.skip_dates = true;
  }
  if (capacityAsk) {
    if (!window.confirm(
      `Αύξηση χωρητικότητας στο «${capacityAsk.name}». Θα ισχύσει από σήμερα· οι παλιές εμφανίσεις κρατούν την παλιά χωρητικότητα. Συνέχεια;`
    )) {
      return null;
    }
    confirm.capacity_from = window.confirm('Να εφαρμοστεί σε όλες τις εμφανίσεις (και παρελθόν/ήδη ανοιχτές); Άκυρο = μόνο από σήμερα.')
      ? 'all'
      : 'today';
  }
  return confirm;
}

async function saveSettings(e) {
  e.preventDefault();
  if (denyIfPaused()) return;
  if (settingsFormState() === settingsSnapshot) return;
  await withLock(async () => {
  const name = document.getElementById('setName').value.trim();
  const email = document.getElementById('setEmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast('Το email της επιχείρησης είναι υποχρεωτικό. Εκεί στέλνεται ο νέος κωδικός.', true);
    document.getElementById('setEmail').focus();
    return;
  }
  const phone = document.getElementById('setPhone').value.trim();
  const address = document.getElementById('setAddress').value.trim();
  syncLogoLinkField();
  const logo_url = document.getElementById('setLogo').value.trim();
  if (logo_url && !/^https?:\/\/\S+$/i.test(logo_url)) {
    showToast('Το λογότυπο θέλει σύνδεσμο https που δείχνει στην εικόνα.', true);
    const link = document.getElementById('setLogoLink');
    if (link) {
      link.hidden = false;
      link.focus();
    }
    return;
  }
  const brand_color = document.getElementById('setColor').value;
  const client_theme = (document.querySelector('input[name="clientTheme"]:checked') || {}).value || (currentTenantData && currentTenantData.client_theme) || 'light';
  const theme_colors = {};
  document.querySelectorAll('#setThemeCustom [data-tone]').forEach((input) => {
    if (/^#[0-9a-fA-F]{6}$/.test(input.value)) theme_colors[input.dataset.tone] = input.value;
  });
  const booking_subtitle = document.getElementById('setBookingSubtitle').value.trim();
  const welcome_text = document.getElementById('setWelcomeText').value.trim();
  const success_message = document.getElementById('setSuccessMessage').value.trim();
  const buffer_minutes = parseInt(document.getElementById('setBuffer').value) || 0;
  const overlapOn = document.getElementById('setOverlapOn')?.checked;
  let overlap_minutes = 0;
  if (overlapOn) {
    const picked = parseInt(document.getElementById('setOverlap')?.value, 10);
    overlap_minutes = Number.isFinite(picked) && picked > 0 ? Math.min(180, picked) : 30;
  }
  const telegram_chat_id = document.getElementById('setTelegramChatId').value.trim();
  const extras = [];
  for (let i = 1; i <= 3; i++) {
    const row = document.getElementById('extraFieldRow' + i);
    const box = document.getElementById('formFieldExtra' + i);
    const input = document.getElementById('formFieldExtraLabel' + i);
    if (!row || row.hidden || !box || !box.checked) continue;
    const label = (input.value || '').trim();
    if (!label) {
      showToast('Γράψε τίτλο για το επιπλέον πεδίο.', true);
      showSettingsPanel('form');
      input.hidden = false;
      input.focus();
      return;
    }
    extras.push(label);
  }
  const form_fields = {
    phone: document.getElementById('formFieldPhone').checked,
    email: document.getElementById('formFieldEmail').checked,
    instagram: extras.length > 0,
    notes: document.getElementById('formFieldNotes').checked,
    extra_label: extras[0] || '',
    extras
  };
  if (!form_fields.phone && !form_fields.email) {
    showToast('Πρέπει να μείνει τηλέφωνο ή email στη φόρμα.', true);
    return;
  }

  let work_days = [];
  const baseDays = [...document.querySelectorAll('input[name="w_day"]:checked')].map((cb) => cb.value);
  const exceptions = readHourExceptions();
  const seen = new Set();
  baseDays.forEach((day) => seen.add(day));
  for (const exception of exceptions) {
    if (!exception.days.length) {
      showToast('Κάθε εξαίρεση θέλει τουλάχιστον μία μέρα, ή αφαίρεσέ την.', true);
      return;
    }
    for (const day of exception.days) {
      if (seen.has(day)) {
        showToast('Μια μέρα μπορεί να ανήκει μόνο σε έναν κανόνα.', true);
        return;
      }
      seen.add(day);
    }
  }
  if (!seen.size) {
    showToast('Διάλεξε τουλάχιστον μία ανοιχτή μέρα.', true);
    return;
  }
  work_days = HOUR_DAY_ORDER.filter((day) => seen.has(day)).map((day) => parseInt(day, 10));

  const baseShifts = collectShifts(document.getElementById('setShiftsList'));
  const usedBase = baseShifts.length ? baseShifts : [{ start: '09:00', end: '21:00' }];
  let working_hours;
  if (!exceptions.length) {
    working_hours = usedBase;
  } else {
    working_hours = {};
    baseDays.forEach((day) => {
      working_hours[day] = usedBase.map((shift) => ({ start: shift.start, end: shift.end }));
    });
    exceptions.forEach((exception) => {
      const shifts = exception.shifts.length ? exception.shifts : [{ start: '09:00', end: '21:00' }];
      exception.days.forEach((day) => {
        working_hours[day] = shifts.map((shift) => ({ start: shift.start, end: shift.end }));
      });
    });
  }

  const allShifts = Array.isArray(working_hours) ? working_hours : Object.values(working_hours).flat();
  const badShift = invalidShift(allShifts);
  if (badShift) {
    showToast(`Η βάρδια ${badShift.start}–${badShift.end} τελειώνει πριν ξεκινήσει.`, true);
    return;
  }

  let services = [];
  document.querySelectorAll('#setServicesList .service-row').forEach(row => {
    const inputs = row.querySelectorAll('input');
    if (inputs[0].value) {
      const service = {
        name: inputs[0].value,
        duration: parseInt(inputs[1].value, 10) || 60,
        price: parseOptionalPrice(inputs[2].value)
      };
      services.push(service);
    }
  });

  try {
    const res = await adminFetch(`/api/${currentBusinessCode}/admin/update-settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name, email, phone, address, logo_url, brand_color,
        logo_bg: document.getElementById('setLogoBgOn')?.checked ? (document.getElementById('setLogoBg')?.value || '') : '',
        client_theme, theme_colors, booking_subtitle, welcome_text, success_message,
        work_days, working_hours, services,
        buffer_minutes, overlap_minutes, telegram_chat_id, form_fields,
        email_notify: document.getElementById('setEmailNotify').checked,
        email_notify_customer: document.getElementById('setEmailNotifyCustomer') ? document.getElementById('setEmailNotifyCustomer').checked : true,
        email_remind_3d: document.getElementById('setEmailRemind3d') ? document.getElementById('setEmailRemind3d').checked : true,
        email_remind_1h: document.getElementById('setEmailRemind1h') ? document.getElementById('setEmailRemind1h').checked : true,
        client_hold_enabled: document.getElementById('setClientHold') ? document.getElementById('setClientHold').checked : false,
        pay_online_enabled: document.getElementById('setPayOnline') ? document.getElementById('setPayOnline').checked : true,
        pay_shop_enabled: document.getElementById('setPayShop') ? document.getElementById('setPayShop').checked : true,
        deposit_mode: document.getElementById('depositModeFixed')?.checked ? 'fixed' : 'percent',
        deposit_percent: document.getElementById('setDepositPercent') ? Number(document.getElementById('setDepositPercent').value) : 50,
        deposit_fixed_euros: document.getElementById('setDepositFixed') ? Number(document.getElementById('setDepositFixed').value) : 1,
        cancel_hours: document.getElementById('setCancelHours') ? Number(document.getElementById('setCancelHours').value) : 24,
        hold_days_before: document.getElementById('setHoldDays') ? Number(document.getElementById('setHoldDays').value) : 2,
        intake_mode: document.getElementById('intakeModeRequest')?.checked ? 'request' : 'slots',
        waitlist_enabled: !!(currentTenantData && currentTenantData.waitlist_enabled),
        daily_cap: (() => {
          const raw = parseInt(document.getElementById('setDailyCap')?.value, 10);
          if (!Number.isFinite(raw) || raw < 0) return 0;
          return Math.min(20, Math.floor(raw));
        })(),
        features: {
          bucket: document.getElementById('featBucket') ? document.getElementById('featBucket').checked : true,
          waitlist: document.getElementById('featWaitlist') ? document.getElementById('featWaitlist').checked : true,
          instagram: document.getElementById('featInstagram') ? document.getElementById('featInstagram').checked : true,
          feedback: document.getElementById('featFeedback') ? document.getElementById('featFeedback').checked : true,
          feedback_thanks: document.getElementById('featFeedbackThanks') ? document.getElementById('featFeedbackThanks').checked : true,
          push: document.getElementById('pushShopEnabled') ? document.getElementById('pushShopEnabled').checked : true,
          push_actions: document.getElementById('pushActionsEnabled') ? document.getElementById('pushActionsEnabled').checked : true
        },
        feedback_ask_text: (() => {
          const raw = document.getElementById('setFeedbackAskText')?.value.trim() || '';
          return raw === DEFAULT_FEEDBACK_ASK_TEXT.trim() ? '' : raw;
        })(),
        feedback_thanks_text: (() => {
          const raw = document.getElementById('setFeedbackThanksText')?.value.trim() || '';
          return raw === DEFAULT_FEEDBACK_THANKS_TEXT.trim() ? '' : raw;
        })(),
        groups: (() => {
          const confirmFlags = buildGroupsConfirmFlags();
          if (confirmFlags === null) throw new Error('Ακύρωση αποθήκευσης Groups.');
          return readGroupsSettings(confirmFlags);
        })()
      })
    });

    const data = await res.json();
    if (!res.ok) {
      if (data && data.needs_confirm) {
        throw new Error(data.message || data.error || 'Χρειάζεται επιβεβαίωση για αλλαγές Groups.');
      }
      throw new Error(data.error || 'Σφάλμα αποθήκευσης ρυθμίσεων');
    }

    showToast('Οι ρυθμίσεις ενημερώθηκαν με επιτυχία!');
    closeModal('settingsModal');
    loadDashboard(currentBusinessCode);
  } catch (err) {
    if (err.message !== 'Unauthorized') showToast(err.message, true);
  }
  });
}

// [SECTION: JS-BULK]
function syncBulkBar() {
  const checks = [...document.querySelectorAll('#aptList .bulk-check')];
  const ids = checks.filter((el) => el.checked).map((el) => el.getAttribute('data-id'));
  const bar = document.getElementById('bulkBar');
  if (!bar) return;
  bar.style.display = checks.length ? 'flex' : 'none';
  const allBox = document.getElementById('selectAllApts');
  if (allBox) {
    allBox.checked = checks.length > 0 && ids.length === checks.length;
    allBox.indeterminate = ids.length > 0 && ids.length < checks.length;
  }
  document.getElementById('bulkCount').textContent = `${ids.length} επιλεγμένα`;
  renderBulkActions(ids);
}

function toggleSelectAllApts(checked) {
  document.querySelectorAll('#aptList .bulk-check').forEach((el) => { el.checked = checked; });
  syncBulkBar();
}

function selectedAppointments(ids) {
  const wanted = new Set(ids || selectedBulkIds());
  return allAppointments.filter((item) => wanted.has(item.id));
}

function canDeleteAppointment(item) {
  if (!item) return false;
  if (isUnscheduled(item)) return true;
  if (item.status === 'BLOCKED') return true;
  if (item.status === 'REMINDER') return true;
  if (item.status === 'REJECTED' || item.status === 'CANCELLED') return true;
  return isPastAppointment(item);
}

function renderBulkActions(ids) {
  const wrap = document.getElementById('bulkActions');
  if (!wrap) return;
  const selected = selectedAppointments(ids);
  if (!selected.length) {
    wrap.innerHTML = '';
    return;
  }
  const pending = selected.filter((item) => item.status === 'PENDING' || item.status === 'WAITLIST');
  const rejectable = pending.filter((item) => !isPastAppointment(item));
  const cancellable = selected.filter((item) => item.status === 'BOOKED' || item.status === 'CONFIRMED');
  const removable = selected.filter((item) => canDeleteAppointment(item));
  const buttons = [];
  if (currentListKind === 'pending' || currentListKind === 'all') {
    if (rejectable.length) buttons.push(`<button type="button" class="btn btn-danger paused-lock" onclick="bulkSetStatus('REJECTED')">Απόρριψη (${rejectable.length})</button>`);
    if (pending.length) buttons.push(`<button type="button" class="btn paused-lock" onclick="bulkSetStatus('BOOKED')">Έγκριση (${pending.length})</button>`);
  }
  if ((currentListKind === 'booked' || currentListKind === 'all' || currentListKind === 'history') && cancellable.length) {
    buttons.push(`<button type="button" class="btn btn-warning paused-lock" onclick="bulkCancelSelected()">Ακύρωση (${cancellable.length})</button>`);
  }
  if ((currentListKind === 'history' || currentListKind === 'all' || currentListKind === 'unscheduled') && removable.length) {
    buttons.push(`<button type="button" class="btn btn-danger paused-lock" onclick="bulkDeleteSelected()">Διαγραφή (${removable.length})</button>`);
  }
  wrap.innerHTML = buttons.join('');
  applyPausedUi();
}

function selectedBulkIds() {
  return [...document.querySelectorAll('.bulk-check:checked')].map((el) => el.getAttribute('data-id'));
}

async function bulkCancelSelected() {
  const ids = selectedBulkIds();
  if (!ids.length) return;
  const pastCount = selectedAppointments(ids).filter((item) => (item.status === 'BOOKED' || item.status === 'CONFIRMED') && isPastAppointment(item)).length;
  const pastNote = pastCount ? ' Τα περασμένα ακυρώνονται χωρίς χρέωση.' : '';
  if (!confirm(`Ακύρωση ${ids.length} εγκεκριμένων ραντεβού;${pastNote}`)) return;
  await withLock(async () => {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/bulk-cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, reason: (document.getElementById('actReason') && document.getElementById('actReason').value) || '' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Σφάλμα μαζικής ακύρωσης');
      showToast(`Ακυρώθηκαν ${data.cancelled || 0} ραντεβού.`);
      fetchAppointments();
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message, true);
    }
  });
}

async function bulkSetStatus(status) {
  const pending = selectedAppointments().filter((item) => item.status === 'PENDING' || item.status === 'WAITLIST');
  const selected = status === 'REJECTED' ? pending.filter((item) => !isPastAppointment(item)) : pending;
  if (!selected.length) {
    if (status === 'REJECTED' && pending.length) showToast('Τα παρελθόντα δεν απορρίπτονται.', true);
    return;
  }
  const label = status === 'BOOKED' ? 'Έγκριση' : 'Απόρριψη';
  const leftOut = status === 'REJECTED' ? pending.length - selected.length : 0;
  const note = leftOut ? ' Τα παρελθόντα μένουν ως έχουν.' : '';
  if (!confirm(`${label} ${selected.length} εκκρεμών;${note}`)) return;
  await withLock(async () => {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/bulk-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selected.map((item) => item.id), status })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Σφάλμα μαζικής ενημέρωσης');
      const skipped = data.skipped ? ` (${data.skipped} δεν άλλαξαν)` : '';
      showToast(`${label}: ${data.updated || 0}${skipped}.`);
      fetchAppointments();
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message, true);
    }
  });
}

async function bulkDeleteSelected() {
  const selected = selectedAppointments().filter((item) => canDeleteAppointment(item));
  if (!selected.length) return;
  if (!confirm(`Διαγραφή ${selected.length} ακυρωμένων ή απορριφθέντων;`)) return;
  await withLock(async () => {
    try {
      const res = await adminFetch(`/api/${currentBusinessCode}/admin/bulk-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selected.map((item) => item.id) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Σφάλμα διαγραφής');
      lastUndo = { type: 'bulk-delete', snapshots: selected };
      showToast(`Διαγράφηκαν ${data.deleted || 0} ραντεβού.`, false, true);
      fetchAppointments();
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message, true);
    }
  });
}

// [SECTION: JS-CLIENT] — κλικ στο όνομα ανοίγει ιστορικό επισκέψεων
function clientMatches(item, phone, name) {
  const p = String(phone || '').replace(/\D/g, '');
  if (p && String(item.customer_phone || '').replace(/\D/g, '') === p) return true;
  return foldSearch(item.customer_name) === foldSearch(name);
}

function openClientDrawer(phone, name, email) {
  const mail = String(email || '').trim().toLowerCase();
  const contact = (mail && mail.includes('@'))
    ? (shopCustomers.find((row) => String(row.email || '').trim().toLowerCase() === mail
      || row.contact_key === `e:${mail}`) || null)
    : (findContactForAppointment({ customer_phone: phone, customer_email: '' }) || null);
  const visits = contact
    ? contactAppointments(contact)
    : allAppointments.filter((item) => item.status !== 'BLOCKED' && item.status !== 'REMINDER' && clientMatches(item, phone, name))
      .sort((a, b) => `${b.date || ''}T${b.start_time || ''}`.localeCompare(`${a.date || ''}T${a.start_time || ''}`));
  const displayPhone = String((contact && contact.phone) || phone || '').trim();
  const displayAlt = String((contact && contact.phone_alt) || '').trim();
  const phoneLine = [displayPhone, displayAlt].filter(Boolean).join(' · ') || '—';
  const notes = visits.map((item) => appointmentOwnNotes(item)).filter(Boolean);
  document.getElementById('clientDrawerTitle').textContent = (contact && contact.name) || name || 'Πελάτης';
  document.getElementById('clientDrawerBody').innerHTML = `
    <p>${escapeHtml(contactVisitSummary(visits))}</p>
    <p><strong>Τηλέφωνο:</strong> ${escapeHtml(phoneLine)}</p>
    <div class="customer-list" style="margin-top:0.85rem;">${visitRowsHtml(visits)}</div>
    <h4 style="margin:1rem 0 0.4rem;">Σημειώσεις</h4>
    ${notes.length ? notes.slice(0, 8).map((n) => `<p style="color:var(--text-muted); font-size:0.85rem;">${escapeHtml(n)}</p>`).join('') : '<p style="color:var(--text-muted);">Δεν υπάρχουν σημειώσεις.</p>'}
  `;
  document.getElementById('clientDrawerBody').querySelectorAll('[data-visit-id]').forEach((row) => {
    row.addEventListener('click', () => {
      const found = allAppointments.find((item) => item.id === row.getAttribute('data-visit-id'));
      if (found) openAppointmentDetails(found);
    });
  });
  document.getElementById('clientDrawer').classList.add('open');
  pushOverlay('drawer', 'clientDrawer');
}

function closeClientDrawer() {
  closeOverlay('drawer', 'clientDrawer');
}

let newNoticeTimer;
function showNewNotice() {
  const el = document.getElementById('newToast');
  if (!el) return;
  const many = freshOpenIds.length > 1;
  el.textContent = many ? `${freshOpenIds.length} νέα αιτήματα` : 'Νέο αίτημα';
  el.style.position = '';
  el.style.right = '';
  el.style.left = '';
  el.style.bottom = '';
  el.style.zIndex = '';
  el.classList.toggle('is-raised', !!document.getElementById('toast')?.classList.contains('show'));
  el.hidden = false;
  clearTimeout(newNoticeTimer);
  newNoticeTimer = setTimeout(() => { el.hidden = true; }, 8000);
}

function syncFreshMark() {
  const pill = document.getElementById('pendingNew');
  const on = freshOpenIds.length > 0;
  if (pill) {
    pill.hidden = !on;
    pill.textContent = freshOpenIds.length > 1 ? `${freshOpenIds.length} νέα` : 'Νέο';
    pill.classList.toggle('is-live', on);
    const card = pill.closest('.stat-card');
    if (card) card.classList.toggle('has-fresh', on);
  }
}

function clearFreshRequests() {
  freshOpenIds = [];
  syncFreshMark();
  const el = document.getElementById('newToast');
  if (el) el.hidden = true;
  clearTimeout(newNoticeTimer);
}

function syncFreshToastVisibility() {
  const el = document.getElementById('newToast');
  if (!el) return;
  if (!freshOpenIds.length) {
    el.hidden = true;
    clearTimeout(newNoticeTimer);
    return;
  }
  if (!el.hidden) showNewNotice();
}

function acknowledgeFreshFromNav(nav) {
  if (!nav) return;
  if (nav.t === 'feedback') {
    clearFreshFeedback();
    return;
  }
  if (nav.t === 'list' && (nav.list === 'pending' || nav.list === 'all')) {
    clearFreshRequests();
    return;
  }
  if (nav.t !== 'apt' || !nav.id) return;
  suppressFreshIds.add(nav.id);
  freshOpenIds = freshOpenIds.filter((id) => id !== nav.id);
  syncFreshMark();
  syncFreshToastVisibility();
}

function noteOpenRequests() {
  dashNotedFresh = false;
  const ids = (allAppointments || [])
    .filter((item) => !isUnscheduled(item) && (item.status === 'PENDING' || item.status === 'WAITLIST'))
    .map((item) => item.id);
  if (knownOpenIds) {
    const arrived = ids.filter((id) => !knownOpenIds.has(id));
    freshOpenIds = freshOpenIds.filter((id) => ids.includes(id) && !suppressFreshIds.has(id));
    let noted = 0;
    arrived.forEach((id) => {
      if (suppressFreshIds.has(id)) {
        suppressFreshIds.delete(id);
        return;
      }
      // Ήδη στην κάρτα από πάτημα ειδοποίησης — όχι πορτοκαλί toast από κάτω.
      if (selectedEventId === id && document.getElementById('actionModal')?.style.display === 'flex') {
        return;
      }
      if (!freshOpenIds.includes(id)) freshOpenIds.push(id);
      noted += 1;
    });
    if (noted) {
      dashNotedFresh = true;
      showNewNotice();
    } else {
      syncFreshToastVisibility();
    }
  }
  knownOpenIds = new Set(ids);
  syncFreshMark();
}

function openPendingCard(event) {
  const onPill = event && event.target && event.target.closest && event.target.closest('#pendingNew');
  if (onPill && freshOpenIds.length) {
    openFreshRequests();
    return;
  }
  openAppointmentList('pending');
}

function openFreshRequests() {
  const ids = freshOpenIds.slice();
  clearFreshRequests();
  if (ids.length === 1) {
    const item = allAppointments.find((row) => row.id === ids[0]);
    if (item) {
      openAppointmentDetails(item);
      return;
    }
  }
  openAppointmentList('pending');
}

function navFromParts(parts) {
  const kind = parts[0];
  if (kind === 'day') return { t: 'day' };
  if (kind === 'list' && LIST_KINDS.includes(parts[1])) return { t: 'list', list: parts[1] };
  if (kind === 'pay') return { t: 'pay' };
  if (kind === 'feedback') return { t: 'feedback' };
  if (kind === 'questions') {
    const id = /^q_[0-9]+$/.test(parts[1] || '') ? parts[1] : '';
    return { t: 'questions', id };
  }
  if (kind === 'apt' && /^apt_[A-Za-z0-9]+$/.test(parts[1] || '')) {
    const list = LIST_KINDS.includes(parts[2]) ? parts[2] : 'pending';
    return { t: 'apt', id: parts[1], list };
  }
  return null;
}

function navFromOpen(open) {
  if (!open || typeof open !== 'object') return null;
  return navFromParts([open.t, open.id || open.list, open.list]);
}

function navFromHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw.startsWith('qb=')) return null;
  try {
    return navFromParts(decodeURIComponent(raw.slice(3)).split(':'));
  } catch (err) {
    return null;
  }
}

async function applyPendingNav() {
  if (!pendingNav || !currentBusinessCode || !appointmentsLoaded) return;
  const nav = pendingNav;
  pendingNav = null;
  acknowledgeFreshFromNav(nav);
  if (String(location.hash || '').startsWith('#qb=')) {
    history.replaceState({}, '', `${location.pathname}${location.search}`);
  }
  if (nav.t === 'pay') {
    openPaymentsModal();
    return;
  }
  if (nav.t === 'feedback') {
    openFeedback();
    return;
  }
  if (nav.t === 'questions') {
    openQuestionsModal(nav.id);
    return;
  }
  if (nav.t === 'list') {
    openAppointmentList(nav.list);
    return;
  }
  if (nav.t === 'day') {
    openDayBrief(true);
    return;
  }
  let item = allAppointments.find((row) => row.id === nav.id);
  if (!item) {
    await fetchAppointments();
    item = allAppointments.find((row) => row.id === nav.id);
  }
  if (item) openAppointmentDetails(item);
  else openAppointmentList(nav.list || 'pending');
}

// [SECTION: JS-TOAST] — αναίρεση επαναφέρει previous_status
function hideToast() {
  const toast = document.getElementById('toast');
  const undoBtn = document.getElementById('toastUndo');
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  if (!toast) return;
  toast.style.display = 'none';
  toast.classList.remove('show');
  toast.style.transition = 'none';
  toast.style.transform = 'none';
  toast.style.opacity = '1';
  if (undoBtn) undoBtn.style.display = 'none';
}

function bindToastSwipe() {
  const toast = document.getElementById('toast');
  if (!toast || toast.dataset.swipeBound) return;
  toast.dataset.swipeBound = '1';
  let drag = null;
  const point = (touch) => ({ x: touch.clientX, y: touch.clientY });
  toast.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    drag = { ...point(event.touches[0]), dx: 0, dy: 0, swiping: false };
    toast.style.transition = 'none';
  }, { passive: true });
  toast.addEventListener('touchmove', (event) => {
    if (!drag || event.touches.length !== 1) return;
    const next = point(event.touches[0]);
    drag.dx = next.x - drag.x;
    drag.dy = next.y - drag.y;
    if (!drag.swiping) {
      if (Math.abs(drag.dx) < 8 && Math.abs(drag.dy) < 8) return;
      if (drag.dy < 0 && Math.abs(drag.dy) > Math.abs(drag.dx)) return;
      drag.swiping = true;
    }
    if (event.cancelable) event.preventDefault();
    const travel = Math.max(Math.abs(drag.dx), Math.max(0, drag.dy));
    toast.style.transform = `translate(${drag.dx}px, ${Math.max(0, drag.dy)}px)`;
    toast.style.opacity = String(Math.max(0.3, 1 - travel / 180));
  }, { passive: false });
  const finish = () => {
    if (!drag) return;
    const { dx, dy, swiping } = drag;
    drag = null;
    const away = swiping && (Math.abs(dx) > 72 || dy > 56);
    if (swiping) {
      toastBlockClick = true;
      setTimeout(() => { toastBlockClick = false; }, 400);
    }
    if (!away) {
      toast.style.transition = 'transform 0.16s ease, opacity 0.16s ease';
      toast.style.transform = 'none';
      toast.style.opacity = '1';
      return;
    }
    toastBlockClick = true;
    setTimeout(() => { toastBlockClick = false; }, 400);
    const offX = Math.abs(dx) >= dy ? Math.sign(dx || 1) * window.innerWidth : 0;
    const offY = dy > Math.abs(dx) ? 180 : 0;
    toast.style.transition = 'transform 0.18s ease, opacity 0.18s ease';
    toast.style.transform = `translate(${offX}px, ${offY}px)`;
    toast.style.opacity = '0';
    clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(hideToast, 180);
  };
  toast.addEventListener('touchend', finish);
  toast.addEventListener('touchcancel', () => {
    drag = null;
    toast.style.transition = 'transform 0.16s ease, opacity 0.16s ease';
    toast.style.transform = 'none';
    toast.style.opacity = '1';
  });
}

function showDayCapWarning(warning) {
  if (!warning) return;
  showToast(`⚠ ${warning}`, 'warn');
}

function showToast(text, isError = false, undoable = false) {
  const toast = document.getElementById('toast');
  const toastText = document.getElementById('toastText');
  const undoBtn = document.getElementById('toastUndo');
  if (!toast || !toastText) return;
  document.body.appendChild(toast);
  toastText.textContent = text;
  toast.style.display = 'flex';
  toast.style.position = 'fixed';
  toast.style.right = '1.25rem';
  toast.style.bottom = '1.25rem';
  toast.style.left = 'auto';
  toast.style.transition = 'none';
  toast.style.transform = 'none';
  toast.style.opacity = '1';
  toast.style.zIndex = '99999';
  const isWarn = isError === 'warn';
  toast.style.background = isWarn ? '#b45309' : (isError ? '#ef4444' : '#0f172a');
  toast.style.color = '#fff';
  toast.classList.add('show');
  const canUndo = Boolean(undoable && lastUndo && (
    lastUndo.id
    || (lastUndo.snapshots && lastUndo.snapshots.length)
    || lastUndo.snapshot
  ));
  if (undoBtn) {
    undoBtn.style.display = canUndo ? 'inline-flex' : 'none';
    undoBtn.onclick = () => {
      if (toastBlockClick) return;
      if (!lastUndo) return;
      const undo = lastUndo;
      lastUndo = null;
      undoBtn.style.display = 'none';
      toast.style.display = 'none';
      toast.classList.remove('show');
      if (undo.type === 'delete') {
        restoreAppointment(undo.snapshot);
        return;
      }
      if (undo.type === 'bulk-delete') {
        restoreAppointments(undo.snapshots, 'Οι διαγραφές αναιρέθηκαν.');
        return;
      }
      if (undo.type === 'note-delete') {
        restoreStickyNote(undo.snapshot);
        return;
      }
      selectedEventId = undo.id;
      updateStatus(undo.status);
    };
  }

  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  // Errors (ιδίως push): περισσότερος χρόνος για διάβασμα. Undo: 12s. Κανονικά: 3s.
  let holdMs = 3000;
  if (canUndo) holdMs = 12000;
  else if (isError && !isWarn) {
    const len = String(text || '').length;
    holdMs = len > 120 ? 14000 : (len > 60 ? 10000 : 7000);
  } else if (isWarn) {
    holdMs = 6000;
  }
  toastTimer = setTimeout(hideToast, holdMs);
}

// Εμφάνιση μηνύματος logout (π.χ. λήξη συνεδρίας) μετά από reload, αν υπάρχει.
(function showPendingLogoutMessage() {
  const msg = sessionStorage.getItem('logout_message');
  if (msg) {
    sessionStorage.removeItem('logout_message');
    window.addEventListener('DOMContentLoaded', () => {
      const errorEl = document.getElementById('loginError');
      if (errorEl) {
        errorEl.textContent = msg;
        errorEl.style.display = 'block';
      }
    });
  }
})();
