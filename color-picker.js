/**
 * Εργαλείο χρώματος:
 * - Desktop / λεπτό pointer → native color picker (όπως στον υπολογιστή), live μέσω input.
 * - Κινητό / coarse → κάτω sheet H/S/L ώστε να φαίνεται ταυτόχρονα η προεπισκόπηση.
 */
(function () {
  const STYLE_ID = 'qb-color-style';
  const MOBILE = () => window.matchMedia('(max-width: 860px), (pointer: coarse)').matches;
  const PREFER_NATIVE = () => !MOBILE();

  const STYLE = `
.qb-color {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}
.qb-color-native {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  opacity: 0 !important;
  pointer-events: none !important;
  clip: rect(0 0 0 0) !important;
}
.qb-color-swatch {
  width: 2.75rem;
  height: 2.2rem;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, 0.18);
  border-radius: 0.65rem;
  box-shadow: inset 0 0 0 2px #fff;
  cursor: pointer;
  flex: none;
  appearance: none;
  -webkit-appearance: none;
}
.qb-color-swatch:focus-visible {
  outline: 2px solid #4f46e5;
  outline-offset: 2px;
}
.qb-color-sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 100000;
  padding: 0.85rem 1rem calc(0.95rem + env(safe-area-inset-bottom, 0px));
  border-radius: 1.15rem 1.15rem 0 0;
  background: #fff;
  color: #0f172a;
  box-shadow: 0 -12px 40px rgba(15, 23, 42, 0.22);
  font-family: inherit;
}
.qb-color-sheet[hidden] { display: none !important; }
.qb-color-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(15, 23, 42, 0.28);
  border: 0;
  padding: 0;
  margin: 0;
}
.qb-color-backdrop[hidden] { display: none !important; }
.qb-color-sheet-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
}
.qb-color-sheet-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 750;
  letter-spacing: -0.01em;
}
.qb-color-sheet-done {
  border: 0;
  background: #0f172a;
  color: #fff;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  padding: 0.45rem 0.85rem;
  border-radius: 999px;
  cursor: pointer;
}
.qb-color-row {
  display: grid;
  grid-template-columns: 4.6rem minmax(0, 1fr) 2.4rem;
  gap: 0.45rem;
  align-items: center;
  margin: 0 0 0.65rem;
}
.qb-color-row label {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 650;
  color: #475569;
}
.qb-color-row output {
  font-size: 0.75rem;
  font-weight: 650;
  color: #64748b;
  text-align: right;
}
.qb-color-row input[type="range"] {
  width: 100%;
  margin: 0;
  accent-color: #4f46e5;
}
.qb-color-hue {
  background: linear-gradient(90deg,
    #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
  border-radius: 999px;
  height: 0.55rem;
  -webkit-appearance: none;
  appearance: none;
}
.qb-color-hue::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #0f172a;
  box-shadow: 0 1px 4px rgba(0,0,0,.25);
}
.qb-color-preview {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-top: 0.35rem;
}
.qb-color-preview-swatch {
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 0.7rem;
  border: 1px solid rgba(15, 23, 42, 0.16);
  box-shadow: inset 0 0 0 2px #fff;
  flex: none;
}
.qb-color-preview code {
  font-size: 0.82rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #334155;
}
`;

  let sheet;
  let backdrop;
  let activeInput = null;
  let hueEl;
  let satEl;
  let lightEl;
  let titleEl;
  let previewSwatch;
  let previewHex;
  let hueOut;
  let satOut;
  let lightOut;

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

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l: l * 100 };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    if (s === 0) {
      const v = l * 255;
      return { r: v, g: v, b: v };
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hk = h / 360;
    const channel = (t) => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    return {
      r: channel(hk + 1 / 3) * 255,
      g: channel(hk) * 255,
      b: channel(hk - 1 / 3) * 255
    };
  }

  function normalizeHex(value) {
    const text = String(value || '').trim();
    return /^#[0-9a-fA-F]{6}$/i.test(text) ? text.toLowerCase() : '#4f46e5';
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
      clone.querySelectorAll('input,button,select,textarea').forEach((el) => el.remove());
      const text = clone.textContent.replace(/\s+/g, ' ').replace(/:$/, '').trim();
      if (text) return text;
    }
    return 'Χρώμα';
  }

  function syncSwatch(input) {
    const wrap = input.closest('.qb-color');
    const swatch = wrap && wrap.querySelector('.qb-color-swatch');
    if (swatch) swatch.style.background = normalizeHex(input.value);
  }

  function setInputValue(input, hex, eventName) {
    const next = normalizeHex(hex);
    if (input.value.toLowerCase() === next) {
      syncSwatch(input);
      return;
    }
    input.value = next;
    syncSwatch(input);
    input.dispatchEvent(new Event(eventName, { bubbles: true }));
  }

  function readSheetHsl() {
    return {
      h: Number(hueEl.value) || 0,
      s: Number(satEl.value) || 0,
      l: Number(lightEl.value) || 0
    };
  }

  function paintSheetFromInput(input) {
    const { r, g, b } = hexToRgb(input.value);
    const hsl = rgbToHsl(r, g, b);
    hueEl.value = String(Math.round(hsl.h));
    satEl.value = String(Math.round(hsl.s));
    lightEl.value = String(Math.round(hsl.l));
    updateSheetPreview();
  }

  function updateSheetPreview() {
    const { h, s, l } = readSheetHsl();
    const rgb = hslToRgb(h, s, l);
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    hueOut.textContent = `${Math.round(h)}°`;
    satOut.textContent = `${Math.round(s)}%`;
    lightOut.textContent = `${Math.round(l)}%`;
    previewSwatch.style.background = hex;
    previewHex.textContent = hex.toUpperCase();
    satEl.style.accentColor = hex;
    lightEl.style.accentColor = hex;
    if (activeInput) setInputValue(activeInput, hex, 'input');
  }

  function ensureSheet() {
    if (sheet) return;
    backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'qb-color-backdrop';
    backdrop.hidden = true;
    backdrop.setAttribute('aria-label', 'Κλείσιμο');
    backdrop.addEventListener('click', closeSheet);

    sheet = document.createElement('div');
    sheet.className = 'qb-color-sheet';
    sheet.hidden = true;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML = `
      <div class="qb-color-sheet-top">
        <p class="qb-color-sheet-title"></p>
        <button type="button" class="qb-color-sheet-done">Έτοιμο</button>
      </div>
      <div class="qb-color-row">
        <label for="qbColorHue">Απόχρωση</label>
        <input class="qb-color-hue" id="qbColorHue" type="range" min="0" max="360" step="1">
        <output></output>
      </div>
      <div class="qb-color-row">
        <label for="qbColorSat">Ένταση</label>
        <input id="qbColorSat" type="range" min="0" max="100" step="1">
        <output></output>
      </div>
      <div class="qb-color-row">
        <label for="qbColorLight">Φωτεινότητα</label>
        <input id="qbColorLight" type="range" min="0" max="100" step="1">
        <output></output>
      </div>
      <div class="qb-color-preview">
        <span class="qb-color-preview-swatch" aria-hidden="true"></span>
        <code></code>
      </div>
    `;
    titleEl = sheet.querySelector('.qb-color-sheet-title');
    hueEl = sheet.querySelector('#qbColorHue');
    satEl = sheet.querySelector('#qbColorSat');
    lightEl = sheet.querySelector('#qbColorLight');
    hueOut = sheet.querySelectorAll('output')[0];
    satOut = sheet.querySelectorAll('output')[1];
    lightOut = sheet.querySelectorAll('output')[2];
    previewSwatch = sheet.querySelector('.qb-color-preview-swatch');
    previewHex = sheet.querySelector('code');
    sheet.querySelector('.qb-color-sheet-done').addEventListener('click', () => {
      if (activeInput) setInputValue(activeInput, previewHex.textContent, 'change');
      closeSheet();
    });
    [hueEl, satEl, lightEl].forEach((el) => {
      el.addEventListener('input', updateSheetPreview);
    });
    document.body.append(backdrop, sheet);
  }

  function openSheet(input) {
    ensureStyle();
    ensureSheet();
    activeInput = input;
    titleEl.textContent = labelFor(input);
    paintSheetFromInput(input);
    backdrop.hidden = false;
    sheet.hidden = false;
  }

  function closeSheet() {
    if (activeInput) setInputValue(activeInput, previewHex ? previewHex.textContent : activeInput.value, 'change');
    activeInput = null;
    if (backdrop) backdrop.hidden = true;
    if (sheet) sheet.hidden = true;
  }

  function bindInput(input) {
    if (!input || input.dataset.qbColor === '1') return;
    if (input.type !== 'color') return;
    input.dataset.qbColor = '1';
    ensureStyle();

    const wrap = document.createElement('span');
    wrap.className = 'qb-color';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (descriptor && descriptor.set && descriptor.get) {
      Object.defineProperty(input, 'value', {
        configurable: true,
        enumerable: true,
        get() {
          return descriptor.get.call(this);
        },
        set(next) {
          descriptor.set.call(this, next);
          syncSwatch(this);
        }
      });
    }

    if (PREFER_NATIVE()) {
      // Desktop: κράτα το native picker ορατό/χρησιμοποιήσιμο · ζωντανό input για preview/QR.
      input.classList.remove('qb-color-native');
      input.style.width = '100%';
      input.style.minWidth = '2.75rem';
      input.style.height = '2.2rem';
      input.style.cursor = 'pointer';
      input.addEventListener('input', () => syncSwatch(input));
      input.addEventListener('change', () => syncSwatch(input));
      return;
    }

    input.classList.add('qb-color-native');
    input.tabIndex = -1;

    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'qb-color-swatch';
    swatch.setAttribute('aria-label', labelFor(input));
    swatch.style.background = normalizeHex(input.value);
    swatch.addEventListener('click', (event) => {
      event.preventDefault();
      openSheet(input);
    });
    wrap.appendChild(swatch);

    input.addEventListener('input', () => syncSwatch(input));
    input.addEventListener('change', () => syncSwatch(input));
  }

  function enhance(root) {
    const scope = root || document;
    scope.querySelectorAll('input[type="color"]').forEach(bindInput);
  }

  function boot() {
    enhance(document);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches && node.matches('input[type="color"]')) bindInput(node);
          if (node.querySelectorAll) node.querySelectorAll('input[type="color"]').forEach(bindInput);
        });
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && sheet && !sheet.hidden) closeSheet();
    });
  }

  window.qbEnhanceColors = enhance;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
