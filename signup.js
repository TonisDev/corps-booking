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
  { id: 'ember', label: 'Ember', brand: '#f97316', bg: '#140e0c', card: '#2c1b14', text: '#fafafa', muted: '#a8a29e', border: '#3f2a22', field: '#1c1410', fieldBorder: '#3f2a22' }
];
let clientTheme = 'light';
const GREEK = {
  α: 'a', ά: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', έ: 'e', ζ: 'z', η: 'i', ή: 'i',
  θ: 'th', ι: 'i', ί: 'i', ϊ: 'i', ΐ: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x',
  ο: 'o', ό: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', ύ: 'y', ϋ: 'y',
  ΰ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o', ώ: 'o'
};

let step = 0;
let codeEdited = false;
let logoDataUrl = '';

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

function selectedTheme() {
  return CLIENT_THEMES.find((theme) => theme.id === clientTheme) || CLIENT_THEMES[0];
}

function paintPreview() {
  const theme = selectedTheme();
  const color = /^#[0-9a-fA-F]{6}$/.test(colorInput.value) ? colorInput.value : theme.brand;
  const stage = document.getElementById('signupFormStage');
  stage.dataset.theme = theme.id;
  stage.style.setProperty('--bg-color', theme.bg);
  stage.style.setProperty('--card-bg', theme.card);
  stage.style.setProperty('--text-color', theme.text);
  stage.style.setProperty('--text-muted', theme.muted);
  stage.style.setProperty('--border-color', theme.border);
  stage.style.setProperty('--field-bg', theme.field);
  stage.style.setProperty('--field-border', theme.fieldBorder);
  stage.style.setProperty('--brand-color', color);
  stage.style.setProperty('--on-brand', brandInk(color));
  document.querySelectorAll('.signup-theme').forEach((button) => {
    const on = button.dataset.theme === theme.id;
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  document.getElementById('signupPreviewName').textContent = nameInput.value.trim() || 'Η επιχείρησή σου';
  const previewLogo = document.getElementById('signupPreviewLogo');
  const remote = String(document.getElementById('signupLogoUrl').value || '').trim();
  const custom = logoDataUrl || (/^https:\/\/\S+$/i.test(remote) ? remote : '');
  previewLogo.src = custom || 'logos/quickbook_cropped.png';
  previewLogo.classList.toggle('is-fallback', !custom);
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
  const rows = [
    ['Επιχείρηση', nameInput.value.trim(), 0],
    ['Σύνδεσμος', `quickbook.gr/?business_code=${codeInput.value.trim()}`, 0],
    ['Email', document.getElementById('signupEmail').value.trim(), 1],
    ['Ωράριο', hoursSummary(), 4],
    ['Υπηρεσίες', services, 5],
    ['Θέμα', selectedTheme().label, 3]
  ];
  list.replaceChildren();
  rows.forEach(([label, value, target]) => {
    const li = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = `${label}: ${value || '—'}`;
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Αλλαγή';
    edit.addEventListener('click', () => showStep(target));
    li.append(text, edit);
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
  colorEdit.addEventListener('click', () => showStep(3));
  colorItem.append(colorText, colorEdit);
  list.appendChild(colorItem);
}

function passwordPolicyError(password) {
  const value = String(password || '');
  if (value.length > 200) return 'Ο κωδικός είναι πολύ μεγάλος.';
  if (value.length < 10) return 'Ο κωδικός θέλει τουλάχιστον 10 χαρακτήρες.';
  if (!/\p{L}/u.test(value) || !/[0-9]/.test(value)) {
    return 'Ο κωδικός θέλει τουλάχιστον ένα γράμμα και έναν αριθμό.';
  }
  return '';
}

function validate(index) {
  if (index === 0) {
    if (!nameInput.value.trim()) return 'Γράψε το όνομα της επιχείρησης.';
    const code = codeInput.value.trim().toLowerCase();
    codeInput.value = code;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) || code.length < 2) {
      return 'Ο σύνδεσμος θέλει πεζά λατινικά, αριθμούς και παύλες, π.χ. studio-name.';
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
  if (index === 4) {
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
  if (index === 5 && !readServices().length) return 'Βάλε τουλάχιστον μία υπηρεσία.';
  return '';
}

function paintRules() {
  const code = codeInput.value.trim().toLowerCase();
  const codeRule = document.getElementById('signupCodeRule');
  const codeOk = code.length >= 2 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code);
  if (!code) {
    codeRule.textContent = 'Πεζά λατινικά, αριθμοί και παύλες. Από 2 χαρακτήρες, π.χ. nikos.';
    codeRule.className = 'wizard-rule';
  } else if (!codeOk) {
    codeRule.textContent = code.length < 2
      ? `Ο σύνδεσμος θέλει τουλάχιστον 2 χαρακτήρες. Τώρα έχει ${code.length}.`
      : 'Μόνο πεζά λατινικά, αριθμοί και παύλες. Τα ελληνικά και τα σύμβολα δεν περνάνε.';
    codeRule.className = 'wizard-rule is-bad';
  } else {
    codeRule.textContent = 'Ο σύνδεσμος είναι εντάξει.';
    codeRule.className = 'wizard-rule is-ok';
  }
  const pass = document.getElementById('signupPass').value;
  const pass2 = document.getElementById('signupPass2').value;
  const len = document.querySelector('#signupPassRules [data-rule="len"]');
  const mix = document.querySelector('#signupPassRules [data-rule="mix"]');
  const match = document.querySelector('#signupPassRules [data-rule="match"]');
  len.textContent = pass.length
    ? `Τουλάχιστον 10 χαρακτήρες (${pass.length}/10)`
    : 'Τουλάχιστον 10 χαρακτήρες';
  len.className = pass.length >= 10 ? 'is-ok' : (pass.length ? 'is-bad' : '');
  const hasMix = /\p{L}/u.test(pass) && /[0-9]/.test(pass);
  mix.className = hasMix ? 'is-ok' : (pass.length ? 'is-bad' : '');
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
  document.getElementById('wizardNext').hidden = last;
  document.getElementById('wizardCreate').hidden = !last;
  if (step === 3) paintPreview();
  if (step === 6) fillSummary();
  paintNext();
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
      if (index < step) showStep(index);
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
  row.innerHTML = '<input type="text" maxlength="80" placeholder="Όνομα" aria-label="Όνομα υπηρεσίας"><input type="number" min="15" max="480" value="60" aria-label="Διάρκεια λεπτά"><input type="number" min="0" step="0.5" placeholder="Τιμή €" aria-label="Τιμή"><button type="button" class="wizard-ghost">Αφαίρεση</button>';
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
      clientTheme = theme.id;
      colorInput.value = theme.brand;
      paintPreview();
    });
    box.appendChild(button);
  });
}

nameInput.addEventListener('input', () => {
  if (!codeEdited) codeInput.value = slugify(nameInput.value);
  if (step === 3) paintPreview();
});
codeInput.addEventListener('input', () => { codeEdited = true; });
colorInput.addEventListener('input', paintPreview);
document.getElementById('signupLogoUrl').addEventListener('input', paintPreview);

document.getElementById('signupLogo').addEventListener('change', () => {
  const file = document.getElementById('signupLogo').files && document.getElementById('signupLogo').files[0];
  logoDataUrl = '';
  if (!file) {
    paintPreview();
    return;
  }
  if (file.size > 1500000) {
    setStatus('Η εικόνα είναι μεγάλη. Μέχρι 1,5 MB.', 'err');
    document.getElementById('signupLogo').value = '';
    return;
  }
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    setStatus('Μόνο PNG, JPG ή WEBP.', 'err');
    document.getElementById('signupLogo').value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    logoDataUrl = String(reader.result || '');
    setStatus('');
    paintPreview();
  };
  reader.onerror = () => setStatus('Η εικόνα δεν διαβάστηκε.', 'err');
  reader.readAsDataURL(file);
});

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

document.getElementById('signupShowPass').addEventListener('click', () => {
  const show = document.getElementById('signupPass').type === 'password';
  document.getElementById('signupPass').type = show ? 'text' : 'password';
  document.getElementById('signupPass2').type = show ? 'text' : 'password';
  document.getElementById('signupShowPass').textContent = show ? 'Απόκρυψη κωδικού' : 'Εμφάνιση κωδικού';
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

document.getElementById('wizardBack').addEventListener('click', () => {
  if (step > 0) showStep(step - 1);
});
document.getElementById('wizardNext').addEventListener('click', () => {
  const problem = validate(step);
  if (problem) {
    setStatus(problem, 'err');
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
    if (!res.ok) throw new Error(data.error || 'Το προφίλ δεν δημιουργήθηκε.');
    document.getElementById('wizardLive').hidden = true;
    document.getElementById('wizardDone').hidden = false;
    const code = data.business_code || payload.business_code;
    try { localStorage.setItem('qb_welcome_due', code); } catch (err) {}
    document.getElementById('wizardDoneText').textContent = data.message || 'Στείλαμε σύνδεσμο στο email σου. Άνοιξέ τον για να ενεργοποιηθεί ο πίνακας.';
    const pending = data.pending_verification !== false;
    document.getElementById('wizardDoneKicker').textContent = pending ? 'Ένα βήμα ακόμα' : 'Έτοιμο';
    document.getElementById('wizardDoneTitle').textContent = pending ? 'Κοίτα το email σου' : 'Το προφίλ δημιουργήθηκε';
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
