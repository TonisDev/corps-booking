const API_BASE_URL = 'https://corporate-bookings.tonisdevv.workers.dev';
const STEPS = [
  {
    title: 'Πώς λέγεται η επιχείρηση;',
    lead: 'Αυτό το όνομα βλέπουν οι πελάτες. Ο σύνδεσμος φτιάχνεται μόνος του — μπορείς να τον αλλάξεις.'
  },
  {
    title: 'Πού σε βρίσκουμε;',
    lead: 'Το email είναι υποχρεωτικό για όλη την λειτουργικότητα της εφαρμογής.'
  },
  {
    title: 'Διάλεξε κωδικό',
    lead: ''
  },
  {
    title: 'Διάλεξε θέμα',
    lead: ''
  },
  {
    title: 'Βάλε λογότυπο',
    lead: 'Προαιρετικό. Μπορείς να το προσθέσεις και αργότερα από τις ρυθμίσεις.'
  },
  {
    title: 'Πότε δουλεύεις;',
    lead: 'Διάλεξε τις μέρες και το ωράριο που δουλεύεις.'
  },
  {
    title: 'Τι προσφέρεις;',
    lead: 'Μία υπηρεσία φτάνει για αρχή. Μπορείς να προσθέσεις υπηρεσίες στις ρυθμίσεις αργότερα. Άσε κενή την τιμή αν δεν θέλεις να αναγράφονται τιμές όταν επιλέγει υπηρεσία ο πελάτης.'
  },
  {
    title: 'Ρίξε μια ματιά',
    lead: '1 μήνας δωρεάν χρήσης, χωρίς δέσμευση κάρτας. Ό,τι θέλεις το αλλάζεις εύκολα από τις ρυθμίσεις.'
  }
];
const CLIENT_THEMES = [
  { id: 'light', label: 'Φωτεινό', brand: '#4f46e5', bg: '#eef1f6', card: '#ffffff', text: '#1e293b', muted: '#64748b', border: '#e2e8f0', field: '#f1f5f9', fieldBorder: '#e2e8f0' },
  { id: 'dark', label: 'Σκοτεινό', brand: '#818cf8', bg: '#0b1220', card: '#1e293b', text: '#f8fafc', muted: '#94a3b8', border: '#334155', field: '#0f172a', fieldBorder: '#334155' },
  { id: 'warm', label: 'Ζεστό', brand: '#c2410c', bg: '#f3ebe2', card: '#fff6ee', text: '#3f2a1d', muted: '#8a6d57', border: '#ead9c6', field: '#f3ebe2', fieldBorder: '#ead9c6' },
  { id: 'ocean', label: 'Θάλασσα', brand: '#0f766e', bg: '#e8f3f3', card: '#f4fbfb', text: '#134e4a', muted: '#5b7c7b', border: '#cfe3e2', field: '#e7f3f3', fieldBorder: '#d5e8e7' },
  { id: 'blush', label: 'Blush', brand: '#db2777', bg: '#fce7f3', card: '#ffffff', text: '#1f2937', muted: '#9d6b7e', border: '#f5d0e5', field: '#fdf2f8', fieldBorder: '#f5d0e5' },
  { id: 'medical', label: 'Medical', brand: '#0284c7', bg: '#e0f2fe', card: '#ffffff', text: '#0f172a', muted: '#64748b', border: '#bae6fd', field: '#f0f9ff', fieldBorder: '#bae6fd' },
  { id: 'botanical', label: 'Botanical', brand: '#2e5a44', bg: '#e4ede7', card: '#ffffff', text: '#1c2b22', muted: '#5f6f66', border: '#d3e0d8', field: '#f2f5f3', fieldBorder: '#d3e0d8' },
  { id: 'terracotta', label: 'Terracotta', brand: '#c2410c', bg: '#f3ebe2', card: '#ffffff', text: '#292524', muted: '#8a6d57', border: '#ead9c6', field: '#faf6f2', fieldBorder: '#ead9c6' },
  { id: 'lavender', label: 'Lavender', brand: '#7c3aed', bg: '#ede9fe', card: '#ffffff', text: '#1e1b4b', muted: '#6b6590', border: '#ddd6fe', field: '#f5f3ff', fieldBorder: '#ddd6fe' },
  { id: 'noir', label: 'Noir', brand: '#d4af37', bg: '#121212', card: '#1e1e1e', text: '#f3f4f6', muted: '#a1a1aa', border: '#3f3f46', field: '#171717', fieldBorder: '#3f3f46' },
  { id: 'midnight', label: 'Midnight', brand: '#2563eb', bg: '#0b1220', card: '#162033', text: '#f8fafc', muted: '#94a3b8', border: '#2a3a52', field: '#0f172a', fieldBorder: '#334155' },
  { id: 'ember', label: 'Ember', brand: '#f97316', bg: '#140e0c', card: '#2c1b14', text: '#fafafa', muted: '#a8a29e', border: '#3f2a22', field: '#1c1410', fieldBorder: '#3f2a22' },
  { id: 'custom', label: 'Δικό σου', brand: '#4f46e5', bg: '#eef1f6', card: '#ffffff', text: '#1e293b', muted: '#64748b', border: '#e2e8f0', field: '#f1f5f9', fieldBorder: '#e2e8f0' }
];
let clientTheme = 'light';
/** Κρατάει το «Δικό σου» όταν επιλέγεις άλλο θέμα — να μην χάνεται. */
let savedCustomDraft = null;
const GREEK = {
  α: 'a', ά: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', έ: 'e', ζ: 'z', η: 'i', ή: 'i',
  θ: 'th', ι: 'i', ί: 'i', ϊ: 'i', ΐ: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x',
  ο: 'o', ό: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', ύ: 'y', ϋ: 'y',
  ΰ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o', ώ: 'o'
};

let step = 0;
let codeEdited = false;
let logoDataUrl = '';
let reviewReady = false;
let returnToReview = false;
const LOGO_MAX_BYTES = 1_500_000;
const LOGO_READ_MAX_BYTES = 8_000_000;
const logoEdit = {
  img: null,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  drag: null
};

const form = document.getElementById('signupForm');
const statusEl = document.getElementById('signupStatus');
const nameInput = document.getElementById('signupName');
const codeInput = document.getElementById('signupCode');
const colorInput = document.getElementById('signupColor');

function slugify(value) {
  const mapped = String(value || '').toLowerCase().split('').map((ch) => GREEK[ch] || ch).join('');
  return mapped
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function setStatus(text, kind) {
  statusEl.textContent = text || '';
  statusEl.className = 'home-lead-status' + (kind ? ' is-' + kind : '');
}

function hexChannels(hex) {
  const raw = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
  return [0, 2, 4].map((index) => parseInt(raw.slice(index, index + 2), 16));
}

function relLum(hex) {
  const rgb = hexChannels(hex);
  if (!rgb) return 0;
  const channel = (value) => {
    const scaled = value / 255;
    return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function contrastRatio(a, b) {
  const hi = Math.max(relLum(a), relLum(b));
  const lo = Math.min(relLum(a), relLum(b));
  return (hi + 0.05) / (lo + 0.05);
}

function mixHex(brand, surface, amount) {
  const a = hexChannels(brand);
  const b = hexChannels(surface);
  if (!a || !b) return surface || '#f1f5f9';
  const part = (index) => Math.round(a[index] * amount + b[index] * (1 - amount)).toString(16).padStart(2, '0');
  return `#${part(0)}${part(1)}${part(2)}`;
}

function brandInk(hex) {
  return contrastRatio('#ffffff', hex) < 3 ? '#111827' : '#ffffff';
}

function brandMark(brand, surface) {
  const bg = hexChannels(surface) ? surface : '#f1f5f9';
  const fg = hexChannels(brand) ? brand : '#4f46e5';
  const chip = mixHex(fg, bg, 0.16);
  if (contrastRatio(fg, chip) >= 3) return fg;
  return contrastRatio('#ffffff', chip) >= contrastRatio('#111827', chip) ? '#ffffff' : '#111827';
}

function selectedTheme() {
  return CLIENT_THEMES.find((theme) => theme.id === clientTheme) || CLIENT_THEMES[0];
}

function customColors() {
  const theme = CLIENT_THEMES.find((item) => item.id === 'custom');
  const colors = {
    bg: theme.bg,
    card: theme.card,
    text: theme.text,
    muted: theme.muted,
    field: theme.field,
    border: theme.border
  };
  document.querySelectorAll('#signupCustom [data-tone]').forEach((input) => {
    if (/^#[0-9a-fA-F]{6}$/.test(input.value)) colors[input.dataset.tone] = input.value;
  });
  return colors;
}

function paintSignupCustomSwatch(tones, brand) {
  const swatch = document.querySelector('.signup-theme[data-theme="custom"] .signup-theme-swatch');
  if (!swatch || !tones) return;
  if (tones.bg) swatch.style.setProperty('--swatch-bg', tones.bg);
  if (tones.card) swatch.style.setProperty('--swatch-card', tones.card);
  const ink = /^#[0-9a-fA-F]{6}$/.test(String(brand || ''))
    ? brand
    : (tones.brand || colorInput.value);
  if (/^#[0-9a-fA-F]{6}$/.test(String(ink || ''))) swatch.style.setProperty('--swatch-brand', ink);
}

function snapshotSignupCustom() {
  const tones = customColors();
  savedCustomDraft = Object.assign({}, tones, {
    brand: /^#[0-9a-fA-F]{6}$/.test(colorInput.value) ? colorInput.value : (savedCustomDraft && savedCustomDraft.brand) || ''
  });
  const customTheme = CLIENT_THEMES.find((item) => item.id === 'custom');
  if (customTheme) {
    ['bg', 'card', 'text', 'muted', 'field', 'border'].forEach((key) => {
      if (/^#[0-9a-fA-F]{6}$/.test(String(tones[key] || ''))) customTheme[key] = tones[key];
    });
    if (savedCustomDraft.brand) customTheme.brand = savedCustomDraft.brand;
  }
  paintSignupCustomSwatch(savedCustomDraft, savedCustomDraft.brand);
}

function seedCustomFromTheme(source) {
  const tones = source && source.id === 'custom' ? customColors() : (source || CLIENT_THEMES[0]);
  document.querySelectorAll('#signupCustom [data-tone]').forEach((input) => {
    const value = tones[input.dataset.tone];
    if (/^#[0-9a-fA-F]{6}$/.test(String(value || ''))) input.value = value;
  });
  if (/^#[0-9a-fA-F]{6}$/.test(String(tones.brand || ''))) colorInput.value = tones.brand;
  const customTheme = CLIENT_THEMES.find((item) => item.id === 'custom');
  if (customTheme) {
    ['bg', 'card', 'text', 'muted', 'field', 'border'].forEach((key) => {
      if (/^#[0-9a-fA-F]{6}$/.test(String(tones[key] || ''))) customTheme[key] = tones[key];
    });
    if (/^#[0-9a-fA-F]{6}$/.test(String(tones.brand || ''))) customTheme.brand = tones.brand;
  }
  paintSignupCustomSwatch(tones, tones.brand || colorInput.value);
  snapshotSignupCustom();
}

function applySignupCustomDraft() {
  if (!savedCustomDraft) return false;
  seedCustomFromTheme(savedCustomDraft);
  return true;
}

function paintPreview() {
  const theme = selectedTheme();
  const tones = theme.id === 'custom' ? customColors() : theme;
  const color = /^#[0-9a-fA-F]{6}$/.test(colorInput.value) ? colorInput.value : theme.brand;
  const stage = document.getElementById('signupFormStage');
  const customBox = document.getElementById('signupCustom');
  if (customBox) customBox.hidden = theme.id !== 'custom';
  stage.dataset.theme = theme.id;
  stage.style.setProperty('--bg-color', tones.bg);
  stage.style.setProperty('--card-bg', tones.card);
  stage.style.setProperty('--text-color', tones.text);
  stage.style.setProperty('--text-muted', tones.muted);
  stage.style.setProperty('--border-color', tones.border);
  stage.style.setProperty('--field-bg', tones.field);
  stage.style.setProperty('--field-border', tones.border);
  stage.style.setProperty('--brand-color', color);
  stage.style.setProperty('--on-brand', brandInk(color));
  stage.style.setProperty('--brand-mark', brandMark(color, tones.field));
  stage.style.setProperty('--brand-link', brandMark(color, tones.card));
  document.querySelectorAll('.signup-theme').forEach((button) => {
    const on = button.dataset.theme === theme.id;
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  document.getElementById('signupPreviewName').textContent = nameInput.value.trim() || 'Η επιχείρησή σου';
  const remote = String(document.getElementById('signupLogoUrl').value || '').trim();
  const custom = logoDataUrl || (/^https:\/\/\S+$/i.test(remote) ? remote : '');
  const fallback = 'logos/quickbook_cropped.png';
  const logoStage = document.getElementById('signupLogoStage');
  if (logoStage) {
    logoStage.src = custom || fallback;
    logoStage.classList.toggle('is-fallback', !custom);
  }
  if (step === 3) {
    window.requestAnimationFrame(syncThemeColumnHeight);
  }
}

function readDays() {
  return [...document.querySelectorAll('#signupDays .wizard-day.is-on')].map((btn) => parseInt(btn.dataset.day, 10));
}

function extraDaysOn() {
  return document.getElementById('signupPerDay').checked;
}

function readExtraDays() {
  if (!extraDaysOn()) return [];
  return [...document.querySelectorAll('#signupExtraDays .wizard-day.is-on')].map((btn) => parseInt(btn.dataset.day, 10));
}

function readWorkDays() {
  return [...new Set([...readDays(), ...readExtraDays()])];
}

const DAY_SHORT = ['Κυρ', 'Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ'];

function dedupeShifts(shifts) {
  const seen = new Set();
  return shifts.filter((shift) => {
    const key = `${shift.start}-${shift.end}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function readShiftRows(root) {
  return [...root.querySelectorAll(':scope > .wizard-shift, :scope > .wizard-day-hours')].map((row) => {
    const inputs = row.querySelectorAll('input[type="time"]');
    return { start: inputs[0] ? inputs[0].value : '', end: inputs[1] ? inputs[1].value : '' };
  }).filter((shift) => shift.start && shift.end);
}

function rawShifts() {
  return readShiftRows(document.getElementById('signupShifts'));
}

function shiftOverlap(shifts) {
  const list = shifts.filter((shift) => shift.start && shift.end && shift.end > shift.start);
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (list[i].start < list[j].end && list[i].end > list[j].start) return [list[i], list[j]];
    }
  }
  return null;
}

function overlapMessage(pair) {
  return `Οι βάρδιες ${pair[0].start}–${pair[0].end} και ${pair[1].start}–${pair[1].end} επικαλύπτονται.`;
}

function readShifts() {
  return dedupeShifts(rawShifts());
}

function readExtraShifts() {
  const root = document.getElementById('signupExtraShifts');
  return root ? dedupeShifts(readShiftRows(root)) : [];
}

function readHours() {
  const general = readShifts();
  const extraDays = readExtraDays();
  if (!extraDays.length) return general;
  const extra = readExtraShifts();
  const out = {};
  readDays().forEach((day) => { out[day] = general; });
  extraDays.forEach((day) => { out[day] = extra.length ? extra : general; });
  const lists = Object.values(out);
  const allSame = lists.length && lists.every((list) => JSON.stringify(list) === JSON.stringify(lists[0]));
  return allSame ? lists[0] : out;
}

function readServices() {
  return [...document.querySelectorAll('#signupServices .wizard-service')].map((row) => {
    const inputs = row.querySelectorAll('input');
    const service = {
      name: inputs[0].value.trim(),
      duration: parseInt(inputs[1].value, 10) || 60
    };
    if (inputs[2].value !== '') service.price = Number(inputs[2].value);
    return service;
  }).filter((service) => service.name);
}

function dayLabel(days) {
  return days.map((day) => DAY_SHORT[day]).join(', ');
}

function hoursSummary() {
  const hours = readHours();
  const days = readWorkDays();
  if (Array.isArray(hours)) {
    const span = hours.map((shift) => `${shift.start}–${shift.end}`).join(', ');
    return `${dayLabel(days)} · ${span}`;
  }
  return days.map((day) => {
    const list = hours[day] || [];
    return `${DAY_SHORT[day]} ${list.map((shift) => `${shift.start}–${shift.end}`).join(', ')}`;
  }).join(' · ');
}

function fillSummary() {
  const list = document.getElementById('signupSummary');
  const services = readServices().map((service) => service.name).join(', ');
  const logoUrl = document.getElementById('signupLogoUrl').value.trim();
  const logoLabel = logoDataUrl ? 'Αρχείο εικόνας' : (logoUrl || 'Χωρίς λογότυπο');
  const rows = [
    ['Επιχείρηση', nameInput.value.trim(), 0],
    ['Σύνδεσμος', `quickbook.gr/?business_code=${codeInput.value.trim().toLowerCase() || '…'}`, 0],
    ['Email', document.getElementById('signupEmail').value.trim(), 1],
    ['Θέμα', selectedTheme().label, 3],
    ['Λογότυπο', logoLabel, 4],
    ['Ωράριο', hoursSummary(), 5],
    ['Υπηρεσίες', services, 6]
  ];
  list.replaceChildren();
  rows.forEach(([label, value, target]) => {
    const li = document.createElement('li');
    const body = document.createElement('div');
    const text = document.createElement('span');
    text.textContent = `${label}: ${value || '—'}`;
    body.appendChild(text);
    if (label === 'Σύνδεσμος') {
      li.dataset.row = 'code';
      const picks = document.createElement('div');
      picks.className = 'signup-code-picks';
      picks.hidden = true;
      body.appendChild(picks);
    }
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Αλλαγή';
    edit.addEventListener('click', () => {
      returnToReview = true;
      showStep(target);
    });
    li.append(body, edit);
    list.appendChild(li);
  });
  const colorItem = document.createElement('li');
  const colorText = document.createElement('span');
  const chip = document.createElement('i');
  chip.className = 'wizard-color-chip';
  chip.style.background = colorInput.value;
  colorText.append('Κουμπιά: ', chip, document.createTextNode(` ${colorInput.value}`));
  const colorEdit = document.createElement('button');
  colorEdit.type = 'button';
  colorEdit.textContent = 'Αλλαγή';
  colorEdit.addEventListener('click', () => {
    returnToReview = true;
    showStep(3);
  });
  colorItem.append(colorText, colorEdit);
  list.appendChild(colorItem);
}

function localCodeSuggestions(code) {
  const stem = String(code || '').replace(/-?\d+$/, '') || code;
  const suggestions = [];
  const seen = new Set([code]);
  for (let n = 1; suggestions.length < 3 && n < 20; n += 1) {
    const candidate = `${stem}${n}`.slice(0, 48);
    if (seen.has(candidate) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(candidate)) continue;
    seen.add(candidate);
    suggestions.push(candidate);
  }
  return suggestions;
}

function markTakenCode(suggestions) {
  const row = document.querySelector('#signupSummary [data-row="code"]');
  if (!row) return;
  row.classList.add('is-bad');
  const picks = row.querySelector('.signup-code-picks');
  if (!picks) return;
  picks.hidden = false;
  picks.replaceChildren();
  const label = document.createElement('span');
  label.textContent = 'Δοκίμασε';
  picks.appendChild(label);
  suggestions.forEach((code) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = code;
    button.addEventListener('click', () => {
      codeEdited = true;
      codeInput.value = code;
      fillSummary();
      setStatus('');
    });
    picks.appendChild(button);
  });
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

function validate(index) {
  if (index === 0) {
    if (!nameInput.value.trim()) return 'Γράψε το όνομα της επιχείρησης.';
    const code = codeInput.value.trim().toLowerCase();
    codeInput.value = code;
    const Q = window.QBShopUrl;
    if (!Q || !Q.isValidShopCodeShape(code)) {
      return 'Ο σύνδεσμος θέλει πεζά λατινικά, αριθμούς και παύλες, π.χ. studio-name (όχι μόνο αριθμοί).';
    }
    if (!Q.isAssignableShopCode(code)) {
      return 'Αυτός ο σύνδεσμος δεν είναι διαθέσιμος. Διάλεξε άλλον.';
    }
  }
  if (index === 1) {
    const email = document.getElementById('signupEmail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Βάλε ένα έγκυρο email.';
  }
  if (index === 2) {
    const pass = document.getElementById('signupPass').value;
    const passwordError = passwordPolicyError(pass);
    if (passwordError) return passwordError;
    if (pass !== document.getElementById('signupPass2').value) return 'Οι δύο κωδικοί δεν ταιριάζουν.';
  }
  if (index === 5) {
    if (!readWorkDays().length) return 'Διάλεξε τουλάχιστον μία ημέρα.';
    const shifts = rawShifts();
    if (readDays().length) {
      if (!shifts.length) return 'Βάλε τουλάχιστον μία βάρδια.';
      if (shifts.some((shift) => shift.end <= shift.start)) return 'Κάθε βάρδια πρέπει να τελειώνει μετά την έναρξή της.';
      const overlap = shiftOverlap(shifts);
      if (overlap) return overlapMessage(overlap);
    }
    if (readExtraDays().length) {
      const extra = readShiftRows(document.getElementById('signupExtraShifts'));
      if (!extra.length) return 'Βάλε βάρδια για τις μέρες με άλλο ωράριο.';
      if (extra.some((shift) => shift.end <= shift.start)) return 'Κάθε βάρδια πρέπει να τελειώνει μετά την έναρξή της.';
      const extraOverlap = shiftOverlap(extra);
      if (extraOverlap) return overlapMessage(extraOverlap);
    }
  }
  if (index === 6 && !readServices().length) return 'Βάλε τουλάχιστον μία υπηρεσία.';
  return '';
}

function paintRules() {
  const code = codeInput.value.trim().toLowerCase();
  codeInput.value = code;
  const codeRule = document.getElementById('signupCodeRule');
  const Q = window.QBShopUrl;
  const shapeOk = Q ? Q.isValidShopCodeShape(code) : (code.length >= 2 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code));
  const codeOk = Q ? Q.isAssignableShopCode(code) : shapeOk;
  if (!code) {
    codeRule.textContent = 'Πεζά λατινικά, αριθμοί και παύλες. Από 2 χαρακτήρες, π.χ. nikos.';
    codeRule.className = 'wizard-rule';
  } else if (!shapeOk) {
    codeRule.textContent = code.length < 2
      ? `Ο σύνδεσμος θέλει τουλάχιστον 2 χαρακτήρες. Τώρα έχει ${code.length}.`
      : (/^\d+$/.test(code)
        ? 'Ο σύνδεσμος δεν μπορεί να είναι μόνο αριθμοί.'
        : 'Μόνο πεζά λατινικά, αριθμοί και παύλες. Τα ελληνικά και τα σύμβολα δεν περνάνε.');
    codeRule.className = 'wizard-rule is-bad';
  } else if (!codeOk) {
    codeRule.textContent = 'Αυτό το όνομα είναι δεσμευμένο. Δοκίμασε π.χ. ' + code + '-shop.';
    codeRule.className = 'wizard-rule is-bad';
  } else {
    codeRule.textContent = 'Η φόρμα σου: quickbook.gr/?business_code=' + code;
    codeRule.className = 'wizard-rule is-ok';
  }
  const pass = document.getElementById('signupPass').value;
  const pass2 = document.getElementById('signupPass2').value;
  const len = document.querySelector('#signupPassRules [data-rule="len"]');
  const letter = document.querySelector('#signupPassRules [data-rule="letter"]');
  const digit = document.querySelector('#signupPassRules [data-rule="digit"]');
  const symbol = document.querySelector('#signupPassRules [data-rule="symbol"]');
  const match = document.querySelector('#signupPassRules [data-rule="match"]');
  const mark = (el, ok) => { el.className = ok ? 'is-ok' : (pass.length ? 'is-bad' : ''); };
  len.textContent = pass.length
    ? `Τουλάχιστον 10 χαρακτήρες (${pass.length}/10)`
    : 'Τουλάχιστον 10 χαρακτήρες';
  len.className = pass.length >= 10 ? 'is-ok' : (pass.length ? 'is-bad' : '');
  mark(letter, /\p{L}/u.test(pass));
  mark(digit, /[0-9]/.test(pass));
  mark(symbol, /[^\p{L}\p{N}\s]/u.test(pass));
  match.className = pass && pass2 && pass === pass2 ? 'is-ok' : (pass2 ? 'is-bad' : '');
}

function markShiftOverlap(root) {
  const rows = [...root.querySelectorAll(':scope > .wizard-shift')];
  const shifts = rows.map((row) => {
    const inputs = row.querySelectorAll('input[type="time"]');
    return { row, start: inputs[0] ? inputs[0].value : '', end: inputs[1] ? inputs[1].value : '' };
  });
  shifts.forEach((shift, index) => {
    const hits = shifts.some((other, otherIndex) => otherIndex !== index
      && shift.start && shift.end && other.start && other.end
      && shift.end > shift.start && other.end > other.start
      && shift.start < other.end && shift.end > other.start);
    shift.row.classList.toggle('is-overlap', hits);
  });
  return shiftOverlap(shifts);
}

function paintShiftNote() {
  const note = document.getElementById('signupHoursNote');
  const overlap = markShiftOverlap(document.getElementById('signupShifts'));
  const extraRoot = document.getElementById('signupExtraShifts');
  const extraOverlap = extraRoot && !extraRoot.hidden ? markShiftOverlap(extraRoot) : null;
  const extraNote = document.getElementById('signupExtraNote');
  if (overlap) {
    note.textContent = `⚠ ${overlapMessage(overlap)} Άλλαξέ τες για να συνεχίσεις.`;
    note.className = 'wizard-rule is-warn';
  } else {
    note.className = 'wizard-rule';
    note.textContent = 'Ισχύει για τις μέρες που είναι επιλεγμένες. Δεύτερη βάρδια για περιπτώσεις όπως π.χ. δουλειά πρωί και απόγευμα με ενδιάμεσο διάλειμμα.';
  }
  if (extraNote && extraDaysOn()) {
    if (extraOverlap) {
      extraNote.textContent = `⚠ ${overlapMessage(extraOverlap)} Άλλαξέ τες για να συνεχίσεις.`;
      extraNote.className = 'wizard-rule is-warn';
    } else if (![...document.querySelectorAll('#signupExtraDays .wizard-day')].length) {
      extraNote.textContent = 'Όλες οι μέρες είναι στο κοινό ωράριο. Βγάλε από πάνω όποια θέλεις με άλλο πρόγραμμα.';
      extraNote.className = 'wizard-rule';
    } else {
      extraNote.textContent = 'Προς επιλογή μόνο οι μέρες που δεν είναι επιλεγμένες από πάνω. Διάλεξέ όποιες θέλεις και ρύθμισε το ωράριο.';
      extraNote.className = 'wizard-rule';
    }
  }
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function syncExtraShifts() {
  const shifts = document.getElementById('signupExtraShifts');
  const addBtn = document.getElementById('signupAddExtraShift');
  const any = readExtraDays().length > 0;
  shifts.hidden = !any;
  addBtn.hidden = !any;
  if (any && !shifts.querySelector('.wizard-shift')) shifts.appendChild(shiftRow('09:00', '17:00', false));
}

function renderDayHours() {
  const box = document.getElementById('signupDayHours');
  const on = extraDaysOn();
  box.hidden = !on;
  if (!on) return;
  const taken = new Set(readDays());
  const keep = new Set(readExtraDays());
  const host = document.getElementById('signupExtraDays');
  host.replaceChildren();
  DAY_ORDER.filter((day) => !taken.has(day)).forEach((day) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wizard-day' + (keep.has(day) ? ' is-on' : '');
    button.dataset.day = String(day);
    button.textContent = DAY_SHORT[day];
    button.setAttribute('aria-pressed', keep.has(day) ? 'true' : 'false');
    host.appendChild(button);
  });
  syncExtraShifts();
}

function paintNext() {
  paintRules();
  paintShiftNote();
  const last = step === STEPS.length - 1;
  const ready = last
    ? document.getElementById('signupTerms').checked
    : validate(step) === '';
  document.getElementById('wizardNext').classList.toggle('is-ready', !last && ready);
  document.getElementById('wizardCreate').classList.toggle('is-ready', last && ready);
}

function showStep(next) {
  step = next;
  setStatus('');
  document.getElementById('wizardKicker').textContent = `Βήμα ${step + 1} από ${STEPS.length}`;
  document.getElementById('wizardTitle').textContent = STEPS[step].title;
  const leadEl = document.getElementById('wizardLead');
  leadEl.textContent = STEPS[step].lead;
  leadEl.hidden = !STEPS[step].lead;
  document.querySelectorAll('.wizard-step').forEach((section) => {
    section.hidden = Number(section.dataset.step) !== step;
  });
  document.querySelectorAll('#wizardProgress button').forEach((dot, index) => {
    dot.classList.toggle('is-on', index === step);
    dot.classList.toggle('is-done', index < step);
  });
  document.querySelector('.wizard').classList.toggle('is-theme', step === 3);
  document.getElementById('wizardBack').hidden = step === 0;
  const last = step === STEPS.length - 1;
  if (last) {
    reviewReady = true;
    returnToReview = false;
  }
  const nextBtn = document.getElementById('wizardNext');
  nextBtn.hidden = last;
  nextBtn.textContent = returnToReview ? 'Στη σύνοψη' : 'Επόμενο';
  document.getElementById('wizardCreate').hidden = !last;
  if (step === 3 || step === 4) paintPreview();
  if (step === 7) fillSummary();
  paintNext();
  if (step === 3) syncThemeColumnHeight();
  const focusable = document.querySelector(`.wizard-step[data-step="${step}"] input, .wizard-step[data-step="${step}"] button`);
  if (focusable) focusable.focus();
}

function buildProgress() {
  const bar = document.getElementById('wizardProgress');
  STEPS.forEach((item, index) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.dataset.step = String(index);
    dot.setAttribute('aria-label', item.title);
    dot.addEventListener('click', () => {
      if (index === step) return;
      if (!reviewReady && index > step) return;
      if (reviewReady && index < STEPS.length - 1) returnToReview = true;
      showStep(index);
    });
    bar.appendChild(dot);
  });
}

function clockValue(value, fallback) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')) ? String(value) : fallback;
}

function shiftRow(start, end, removable) {
  const row = document.createElement('div');
  row.className = 'wizard-shift';
  row.innerHTML = `<input type="time" value="${clockValue(start, '09:00')}" aria-label="Από"><span>–</span><input type="time" value="${clockValue(end, '17:00')}" aria-label="Έως">`;
  if (removable) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wizard-ghost';
    button.textContent = 'Αφαίρεση';
    button.addEventListener('click', () => {
      row.remove();
      paintNext();
    });
    row.appendChild(button);
  }
  return row;
}

function addShift() {
  document.getElementById('signupShifts').appendChild(shiftRow('09:00', '17:00', true));
}

function addService() {
  const row = document.createElement('div');
  row.className = 'wizard-service';
  row.innerHTML = '<input type="text" maxlength="80" placeholder="Όνομα" aria-label="Όνομα υπηρεσίας"><input type="number" min="15" max="480" value="60" aria-label="Διάρκεια λεπτά"><span class="wizard-price"><input type="number" min="0" step="0.5" placeholder="Τιμή €" aria-label="Τιμή"><span class="wizard-price-tip">Άφησε κενό αν δεν θέλεις να αναγράφεται τιμή για την υπηρεσία.</span></span><button type="button" class="wizard-ghost">Αφαίρεση</button>';
  row.querySelector('button').addEventListener('click', () => row.remove());
  document.getElementById('signupServices').appendChild(row);
}

function buildThemes() {
  const box = document.getElementById('signupThemes');
  CLIENT_THEMES.forEach((theme) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'signup-theme';
    button.dataset.theme = theme.id;
    button.setAttribute('aria-label', theme.label);
    if (theme.id === 'custom') button.classList.add('is-custom');
    const swatch = document.createElement('span');
    swatch.className = 'signup-theme-swatch';
    swatch.style.setProperty('--swatch-bg', theme.bg);
    swatch.style.setProperty('--swatch-card', theme.card);
    swatch.style.setProperty('--swatch-brand', theme.brand);
    swatch.append(document.createElement('i'), document.createElement('b'));
    const name = document.createElement('span');
    name.textContent = theme.label;
    button.append(swatch, name);
    button.addEventListener('click', () => {
      const previous = selectedTheme();
      if (previous.id === 'custom' && theme.id !== 'custom') {
        snapshotSignupCustom();
      }
      if (theme.id === 'custom' && previous.id !== 'custom') {
        // Επαναφορά αποθηκευμένου custom · αλλιώς seed από το τελευταίο preset.
        if (!applySignupCustomDraft()) seedCustomFromTheme(previous);
      } else if (theme.id !== 'custom') {
        colorInput.value = theme.brand;
        if (savedCustomDraft) {
          paintSignupCustomSwatch(savedCustomDraft, savedCustomDraft.brand);
        } else {
          paintSignupCustomSwatch(theme, theme.brand);
        }
      }
      clientTheme = theme.id;
      paintPreview();
    });
    box.appendChild(button);
  });
}

function syncThemeColumnHeight() {
  const themes = document.getElementById('signupThemes');
  const previewCol = document.querySelector('.signup-preview-col');
  if (!themes) return;
  if (!window.matchMedia('(max-width: 860px)').matches) {
    themes.style.height = '';
    themes.style.maxHeight = '';
    return;
  }
  const previewH = previewCol
    ? Math.ceil(previewCol.getBoundingClientRect().height)
    : 0;
  const height = Math.max(180, previewH);
  themes.style.height = `${height}px`;
  themes.style.maxHeight = `${height}px`;
}

window.addEventListener('resize', () => {
  if (step === 3) syncThemeColumnHeight();
});

function syncSignupNameSubtitleTip() {
  const tip = document.getElementById('signupNameSubtitleTip');
  if (!tip) return;
  const words = String(nameInput.value || '').trim().split(/\s+/).filter(Boolean);
  // π.χ. «Barber Shop Νίκος» = 3 OK · «Massage therapy by Antonios…» = 4+ → tip
  tip.hidden = words.length < 4;
}

nameInput.addEventListener('input', () => {
  if (!codeEdited) {
    codeInput.value = slugify(nameInput.value);
    paintRules();
  }
  syncSignupNameSubtitleTip();
  if (step === 3) {
    paintPreview();
    syncThemeColumnHeight();
  }
});
syncSignupNameSubtitleTip();
codeInput.addEventListener('input', () => {
  codeEdited = true;
  paintRules();
  if (document.getElementById('signupSummary')?.children?.length) fillSummary();
});
colorInput.addEventListener('input', () => {
  if (clientTheme === 'custom') snapshotSignupCustom();
  paintPreview();
});
document.querySelectorAll('#signupCustom [data-tone]').forEach((input) => {
  input.addEventListener('input', () => {
    if (clientTheme === 'custom') snapshotSignupCustom();
    paintPreview();
  });
});
document.getElementById('signupLogoUrl').addEventListener('input', paintPreview);

function setLogoError(text, soft = false) {
  const el = document.getElementById('signupLogoError');
  if (!el) return;
  const msg = String(text || '').trim();
  el.hidden = !msg;
  el.textContent = msg;
  el.classList.toggle('is-soft', !!(msg && soft));
  if (!msg) return;
  if (!soft) setStatus(msg, 'err');
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function clampLogoPan() {
  const stage = document.getElementById('signupLogoEditStage');
  const img = logoEdit.img;
  if (!stage || !img) return;
  const size = stage.clientWidth || 240;
  const base = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const scale = base * logoEdit.zoom;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const maxX = Math.max(0, (dw - size) / 2);
  const maxY = Math.max(0, (dh - size) / 2);
  logoEdit.offsetX = Math.max(-maxX, Math.min(maxX, logoEdit.offsetX));
  logoEdit.offsetY = Math.max(-maxY, Math.min(maxY, logoEdit.offsetY));
}

function paintLogoEditor() {
  const stage = document.getElementById('signupLogoEditStage');
  const view = document.getElementById('signupLogoEditImg');
  if (!stage || !view || !logoEdit.img) return;
  const size = stage.clientWidth || 240;
  const base = Math.max(size / logoEdit.img.naturalWidth, size / logoEdit.img.naturalHeight);
  const scale = base * logoEdit.zoom;
  const dw = logoEdit.img.naturalWidth * scale;
  const dh = logoEdit.img.naturalHeight * scale;
  clampLogoPan();
  view.style.width = `${dw}px`;
  view.style.height = `${dh}px`;
  view.style.transform = `translate(calc(-50% + ${logoEdit.offsetX}px), calc(-50% + ${logoEdit.offsetY}px))`;
}

function closeLogoEditor() {
  const editor = document.getElementById('signupLogoEditor');
  const preview = document.getElementById('signupLogoPreviewWrap');
  const zoom = document.getElementById('signupLogoZoom');
  const input = document.getElementById('signupLogo');
  if (editor) editor.hidden = true;
  if (preview) preview.hidden = false;
  if (zoom) zoom.value = '1';
  if (input) input.value = '';
  logoEdit.img = null;
  logoEdit.zoom = 1;
  logoEdit.offsetX = 0;
  logoEdit.offsetY = 0;
  logoEdit.drag = null;
}

function openLogoEditor(dataUrl) {
  const editor = document.getElementById('signupLogoEditor');
  const preview = document.getElementById('signupLogoPreviewWrap');
  const view = document.getElementById('signupLogoEditImg');
  const zoom = document.getElementById('signupLogoZoom');
  if (!editor || !view) return;
  const img = new Image();
  img.onload = () => {
    logoEdit.img = img;
    logoEdit.zoom = 1;
    logoEdit.offsetX = 0;
    logoEdit.offsetY = 0;
    view.src = dataUrl;
    if (zoom) zoom.value = '1';
    editor.hidden = false;
    if (preview) preview.hidden = true;
    paintLogoEditor();
  };
  img.onerror = () => {
    setLogoError('Η εικόνα δεν διαβάστηκε.');
    closeLogoEditor();
  };
  img.src = dataUrl;
}

function exportLogoCrop() {
  const img = logoEdit.img;
  const stage = document.getElementById('signupLogoEditStage');
  if (!img || !stage) return '';
  const out = 512;
  const size = stage.clientWidth || 240;
  const base = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const scale = base * logoEdit.zoom;
  const ratio = out / size;
  const canvas = document.createElement('canvas');
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const dw = img.naturalWidth * scale * ratio;
  const dh = img.naturalHeight * scale * ratio;
  const dx = (out - dw) / 2 + logoEdit.offsetX * ratio;
  const dy = (out - dh) / 2 + logoEdit.offsetY * ratio;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out, out);
  ctx.drawImage(img, dx, dy, dw, dh);
  let quality = 0.92;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > LOGO_MAX_BYTES * 1.37 && quality > 0.55) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

document.getElementById('signupLogo').addEventListener('change', () => {
  const file = document.getElementById('signupLogo').files && document.getElementById('signupLogo').files[0];
  setLogoError('');
  setStatus('');
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
    setLogoError('Λάθος τύπος αρχείου. Μόνο PNG, JPG ή WEBP.');
    document.getElementById('signupLogo').value = '';
    return;
  }
  if (file.size > LOGO_READ_MAX_BYTES) {
    setLogoError('Η εικόνα είναι πολύ μεγάλη για επεξεργασία. Διάλεξε αρχείο έως 8 MB.');
    document.getElementById('signupLogo').value = '';
    return;
  }
  if (file.size > LOGO_MAX_BYTES) {
    setLogoError('Μεγάλη εικόνα — ρύθμισέ την παρακάτω· θα συμπιεστεί πριν αποθηκευτεί (έως 1,5 MB).', true);
  }
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(dataUrl)) {
      setLogoError('Λάθος τύπος αρχείου. Μόνο PNG, JPG ή WEBP.');
      document.getElementById('signupLogo').value = '';
      return;
    }
    openLogoEditor(dataUrl);
  };
  reader.onerror = () => {
    setLogoError('Η εικόνα δεν διαβάστηκε.');
    document.getElementById('signupLogo').value = '';
  };
  reader.readAsDataURL(file);
});

document.getElementById('signupLogoZoom')?.addEventListener('input', (event) => {
  logoEdit.zoom = Math.max(1, Math.min(3, Number(event.target.value) || 1));
  paintLogoEditor();
});

document.getElementById('signupLogoApply')?.addEventListener('click', () => {
  const dataUrl = exportLogoCrop();
  if (!dataUrl || dataUrl.length > LOGO_MAX_BYTES * 1.37) {
    setLogoError('Η εικόνα έμεινε μεγάλη μετά τη συμπίεση. Ζουμάρισε λιγότερο ή διάλεξε άλλη.');
    return;
  }
  logoDataUrl = dataUrl;
  setLogoError('');
  setStatus('');
  closeLogoEditor();
  paintPreview();
});

document.getElementById('signupLogoCancel')?.addEventListener('click', () => {
  closeLogoEditor();
  setLogoError('');
  setStatus('');
  paintPreview();
});

(() => {
  const stage = document.getElementById('signupLogoEditStage');
  if (!stage) return;
  const point = (event) => {
    if (event.touches && event.touches[0]) {
      return { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }
    return { x: event.clientX, y: event.clientY };
  };
  const start = (event) => {
    if (!logoEdit.img) return;
    const p = point(event);
    logoEdit.drag = { x: p.x, y: p.y, ox: logoEdit.offsetX, oy: logoEdit.offsetY };
    stage.classList.add('is-dragging');
    event.preventDefault();
  };
  const move = (event) => {
    if (!logoEdit.drag) return;
    const p = point(event);
    logoEdit.offsetX = logoEdit.drag.ox + (p.x - logoEdit.drag.x);
    logoEdit.offsetY = logoEdit.drag.oy + (p.y - logoEdit.drag.y);
    paintLogoEditor();
    event.preventDefault();
  };
  const end = () => {
    logoEdit.drag = null;
    stage.classList.remove('is-dragging');
  };
  stage.addEventListener('pointerdown', start);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
})();

document.getElementById('signupDays').addEventListener('click', (event) => {
  const button = event.target.closest('.wizard-day');
  if (!button) return;
  button.classList.toggle('is-on');
  button.setAttribute('aria-pressed', button.classList.contains('is-on') ? 'true' : 'false');
  renderDayHours();
  paintNext();
});

document.getElementById('signupPerDay').addEventListener('change', renderDayHours);

form.addEventListener('input', paintNext);
form.addEventListener('change', paintNext);

function setPasswordVisible(show) {
  ['signupPass', 'signupPass2'].forEach((id) => {
    const input = document.getElementById(id);
    const start = input.selectionStart;
    const end = input.selectionEnd;
    input.type = show ? 'text' : 'password';
    input.style.webkitTextSecurity = show ? 'none' : '';
    const value = input.value;
    input.value = '';
    input.value = value;
    if (document.activeElement === input && start != null) input.setSelectionRange(start, end);
  });
  document.querySelectorAll('.wizard-secret-btn').forEach((btn) => {
    const open = show;
    btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Απόκρυψη κωδικού' : 'Εμφάνιση κωδικού');
  });
}

document.getElementById('signupShowPass').addEventListener('click', () => {
  setPasswordVisible(document.getElementById('signupPass').type === 'password');
});
document.getElementById('signupShowPass2').addEventListener('click', () => {
  setPasswordVisible(document.getElementById('signupPass').type === 'password');
});

document.getElementById('signupAddShift').addEventListener('click', () => {
  addShift();
  paintNext();
});
document.getElementById('signupAddExtraShift').addEventListener('click', () => {
  document.getElementById('signupExtraShifts').appendChild(shiftRow('09:00', '17:00', true));
  paintNext();
});
document.getElementById('signupExtraDays').addEventListener('click', (event) => {
  const button = event.target.closest('.wizard-day');
  if (!button) return;
  button.classList.toggle('is-on');
  button.setAttribute('aria-pressed', button.classList.contains('is-on') ? 'true' : 'false');
  syncExtraShifts();
  paintNext();
});
document.getElementById('signupExtraShifts').addEventListener('click', (event) => {
  if (event.target.closest('button')) paintNext();
});
document.getElementById('signupAddService').addEventListener('click', () => {
  addService();
  paintNext();
});
document.getElementById('signupShifts').addEventListener('click', (event) => {
  if (event.target.closest('button')) paintNext();
});
document.getElementById('signupServices').addEventListener('click', (event) => {
  if (event.target.closest('button')) paintNext();
});
document.getElementById('signupServices').addEventListener('focusin', (event) => {
  const wrap = event.target.closest('.wizard-price');
  if (wrap) wrap.classList.add('is-open');
});
document.getElementById('signupServices').addEventListener('focusout', (event) => {
  const wrap = event.target.closest('.wizard-price');
  if (wrap) wrap.classList.remove('is-open');
});

document.getElementById('wizardBack').addEventListener('click', () => {
  if (step > 0) showStep(step - 1);
});
document.getElementById('wizardNext').addEventListener('click', () => {
  const problem = validate(step);
  if (problem) {
    setStatus(problem, 'err');
    return;
  }
  if (returnToReview) {
    returnToReview = false;
    showStep(STEPS.length - 1);
    return;
  }
  showStep(step + 1);
});

form.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.target.tagName === 'TEXTAREA') return;
  if (step < STEPS.length - 1) {
    event.preventDefault();
    document.getElementById('wizardNext').click();
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  for (let index = 0; index <= 5; index += 1) {
    const problem = validate(index);
    if (problem) {
      showStep(index);
      setStatus(problem, 'err');
      return;
    }
  }
  if (!document.getElementById('signupTerms').checked) {
    setStatus('Χρειάζεται αποδοχή των όρων επιχειρήσεων.', 'err');
    return;
  }
  const button = document.getElementById('wizardCreate');
  button.disabled = true;
  setStatus('');
  const payload = {
    name: nameInput.value.trim(),
    business_code: codeInput.value.trim().toLowerCase(),
    email: document.getElementById('signupEmail').value.trim(),
    phone: document.getElementById('signupPhone').value.trim(),
    address: document.getElementById('signupAddress').value.trim(),
    password: document.getElementById('signupPass').value,
    accept_terms: true,
    website: form.website.value || '',
    work_days: readWorkDays(),
    working_hours: readHours(),
    services: readServices(),
    brand_color: colorInput.value,
    client_theme: clientTheme,
    theme_colors: customColors(),
    logo_url: document.getElementById('signupLogoUrl').value.trim(),
    logo_image: logoDataUrl
  };
  try {
    const res = await fetch(`${API_BASE_URL}/api/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const taken = data.code === 'code_taken' || /χρησιμοποιείται ήδη/.test(String(data.error || ''));
      if (taken) markTakenCode(Array.isArray(data.suggestions) && data.suggestions.length ? data.suggestions : localCodeSuggestions(payload.business_code));
      throw new Error(data.error || 'Το προφίλ δεν δημιουργήθηκε.');
    }
    document.getElementById('wizardLive').hidden = true;
    document.getElementById('wizardDone').hidden = false;
    const code = data.business_code || payload.business_code;
    try { localStorage.setItem('qb_welcome_due', code); } catch (err) {}
    const formUrl = `https://quickbook.gr/?business_code=${encodeURIComponent(code)}`;
    document.getElementById('wizardDoneText').textContent = data.message || 'Στείλαμε σύνδεσμο στο email σου. Άνοιξέ τον για να ενεργοποιηθεί ο πίνακας.';
    const pending = data.pending_verification !== false;
    document.getElementById('wizardDoneKicker').textContent = pending ? 'Ένα βήμα ακόμα' : 'Έτοιμο';
    document.getElementById('wizardDoneTitle').textContent = pending ? 'Κοίτα το email σου' : 'Το προφίλ δημιουργήθηκε';
    const doneForm = document.getElementById('wizardDoneFormLink');
    if (doneForm) {
      doneForm.hidden = false;
      doneForm.href = formUrl;
      doneForm.textContent = `quickbook.gr/?business_code=${code}`;
    }
    const doneLink = document.getElementById('wizardDoneLink');
    doneLink.hidden = pending;
    doneLink.href = `manager.html?code=${encodeURIComponent(code)}`;
    const resend = document.getElementById('wizardResend');
    resend.hidden = !pending;
    resend.dataset.code = code;
  } catch (err) {
    setStatus(err.message || 'Το προφίλ δεν δημιουργήθηκε.', 'err');
    button.disabled = false;
  }
});

document.getElementById('wizardResend').addEventListener('click', async () => {
  const button = document.getElementById('wizardResend');
  const note = document.getElementById('wizardResendStatus');
  const code = button.dataset.code || '';
  button.disabled = true;
  note.textContent = '';
  try {
    const res = await fetch(`${API_BASE_URL}/api/admin/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_code: code })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ο σύνδεσμος δεν στάλθηκε.');
    note.textContent = data.message || 'Αν ο λογαριασμός περιμένει επαλήθευση, θα λάβεις νέο σύνδεσμο.';
  } catch (err) {
    note.textContent = err.message || 'Ο σύνδεσμος δεν στάλθηκε.';
    button.disabled = false;
  }
});

buildThemes();
buildProgress();
showStep(0);
