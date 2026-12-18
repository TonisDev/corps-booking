/**
 * Canva-style color picker:
 * κυκλικό swatch → panel με SV square, hue strip, hex, presets.
 * Live `input` events · `change` στο κλείσιμο.
 */
(function () {
  const STYLE_ID = 'qb-color-style';
  const PRESETS = [
    '#000000', '#ffffff', '#ef4444', '#f97316', '#eab308',
    '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7',
    '#ec4899', '#78716c', '#0f172a', '#4f46e5', '#db2777'
  ];

  const STYLE = `
.qb-color {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  vertical-align: middle;
  max-width: 100%;
}
.qb-color-native {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  opacity: 0 !important;
  pointer-events: none !important;
  clip: rect(0 0 0 0) !important;
  border: 0 !important;
  padding: 0 !important;
  margin: 0 !important;
}
.qb-color-swatch {
  box-sizing: border-box;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow:
    0 0 0 1px rgba(15, 23, 42, 0.18),
    0 1px 3px rgba(15, 23, 42, 0.12);
  cursor: pointer;
  flex: none;
  appearance: none;
  -webkit-appearance: none;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.qb-color-swatch:hover {
  transform: scale(1.06);
  box-shadow:
    0 0 0 1px rgba(15, 23, 42, 0.28),
    0 4px 12px rgba(15, 23, 42, 0.16);
}
.qb-color-swatch:focus-visible {
  outline: 2px solid #4f46e5;
  outline-offset: 3px;
}
.qb-color-swatch.is-open {
  box-shadow:
    0 0 0 2px #4f46e5,
    0 0 0 4px rgba(79, 70, 229, 0.25);
}
.qb-color-hexchip {
  box-sizing: border-box;
  flex: 1 1 auto;
  min-width: 4.75rem;
  max-width: 8rem;
  width: auto;
  height: 2rem;
  padding: 0 0.5rem;
  border: 1px solid #cbd5e1;
  border-radius: 0.5rem;
  background: #f8fafc;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: #334155;
  text-transform: uppercase;
}
.qb-color-hexchip:focus {
  outline: 2px solid #4f46e5;
  outline-offset: 1px;
  background: #fff;
  border-color: #a5b4fc;
}
html[data-theme="dark"] .qb-color-hexchip,
body[data-theme="dark"] .qb-color-hexchip {
  border-color: #475569;
  background: #0f172a;
  color: #e2e8f0;
}
.qb-color-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99998;
  background: rgba(15, 23, 42, 0.28);
  border: 0;
  padding: 0;
  margin: 0;
}
.qb-color-backdrop[hidden],
.qb-color-panel[hidden] { display: none !important; }
.qb-color-panel {
  position: fixed;
  z-index: 99999;
  width: min(17.5rem, calc(100vw - 1.5rem));
  padding: 0.85rem;
  border-radius: 1rem;
  background: #fff;
  color: #0f172a;
  box-shadow:
    0 18px 48px rgba(15, 23, 42, 0.22),
    0 0 0 1px rgba(15, 23, 42, 0.06);
  font-family: inherit;
}
.qb-color-panel.is-sheet {
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  top: auto !important;
  width: 100%;
  max-width: none;
  border-radius: 1.15rem 1.15rem 0 0;
  padding: 0.95rem 1rem calc(1rem + env(safe-area-inset-bottom, 0px));
  box-shadow: 0 -12px 40px rgba(15, 23, 42, 0.22);
}
.qb-color-panel-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.qb-color-panel-title {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 750;
  letter-spacing: -0.01em;
}
.qb-color-panel-done {
  border: 0;
  background: #0f172a;
  color: #fff;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 700;
  padding: 0.4rem 0.8rem;
  border-radius: 999px;
  cursor: pointer;
}
.qb-color-sv {
  position: relative;
  width: 100%;
  aspect-ratio: 1.15 / 1;
  border-radius: 0.75rem;
  overflow: hidden;
  cursor: crosshair;
  touch-action: none;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.08);
  background: #ff0000;
}
.qb-color-sv::before {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(to right, #fff, transparent);
  pointer-events: none;
}
.qb-color-sv::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, #000, transparent);
  pointer-events: none;
}
.qb-color-sv-cursor {
  position: absolute;
  width: 1rem;
  height: 1rem;
  margin: -0.5rem 0 0 -0.5rem;
  border-radius: 50%;
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.35), 0 2px 6px rgba(15, 23, 42, 0.25);
  pointer-events: none;
  z-index: 2;
}
.qb-color-hue-wrap {
  position: relative;
  margin: 0.85rem 0 0.75rem;
  height: 0.85rem;
  border-radius: 999px;
  background: linear-gradient(90deg,
    #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.08);
  cursor: pointer;
  touch-action: none;
}
.qb-color-hue-thumb {
  position: absolute;
  top: 50%;
  width: 1.15rem;
  height: 1.15rem;
  margin: -0.575rem 0 0 -0.575rem;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.35), 0 2px 6px rgba(15, 23, 42, 0.2);
  pointer-events: none;
}
.qb-color-hex-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-bottom: 0.75rem;
}
.qb-color-hex-preview {
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 50%;
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.16);
  flex: none;
}
.qb-color-hex-field {
  flex: 1;
  min-width: 0;
  height: 2.15rem;
  border: 1px solid #cbd5e1;
  border-radius: 0.55rem;
  padding: 0 0.65rem;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #0f172a;
  background: #f8fafc;
}
.qb-color-hex-field:focus {
  outline: 2px solid #4f46e5;
  outline-offset: 1px;
  background: #fff;
}
.qb-color-presets {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 0.4rem;
}
.qb-color-preset {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.16);
  padding: 0;
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
}
.qb-color-preset:hover { transform: scale(1.08); }
.qb-color-preset.is-on {
  box-shadow: 0 0 0 2px #4f46e5, 0 0 0 1px rgba(15, 23, 42, 0.12);
}
@media (max-width: 860px), (pointer: coarse) {
  .qb-color-presets { grid-template-columns: repeat(5, 1fr); gap: 0.5rem; }
}
html[data-theme="dark"] .qb-color-swatch,
body[data-theme="dark"] .qb-color-swatch {
  border-color: #1e293b;
  box-shadow: 0 0 0 1px rgba(248, 250, 252, 0.22), 0 1px 3px rgba(0, 0, 0, 0.35);
}
html[data-theme="dark"] .qb-color-hexchip,
body[data-theme="dark"] .qb-color-hexchip { color: #94a3b8; }
html[data-theme="dark"] .qb-color-panel,
body[data-theme="dark"] .qb-color-panel {
  background: #1e293b;
  color: #f8fafc;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(248, 250, 252, 0.08);
}
html[data-theme="dark"] .qb-color-panel-done,
body[data-theme="dark"] .qb-color-panel-done { background: #f8fafc; color: #0f172a; }
html[data-theme="dark"] .qb-color-hex-field,
body[data-theme="dark"] .qb-color-hex-field {
  border-color: #475569;
  background: #0f172a;
  color: #f8fafc;
}
html[data-theme="dark"] .qb-color-hex-preview,
html[data-theme="dark"] .qb-color-preset,
body[data-theme="dark"] .qb-color-hex-preview,
body[data-theme="dark"] .qb-color-preset {
  border-color: #1e293b;
  box-shadow: 0 0 0 1px rgba(248, 250, 252, 0.18);
}
`;

  let panel;
  let backdrop;
  let activeInput = null;
  let activeSwatch = null;
  let titleEl;
  let svEl;
  let svCursor;
  let hueWrap;
  let hueThumb;
  let hexPreview;
  let hexField;
  let presetsEl;
  let doneBtn;
  let hsv = { h: 0, s: 100, v: 100 };
  let dragging = null;
  let dragBaseline = null;
  let hexEditBaseline = null;
  /** Stack πάντα τελειώνει στο τρέχον committed χρώμα. */
  let undoStack = [];
  let redoStack = [];
  let historyLock = false;

  function mobileUi() {
    return window.matchMedia('(max-width: 860px), (pointer: coarse)').matches;
  }

  function resetHistory(seedHex) {
    undoStack = [normalizeHex(seedHex)];
    redoStack = [];
    dragBaseline = null;
    hexEditBaseline = null;
  }

  /** Νέο committed χρώμα (μετά drag / preset / hex commit). */
  function pushHistory(hex) {
    if (historyLock || !panel || panel.hidden) return;
    const next = normalizeHex(hex);
    if (undoStack[undoStack.length - 1] === next) return;
    undoStack.push(next);
    if (undoStack.length > 60) undoStack.shift();
    redoStack = [];
  }

  function applyHistoryHex(hex) {
    const target = normalizeHex(hex);
    historyLock = true;
    loadFromHex(target);
    // Σταθερό hex στο UI (αποφυγή HSV roundtrip drift στο stack).
    if (hexField) hexField.value = target.toUpperCase();
    if (hexPreview) hexPreview.style.background = target;
    if (activeInput) setInputValue(activeInput, target, 'input');
    historyLock = false;
  }

  function undoColor() {
    if (!panel || panel.hidden) return false;
    if (undoStack.length < 2) return false;
    const current = undoStack.pop();
    redoStack.push(current);
    const prev = undoStack[undoStack.length - 1];
    applyHistoryHex(prev);
    hexEditBaseline = prev;
    return true;
  }

  function redoColor() {
    if (!panel || panel.hidden) return false;
    if (!redoStack.length) return false;
    const next = redoStack.pop();
    undoStack.push(next);
    if (undoStack.length > 60) undoStack.shift();
    applyHistoryHex(next);
    hexEditBaseline = next;
    return true;
  }

  function isUndoKey(event) {
    return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.code === 'KeyZ';
  }

  function isRedoKey(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
    return event.code === 'KeyY' || (event.code === 'KeyZ' && event.shiftKey);
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    document.head.appendChild(style);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function hexToRgb(hex) {
    const raw = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(raw)) return { r: 79, g: 70, b: 229 };
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16)
    };
  }

  function rgbToHex(r, g, b) {
    return `#${[r, g, b].map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')).join('')}`;
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    const s = max === 0 ? 0 : d / max;
    return { h: h * 360, s: s * 100, v: max * 100 };
  }

  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360 / 60;
    s = clamp(s, 0, 100) / 100;
    v = clamp(v, 0, 100) / 100;
    const c = v * s;
    const x = c * (1 - Math.abs((h % 2) - 1));
    const m = v - c;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 1) { r = c; g = x; }
    else if (h < 2) { r = x; g = c; }
    else if (h < 3) { g = c; b = x; }
    else if (h < 4) { g = x; b = c; }
    else if (h < 5) { r = x; b = c; }
    else { r = c; b = x; }
    return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
  }

  /** Δέχεται #RGB, #RRGGBB, rgb()/rgba(), χωρίς #. */
  function parseColorCode(raw) {
    let text = String(raw || '').trim().replace(/^['"]|['"]$/g, '');
    if (!text) return null;
    if (/^#?[0-9a-fA-F]{3}$/.test(text)) {
      const h = text.replace('#', '');
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toLowerCase();
    }
    if (/^#?[0-9a-fA-F]{6}$/.test(text)) {
      return `#${text.replace('#', '')}`.toLowerCase();
    }
    const rgb = text.match(/^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)/i);
    if (rgb) {
      const ch = (v) => {
        if (String(v).endsWith('%')) return clamp(parseFloat(v) * 2.55, 0, 255);
        return clamp(parseFloat(v), 0, 255);
      };
      return rgbToHex(ch(rgb[1]), ch(rgb[2]), ch(rgb[3]));
    }
    return null;
  }

  function normalizeHex(value) {
    return parseColorCode(value) || '#4f46e5';
  }

  function applyParsedColor(targetInput, raw, eventName) {
    const hex = parseColorCode(raw);
    if (!hex) return false;
    if (panel && !panel.hidden && activeInput === targetInput) loadFromHex(hex);
    else setInputValue(targetInput, hex, eventName || 'change');
    return true;
  }

  function currentHex() {
    const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }

  function labelFor(input) {
    const aria = String(input.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    if (input.id) {
      const byId = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (byId) return byId.textContent.replace(/\s+/g, ' ').trim();
    }
    const parent = input.closest('label');
    if (parent) {
      const clone = parent.cloneNode(true);
      clone.querySelectorAll('input,button,select,textarea,.qb-color').forEach((el) => el.remove());
      const text = clone.textContent.replace(/\s+/g, ' ').replace(/:$/, '').trim();
      if (text) return text;
    }
    return 'Χρώμα';
  }

  function syncSwatch(input) {
    const wrap = input.closest('.qb-color');
    if (!wrap) return;
    const hex = normalizeHex(input.value);
    const swatch = wrap.querySelector('.qb-color-swatch');
    const chip = wrap.querySelector('.qb-color-hexchip');
    if (swatch) swatch.style.background = hex;
    if (chip && document.activeElement !== chip) chip.value = hex.toUpperCase();
  }

  function setInputValue(input, hex, eventName) {
    const next = normalizeHex(hex);
    if (input.value.toLowerCase() !== next) {
      input.value = next;
      input.dispatchEvent(new Event(eventName, { bubbles: true }));
    }
    syncSwatch(input);
  }

  function paintPanel() {
    const hex = currentHex();
    const hueRgb = hsvToRgb(hsv.h, 100, 100);
    const hueHex = rgbToHex(hueRgb.r, hueRgb.g, hueRgb.b);
    svEl.style.background = hueHex;
    svCursor.style.left = `${hsv.s}%`;
    svCursor.style.top = `${100 - hsv.v}%`;
    svCursor.style.background = hex;
    hueThumb.style.left = `${(hsv.h / 360) * 100}%`;
    hueThumb.style.background = hueHex;
    hexPreview.style.background = hex;
    if (document.activeElement !== hexField) hexField.value = hex.toUpperCase();
    presetsEl.querySelectorAll('.qb-color-preset').forEach((btn) => {
      btn.classList.toggle('is-on', normalizeHex(btn.dataset.hex) === hex);
    });
    if (activeInput) setInputValue(activeInput, hex, 'input');
  }

  function loadFromHex(hex) {
    const { r, g, b } = hexToRgb(hex);
    const next = rgbToHsv(r, g, b);
    hsv = { h: next.h, s: next.s, v: next.v };
    paintPanel();
  }

  function pointerRatio(el, clientX, clientY) {
    const rect = el.getBoundingClientRect();
    return {
      x: clamp((clientX - rect.left) / Math.max(rect.width, 1), 0, 1),
      y: clamp((clientY - rect.top) / Math.max(rect.height, 1), 0, 1)
    };
  }

  function onSvPointer(clientX, clientY) {
    const { x, y } = pointerRatio(svEl, clientX, clientY);
    hsv.s = x * 100;
    hsv.v = (1 - y) * 100;
    paintPanel();
  }

  function onHuePointer(clientX) {
    const { x } = pointerRatio(hueWrap, clientX, 0);
    hsv.h = x * 360;
    paintPanel();
  }

  function placePanel(anchor) {
    panel.classList.toggle('is-sheet', mobileUi());
    if (mobileUi()) {
      panel.style.left = '';
      panel.style.top = '';
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const pad = 10;
    const width = panel.offsetWidth || 280;
    const height = panel.offsetHeight || 360;
    let left = rect.left;
    let top = rect.bottom + 8;
    if (left + width > window.innerWidth - pad) left = window.innerWidth - width - pad;
    if (left < pad) left = pad;
    if (top + height > window.innerHeight - pad) top = Math.max(pad, rect.top - height - 8);
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
  }

  function ensurePanel() {
    if (panel) return;
    backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'qb-color-backdrop';
    backdrop.hidden = true;
    backdrop.setAttribute('aria-label', 'Κλείσιμο');
    backdrop.addEventListener('click', closePanel);

    panel = document.createElement('div');
    panel.className = 'qb-color-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.innerHTML = `
      <div class="qb-color-panel-top">
        <p class="qb-color-panel-title"></p>
        <button type="button" class="qb-color-panel-done">Έτοιμο</button>
      </div>
      <div class="qb-color-sv" tabindex="0" role="slider" aria-label="Απόχρωση και φωτεινότητα">
        <span class="qb-color-sv-cursor" aria-hidden="true"></span>
      </div>
      <div class="qb-color-hue-wrap" role="slider" aria-label="Χρώμα" tabindex="0">
        <span class="qb-color-hue-thumb" aria-hidden="true"></span>
      </div>
      <div class="qb-color-hex-row">
        <span class="qb-color-hex-preview" aria-hidden="true"></span>
        <input class="qb-color-hex-field" type="text" maxlength="32" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="#4F46E5" aria-label="Κωδικός χρώματος">
      </div>
      <div class="qb-color-presets"></div>
    `;
    titleEl = panel.querySelector('.qb-color-panel-title');
    svEl = panel.querySelector('.qb-color-sv');
    svCursor = panel.querySelector('.qb-color-sv-cursor');
    hueWrap = panel.querySelector('.qb-color-hue-wrap');
    hueThumb = panel.querySelector('.qb-color-hue-thumb');
    hexPreview = panel.querySelector('.qb-color-hex-preview');
    hexField = panel.querySelector('.qb-color-hex-field');
    presetsEl = panel.querySelector('.qb-color-presets');
    doneBtn = panel.querySelector('.qb-color-panel-done');

    PRESETS.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qb-color-preset';
      btn.dataset.hex = hex;
      btn.style.background = hex;
      btn.title = hex.toUpperCase();
      btn.setAttribute('aria-label', hex);
      btn.addEventListener('click', () => {
        const next = normalizeHex(hex);
        if (next === normalizeHex(undoStack[undoStack.length - 1] || currentHex())) return;
        loadFromHex(next);
        pushHistory(next);
      });
      presetsEl.appendChild(btn);
    });

    doneBtn.addEventListener('click', closePanel);

    const bindDrag = (el, kind) => {
      el.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        dragBaseline = normalizeHex(undoStack[undoStack.length - 1] || currentHex());
        dragging = kind;
        el.setPointerCapture?.(event.pointerId);
        if (kind === 'sv') onSvPointer(event.clientX, event.clientY);
        else onHuePointer(event.clientX);
      });
    };
    bindDrag(svEl, 'sv');
    bindDrag(hueWrap, 'hue');

    window.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      if (dragging === 'sv') onSvPointer(event.clientX, event.clientY);
      else onHuePointer(event.clientX);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = null;
      if (dragBaseline && dragBaseline !== currentHex()) {
        pushHistory(currentHex());
      }
      dragBaseline = null;
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    const commitHexField = () => {
      const parsed = parseColorCode(hexField.value) || currentHex();
      const baseline = hexEditBaseline || normalizeHex(undoStack[undoStack.length - 1] || currentHex());
      loadFromHex(parsed);
      hexField.value = normalizeHex(parsed).toUpperCase();
      if (normalizeHex(parsed) !== baseline) pushHistory(parsed);
      hexEditBaseline = normalizeHex(parsed);
    };
    hexField.addEventListener('focus', () => {
      hexEditBaseline = normalizeHex(undoStack[undoStack.length - 1] || currentHex());
    });
    hexField.addEventListener('input', () => {
      // Live preview χωρίς ιστορικό σε κάθε πλήκτρο — commit στο blur/Enter/paste.
      const parsed = parseColorCode(hexField.value);
      if (!parsed) return;
      historyLock = true;
      loadFromHex(parsed);
      historyLock = false;
    });
    hexField.addEventListener('change', commitHexField);
    hexField.addEventListener('blur', commitHexField);
    hexField.addEventListener('keydown', (event) => {
      if (isUndoKey(event)) {
        event.preventDefault();
        event.stopPropagation();
        undoColor();
        return;
      }
      if (isRedoKey(event)) {
        event.preventDefault();
        event.stopPropagation();
        redoColor();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        commitHexField();
        hexField.blur();
      }
    });
    hexField.addEventListener('paste', (event) => {
      const text = event.clipboardData?.getData('text') || '';
      const parsed = parseColorCode(text);
      if (!parsed) return;
      event.preventDefault();
      const baseline = hexEditBaseline || normalizeHex(undoStack[undoStack.length - 1] || currentHex());
      loadFromHex(parsed);
      hexField.value = normalizeHex(parsed).toUpperCase();
      if (normalizeHex(parsed) !== baseline) pushHistory(parsed);
      hexEditBaseline = normalizeHex(parsed);
    });

    document.body.append(backdrop, panel);
  }

  function openPanel(input, swatch, focusHex) {
    ensureStyle();
    ensurePanel();
    activeInput = input;
    activeSwatch = swatch;
    titleEl.textContent = labelFor(input);
    historyLock = true;
    loadFromHex(input.value);
    historyLock = false;
    resetHistory(currentHex());
    backdrop.hidden = false;
    panel.hidden = false;
    if (swatch) swatch.classList.add('is-open');
    placePanel(swatch || input);
    requestAnimationFrame(() => {
      placePanel(swatch || input);
      if (focusHex) {
        hexField.focus();
        hexField.select();
      }
    });
  }

  function closePanel() {
    if (activeInput) setInputValue(activeInput, currentHex(), 'change');
    if (activeSwatch) activeSwatch.classList.remove('is-open');
    activeInput = null;
    activeSwatch = null;
    dragging = null;
    dragBaseline = null;
    undoStack = [];
    redoStack = [];
    if (backdrop) backdrop.hidden = true;
    if (panel) panel.hidden = true;
  }

  function bindInput(input) {
    if (!input || input.dataset.qbColor === '1') return;
    if (input.type !== 'color') return;
    input.dataset.qbColor = '1';
    ensureStyle();

    const wrap = document.createElement('span');
    wrap.className = 'qb-color';
    if (input.classList.contains('logo-bg-swatch')) wrap.classList.add('qb-color--logo');
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    input.classList.add('qb-color-native');
    input.tabIndex = -1;

    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (descriptor && descriptor.set && descriptor.get) {
      Object.defineProperty(input, 'value', {
        configurable: true,
        enumerable: true,
        get() { return descriptor.get.call(this); },
        set(next) {
          descriptor.set.call(this, next);
          syncSwatch(this);
        }
      });
    }

    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'qb-color-swatch';
    swatch.setAttribute('aria-label', labelFor(input));
    swatch.style.background = normalizeHex(input.value);
    swatch.tabIndex = 0;
    swatch.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (panel && !panel.hidden && activeInput === input) {
        closePanel();
        return;
      }
      openPanel(input, swatch, true);
    });
    wrap.appendChild(swatch);

    const chip = document.createElement('input');
    chip.type = 'text';
    chip.className = 'qb-color-hexchip';
    chip.value = normalizeHex(input.value).toUpperCase();
    chip.maxLength = 32;
    chip.spellcheck = false;
    chip.autocomplete = 'off';
    chip.setAttribute('autocapitalize', 'off');
    chip.setAttribute('aria-label', `${labelFor(input)} · κωδικός`);
    chip.placeholder = '#HEX';
    const commitChip = () => {
      if (!applyParsedColor(input, chip.value, 'change')) {
        chip.value = normalizeHex(input.value).toUpperCase();
      } else {
        chip.value = normalizeHex(input.value).toUpperCase();
      }
    };
    chip.addEventListener('input', () => {
      applyParsedColor(input, chip.value, 'input');
    });
    chip.addEventListener('change', commitChip);
    chip.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        commitChip();
        chip.blur();
      }
    });
    chip.addEventListener('paste', (event) => {
      const text = event.clipboardData?.getData('text') || '';
      const parsed = parseColorCode(text);
      if (!parsed) return;
      event.preventDefault();
      applyParsedColor(input, parsed, 'change');
      chip.value = parsed.toUpperCase();
    });
    chip.addEventListener('focus', () => chip.select());
    wrap.appendChild(chip);

    // Paste πάνω στο swatch (χωρίς να ανοίξει panel)
    swatch.addEventListener('paste', (event) => {
      const text = event.clipboardData?.getData('text') || '';
      if (applyParsedColor(input, text, 'change')) event.preventDefault();
    });

    input.addEventListener('input', () => syncSwatch(input));
    input.addEventListener('change', () => syncSwatch(input));
  }

  function enhance(root) {
    (root || document).querySelectorAll('input[type="color"]').forEach(bindInput);
  }

  function boot() {
    enhance(document);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches?.('input[type="color"]')) bindInput(node);
          node.querySelectorAll?.('input[type="color"]').forEach(bindInput);
        });
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('keydown', (event) => {
      if (!panel || panel.hidden) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closePanel();
        return;
      }
      if (isUndoKey(event)) {
        event.preventDefault();
        event.stopPropagation();
        undoColor();
        return;
      }
      if (isRedoKey(event)) {
        event.preventDefault();
        event.stopPropagation();
        redoColor();
      }
    }, true);
    window.addEventListener('resize', () => {
      if (panel && !panel.hidden && activeSwatch) placePanel(activeSwatch);
    });
  }

  window.qbEnhanceColors = enhance;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
