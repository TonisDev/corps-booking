        // [SECTION: JS-SETUP]
        const API_BASE_URL = "https://corporate-bookings.tonisdevv.workers.dev";
        const CLIENT_THEMES = ['light', 'dark', 'warm', 'ocean', 'blush', 'medical', 'botanical', 'terracotta', 'lavender', 'noir', 'midnight', 'ember', 'custom'];
        const DARK_CLIENT_THEMES = ['dark', 'noir', 'midnight', 'ember'];
        const THEME_TONE_DEFAULT = { bg: '#eef1f6', card: '#ffffff', text: '#1e293b', muted: '#64748b', field: '#f1f5f9', border: '#e2e8f0' };
        const urlParams = new URLSearchParams(window.location.search);
        const queryPolluted = ['business_code', 'demo', 'embed', 'hold', 'apt', 't', 'rebook', 'date', 'mode'].some((name) => urlParams.getAll(name).length > 1);
        const demoMode = !queryPolluted && urlParams.get('demo') === '1' && !urlParams.get('business_code');
        const business_code = queryPolluted || demoMode ? null : urlParams.get('business_code');
        const DEMO_SHOP = {
            name: 'Barber Shop Νίκος',
            client_theme: 'warm',
            brand_color: '#c2410c',
            booking_subtitle: 'Διάλεξε υπηρεσία και ώρα. Το κατάστημα εγκρίνει το αίτημα.',
            intake_mode: 'request',
            work_days: [1, 2, 3, 4, 5, 6],
            working_hours: [{ start: '09:00', end: '20:00' }],
            services: [
                { name: 'Κούρεμα', duration: 30, price: 15 },
                { name: 'Κούρεμα + περιποίηση', duration: 45, price: 22 },
                { name: 'Fade', duration: 40, price: 18 }
            ],
            form_fields: { phone: true, email: false, instagram: false, notes: true },
            address: 'Ερμού 12, Αθήνα',
            phone: '210 000 0000',
            buffer_minutes: 0,
            questions_enabled: false,
            waitlist_enabled: 0,
            success_message: 'Σε πραγματικό κατάστημα αυτό το αίτημα θα έφτανε για έγκριση. Εδώ δεν καταχωρήθηκε τίποτα.'
        };

        if (!business_code && !demoMode && urlParams.get('embed') !== '1') {
            fetch(`${API_BASE_URL}/api/landing/visit`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: location.pathname || '/',
                    referrer: document.referrer || ''
                }),
                keepalive: true
            }).catch(() => {});
        }

        function shopVisitorId() {
            const key = 'qb_form_visitor';
            try {
                let id = localStorage.getItem(key) || '';
                if (!/^[a-f0-9]{24}$/.test(id)) {
                    const bytes = new Uint8Array(12);
                    crypto.getRandomValues(bytes);
                    id = [...bytes].map((part) => part.toString(16).padStart(2, '0')).join('');
                    localStorage.setItem(key, id);
                }
                return id;
            } catch (err) {
                return '';
            }
        }

        if (business_code && !/form-preview/i.test(location.pathname || '')) {
            fetch(`${API_BASE_URL}/api/${encodeURIComponent(business_code)}/visit`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    visitor: shopVisitorId(),
                    path: location.pathname || '/',
                    referrer: document.referrer || ''
                }),
                keepalive: true
            }).catch(() => {});
        }

        function parseOptionalPrice(raw) {
            if (raw === null || raw === undefined || String(raw).trim() === '') return null;
            const n = Number(String(raw).trim().replace(',', '.'));
            if (!Number.isFinite(n) || n < 0 || n > 10000) return null;
            return Math.round(n * 100) / 100;
        }

        function formatServiceLabel(service) {
            const duration = service.duration || 60;
            const price = parseOptionalPrice(service && service.price);
            if (price === null) return `${service.name} (${duration} min)`;
            return `${service.name} (${duration} min · ${price}€)`;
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
                } catch (e) {}
            }
            return text;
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
            return inkOn(fg, mixHex(fg, bg, 0.16));
        }

        function inkOn(brand, surface) {
            const bg = hexChannels(surface) ? surface : '#ffffff';
            const fg = hexChannels(brand) ? brand : '#4f46e5';
            if (contrastRatio(fg, bg) >= 3) return fg;
            return contrastRatio('#ffffff', bg) >= contrastRatio('#111827', bg) ? '#ffffff' : '#111827';
        }

        function cssHex(name) {
            const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
            if (/^#[0-9a-fA-F]{6}$/i.test(value)) return value;
            const rgb = value.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
            if (!rgb) return '';
            const part = (n) => Number(n).toString(16).padStart(2, '0');
            return `#${part(rgb[1])}${part(rgb[2])}${part(rgb[3])}`;
        }

        function themePalette(value) {
            const colors = { ...THEME_TONE_DEFAULT };
            const raw = value && typeof value === 'object' ? value : {};
            Object.keys(THEME_TONE_DEFAULT).forEach((key) => {
                const color = String(raw[key] || '').trim();
                if (/^#[0-9a-fA-F]{6}$/.test(color)) colors[key] = color;
            });
            return colors;
        }

        function applyClientTheme(theme, palette) {
            const next = CLIENT_THEMES.includes(theme) ? theme : 'light';
            document.documentElement.setAttribute('data-theme', next);
            document.body.setAttribute('data-theme', next);
            const toneVars = ['--bg-color', '--bg-accent', '--card-bg', '--text-color', '--text-muted', '--border-color', '--field-bg', '--field-border', '--card-shadow', '--ask-bg', '--ask-fg'];
            toneVars.forEach((name) => {
                document.documentElement.style.removeProperty(name);
                document.body.style.removeProperty(name);
            });
            document.documentElement.removeAttribute('data-scheme');
            document.body.removeAttribute('data-scheme');
            if (next !== 'custom') {
                document.documentElement.style.colorScheme = DARK_CLIENT_THEMES.includes(next) ? 'dark' : 'light';
                return;
            }
            const colors = themePalette(palette);
            const dark = brandInk(colors.text) === '#111827';
            const vars = {
                '--bg-color': colors.bg,
                '--bg-accent': colors.border,
                '--card-bg': colors.card,
                '--text-color': colors.text,
                '--text-muted': colors.muted,
                '--border-color': colors.border,
                '--field-bg': colors.field,
                '--field-border': colors.border,
                '--card-shadow': dark
                    ? '0 0 0 1px rgba(255, 255, 255, 0.08), 0 24px 48px rgba(0, 0, 0, 0.4)'
                    : '0 0 0 1px rgba(15, 23, 42, 0.08), 0 24px 48px rgba(15, 23, 42, 0.08)'
            };
            Object.entries(vars).forEach(([name, value]) => {
                document.documentElement.style.setProperty(name, value);
                document.body.style.setProperty(name, value);
            });
            document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
            document.documentElement.setAttribute('data-scheme', dark ? 'dark' : 'light');
            document.body.setAttribute('data-scheme', dark ? 'dark' : 'light');
        }

        const dateInput = document.getElementById('date');
        const timeHourSelect = document.getElementById('timeHour');
        const timeMinuteSelect = document.getElementById('timeMinute');
        const serviceSelect = document.getElementById('service');
        const bookingForm = document.getElementById('bookingForm');
        const responseContainer = document.getElementById('responseContainer');
        const responseMessage = document.getElementById('responseMessage');
        const gcalBtn = document.getElementById('gcalBtn');
        const slotHint = document.getElementById('slotHint');
        const initialLoader = document.getElementById('initialLoader');
        const businessHeader = document.getElementById('businessHeader');

        let businessData = null;
        let availableSlots = [];
        let programSlots = [];
        let takenSlots = [];
        let waitlistMode = false;
        let notifyTakenTime = '';

        function isRequestMode() {
            return businessData && businessData.intake_mode === 'request';
        }

        // [SECTION: JS-WAITLIST]
        function waitlistAllowed() {
            return Boolean(businessData && Number(businessData.waitlist_enabled) === 1);
        }

        function hideWaitlistBox() {
            waitlistMode = false;
            notifyTakenTime = '';
            const box = document.getElementById('waitlistBox');
            const wrap = document.getElementById('timePickerWrap');
            if (box) box.classList.add('hidden');
            if (wrap) wrap.style.display = '';
            document.getElementById('timeLabel').style.display = '';
            document.getElementById('whenSplit')?.classList.remove('is-waitlist');
        }

        function showWaitlistCta(dateStr) {
            waitlistMode = true;
            resetTimePickers('—');
            const wrap = document.getElementById('timePickerWrap');
            if (wrap) wrap.style.display = 'none';
            document.getElementById('timeLabel').style.display = 'none';
            document.getElementById('whenSplit')?.classList.add('is-waitlist');
            const box = document.getElementById('waitlistBox');
            document.getElementById('waitlistCopy').textContent =
                'Ουπς, φαίνεται ότι όλες οι ώρες είναι κατειλημμένες.';
            document.getElementById('waitlistAsk').textContent =
                'Θέλετε να είστε ο πρώτος που θα ενημερωθεί εάν υπάρξει ακύρωση;';
            box.classList.remove('hidden');
            slotHint.textContent = 'Δεν χρειάζεται να επιλέξετε ώρα. Πατήστε το κουμπί από κάτω.';
            slotHint.className = 'field-help field-help-wait';
            document.getElementById('submitBtnText').textContent = 'Ναι, ενημερώστε με';
        }

        function publicExtraLabels(raw) {
            if (raw && Array.isArray(raw.extras)) {
                return raw.extras.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 3);
            }
            const instagram = !(raw && (raw.instagram === false || raw.instagram === 0));
            const named = raw && Object.prototype.hasOwnProperty.call(raw, 'extra_label');
            const extraLabel = named
                ? String(raw.extra_label || '').trim()
                : (instagram ? 'Instagram' : '');
            return instagram && extraLabel ? [extraLabel] : [];
        }

        function applyPublicFormFields(raw) {
            const fields = {
                phone: raw && raw.phone !== false && raw.phone !== 0,
                email: raw && raw.email !== false && raw.email !== 0,
                notes: !(raw && (raw.notes === false || raw.notes === 0))
            };
            if (!raw) {
                fields.phone = true;
                fields.email = true;
            }
            const extras = publicExtraLabels(raw);
            const setWrap = (wrapId, inputId, labelId, label, on) => {
                const wrap = document.getElementById(wrapId);
                const input = document.getElementById(inputId);
                const labelEl = labelId ? document.getElementById(labelId) : null;
                if (labelEl && label) labelEl.textContent = label;
                if (wrap) wrap.style.display = on ? '' : 'none';
                if (input) {
                    input.required = false;
                    if (!on) input.value = '';
                }
            };
            setWrap('wrapPhone', 'phone', '', '', fields.phone);
            const phoneInput = document.getElementById('phone');
            if (phoneInput) phoneInput.required = fields.phone;
            setWrap('wrapEmail', 'email', '', '', fields.email);
            const emailInput = document.getElementById('email');
            if (emailInput) emailInput.required = fields.email;
            setWrap('wrapInstagram', 'instagram', 'extraFieldLabel', extras[0] || '', Boolean(extras[0]));
            setWrap('wrapExtra2', 'extra2', 'extraFieldLabel2', extras[1] || '', Boolean(extras[1]));
            setWrap('wrapExtra3', 'extra3', 'extraFieldLabel3', extras[2] || '', Boolean(extras[2]));
            setWrap('wrapNotes', 'notes', '', '', fields.notes);
        }

        function isoDate(date) {
            const y = date.getFullYear();
            const m = String(date.getMonth() + 1).padStart(2, '0');
            const d = String(date.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
        }

        function isShopClosedOn(dateOrStr) {
            const dateStr = typeof dateOrStr === 'string' ? dateOrStr : isoDate(dateOrStr);
            return getShiftsForDate(dateStr).length === 0;
        }

        function openShopInfo() {
            const modal = document.getElementById('shopInfoModal');
            const box = document.getElementById('clientQr');
            modal.classList.remove('hidden');
            document.body.classList.add('shop-info-open');
            if (box.dataset.ready === '1') return;
            if (typeof QRCode === 'undefined') {
                box.textContent = 'QR μη διαθέσιμο';
                box.dataset.ready = '1';
                return;
            }
            box.innerHTML = '';
            new QRCode(box, {
                text: window.location.href,
                width: 148,
                height: 148,
                correctLevel: QRCode.CorrectLevel.M
            });
            box.dataset.ready = '1';
        }

        function closeShopInfo() {
            document.getElementById('shopInfoModal').classList.add('hidden');
            document.body.classList.remove('shop-info-open');
        }

        async function shareBookingPage() {
            const name = (document.getElementById('businessName')?.textContent || '').trim() || 'Ραντεβού';
            const url = window.location.href.split('#')[0];
            const note = document.getElementById('sharePageNote');
            if (navigator.share) {
                try {
                    await navigator.share({ title: name, text: `Κλείσε ραντεβού στο ${name}`, url });
                    return;
                } catch (err) {
                    if (err && err.name === 'AbortError') return;
                }
            }
            try {
                await navigator.clipboard.writeText(url);
                if (note) note.textContent = 'Ο σύνδεσμος αντιγράφηκε.';
            } catch (err) {
                window.prompt('Αντιγραφή συνδέσμου:', url);
            }
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeShopInfo();
        });

        function slotBlockedByRanges(start, end, ranges, allowMinutes) {
            return (ranges || []).some((range) => {
                const overlap = Math.min(end, range.end) - Math.max(start, range.start);
                if (overlap <= 0) return false;
                if (range.hard || !(allowMinutes > 0)) return true;
                return overlap > allowMinutes;
            });
        }

        function collectSchedule(dateStr, occupied, duration, bufferMinutes) {
            const shifts = getShiftsForDate(dateStr);
            const ranges = (occupied || []).map((occ) => ({
                start: timeToMinutes(occ.start_time),
                end: timeToMinutes(occ.end_time),
                hard: occ.status === 'BLOCKED'
            }));
            const program = [];
            const free = [];
            const taken = [];
            const step = 30;
            shifts.forEach((shift) => {
                const alignedStart = Math.ceil(shift.start / step) * step;
                for (let mins = alignedStart; mins + duration <= shift.end; mins += step) {
                    const label = minutesToTime(mins);
                    const blocked = slotBlockedByRanges(mins, mins + duration + (bufferMinutes || 0), ranges, 0);
                    program.push(label);
                    (blocked ? taken : free).push(label);
                }
            });
            return {
                program: [...new Set(program)].sort(),
                free: [...new Set(free)].sort(),
                taken: [...new Set(taken)].sort()
            };
        }

        function showSchedule(dateStr, occupied, duration, bufferMinutes, hint) {
            hideWaitlistBox();
            const schedule = collectSchedule(dateStr, occupied, duration, bufferMinutes);
            programSlots = schedule.program;
            takenSlots = schedule.taken;
            availableSlots = schedule.free;
            if (!programSlots.length) {
                const closed = getShiftsForDate(dateStr).length === 0;
                resetTimePickers(closed ? 'Κλειστό' : '—');
                if (!closed && waitlistAllowed()) {
                    showWaitlistCta(dateStr);
                    return;
                }
                slotHint.textContent = closed
                    ? 'Η επιχείρηση είναι κλειστή αυτή την ημέρα.'
                    : 'Οι ώρες είναι κλειστές ή δεν χωράει η υπηρεσία.';
                slotHint.className = 'field-help field-help-wait';
                return;
            }
            fillHourOptions(programSlots);
            const windows = getShiftsForDate(dateStr).map((shift) => `${minutesToTime(shift.start)}–${minutesToTime(shift.end)}`);
            slotHint.textContent = windows.length ? `Ωράριο: ${windows.join(', ')}. ${hint}` : hint;
            slotHint.className = 'field-help';
            if (isRequestMode()) {
                document.getElementById('timeLabel').textContent = 'Προτιμώμενη ώρα *';
                document.getElementById('submitBtnText').textContent = 'Αίτημα ραντεβού';
            }
        }

        function fillHourOptions(slots) {
            const hours = [...new Set(slots.map((slot) => slot.slice(0, 2)))];
            timeHourSelect.innerHTML = '<option value="">Ώρα</option>';
            hours.forEach((hour) => timeHourSelect.appendChild(new Option(hour, hour)));
            timeHourSelect.disabled = false;
            timeHourSelect.classList.remove('bg-gray-50');
            refreshMinuteOptions();
        }

        function selectedTimeValue() {
            if (!timeHourSelect.value || !timeMinuteSelect.value) return '';
            return `${timeHourSelect.value}:${timeMinuteSelect.value}`;
        }

        function resetTimePickers(hourLabel = 'Ώρα') {
            notifyTakenTime = '';
            programSlots = [];
            takenSlots = [];
            timeHourSelect.replaceChildren();
            const hourPlaceholder = document.createElement('option');
            hourPlaceholder.value = '';
            hourPlaceholder.textContent = String(hourLabel || 'Ώρα').replace(/[<>"']/g, '').slice(0, 40);
            timeHourSelect.appendChild(hourPlaceholder);
            timeHourSelect.disabled = true;
            timeHourSelect.classList.add('bg-gray-50');
            timeMinuteSelect.innerHTML = '<option value="">--</option><option value="00">00</option><option value="30">30</option>';
            timeMinuteSelect.value = '';
            timeMinuteSelect.disabled = true;
            timeMinuteSelect.classList.add('bg-gray-50');
            availableSlots = [];
            closeTimeRollers();
            paintTime();
        }

        // [SECTION: JS-TIME] — ένα ορατό πεδίο· τα #timeHour/#timeMinute μένουν κρυφά για την τιμή
        const timeBtn = document.getElementById('timeDropdownBtn');
        const timePanel = document.getElementById('timeRollers');

        function closeTimeRollers() {
            timePanel.classList.add('hidden');
            timeBtn.classList.remove('is-open');
        }

        function hourIsTaken(hour) {
            const mins = programSlots.filter((slot) => slot.startsWith(`${hour}:`));
            return mins.length > 0 && mins.every((slot) => takenSlots.includes(slot));
        }

        function paintTime() {
            const hours = [...timeHourSelect.options].filter((o) => o.value).map((o) => o.value);
            const mins = [...timeMinuteSelect.options].filter((o) => o.value).map((o) => o.value);
            const hour = timeHourSelect.value;
            const item = (on, key, val, taken) => {
                if (!/^\d{2}$/.test(String(val || ''))) return '';
                return `<button type="button" class="time-item${on && !taken ? ' is-on' : ''}${taken ? ' is-taken' : ''}" data-${key}="${val}">${val}</button>`;
            };
            document.getElementById('timeHourCol').innerHTML = hours.map((h) => item(timeHourSelect.value === h, 'h', h, hourIsTaken(h))).join('') || '—';
            document.getElementById('timeMinuteCol').innerHTML = mins.map((m) => item(timeMinuteSelect.value === m, 'm', m, takenSlots.includes(`${hour}:${m}`))).join('') || '—';
            timeBtn.disabled = timeHourSelect.disabled;
            const first = timeHourSelect.options[0];
            const browsingTakenHour = timeHourSelect.value && hourIsTaken(timeHourSelect.value);
            timeBtn.textContent = notifyTakenTime
                || selectedTimeValue()
                || (timeHourSelect.disabled && first && first.textContent !== 'Ώρα' && first.textContent)
                || (!browsingTakenHour && timeHourSelect.value ? `${timeHourSelect.value}:—` : 'Επιλέξτε ώρα');
            if (!timePanel.classList.contains('hidden')) {
                timePanel.querySelector('.is-on')?.scrollIntoView({ block: 'nearest' });
            }
        }

        function refreshMinuteOptions() {
            const hour = timeHourSelect.value;
            const source = programSlots.length ? programSlots : availableSlots;
            const minutes = hour
                ? source.filter((s) => s.startsWith(`${hour}:`)).map((s) => s.slice(3))
                : [...new Set(source.map((s) => s.slice(3)))];
            timeMinuteSelect.innerHTML = '<option value="">--</option>';
            ['00', '30'].forEach((min) => {
                if (minutes.includes(min)) timeMinuteSelect.appendChild(new Option(min, min));
            });
            timeMinuteSelect.disabled = !hour || timeMinuteSelect.options.length < 2;
            paintTime();
        }
        let availabilityRequestId = 0; // αγνοεί αργοπορημένη /availability αν άλλαξε μέρα/υπηρεσία

        const timeToMinutes = (timeStr) => {
            const match = String(timeStr || '').match(/(\d{1,2}):(\d{2})/);
            if (!match) return NaN;
            return Number(match[1]) * 60 + Number(match[2]);
        };

        const minutesToTime = (totalMins) => {
            const h = Math.floor(totalMins / 60).toString().padStart(2, '0');
            const m = (totalMins % 60).toString().padStart(2, '0');
            return `${h}:${m}`;
        };

        // Ωράριο ημέρας σε λεπτά, ή [] αν η μέρα είναι κλειστή.
        function shiftsForWeekday(workingHours, dayOfWeek) {
            const fallback = [{ start: '09:00', end: '21:00' }];
            if (Array.isArray(workingHours) && workingHours.length > 0) return workingHours;
            if (workingHours && typeof workingHours === 'object') {
                const key = String(dayOfWeek);
                const list = workingHours[key] || (workingHours.by_day && workingHours.by_day[key]);
                if (Array.isArray(list) && list.length > 0) return list;
                if (Array.isArray(workingHours.shared) && workingHours.shared.length > 0) return workingHours.shared;
                return [];
            }
            return fallback;
        }

        function getShiftsForDate(dateStr) {
            const workDays = (businessData && businessData.work_days && businessData.work_days.length > 0)
                ? businessData.work_days
                : [1, 2, 3, 4, 5];

            const [y, m, d] = dateStr.split('-').map(Number);
            const dayOfWeek = new Date(y, m - 1, d).getDay();

            if (!workDays.map(Number).includes(dayOfWeek)) return [];

            return shiftsForWeekday(businessData && businessData.working_hours, dayOfWeek).map(sh => ({
                start: timeToMinutes(sh.start),
                end: timeToMinutes(sh.end)
            })).filter((shift) => Number.isFinite(shift.start) && Number.isFinite(shift.end) && shift.end > shift.start)
              .sort((a, b) => a.start - b.start);
        }

        function paymentsAvailable() {
            return !!(businessData && businessData.client_hold_enabled && businessData.connect_ready
                && (businessData.pay_online_enabled !== false || businessData.pay_shop_enabled !== false));
        }

        function cancelHoursOfShop() {
            const hoursRaw = Number(businessData && businessData.cancel_hours);
            return Number.isFinite(hoursRaw) ? Math.min(168, Math.max(0, Math.floor(hoursRaw))) : 24;
        }

        function cancelUntilPhrase(hours) {
            if (hours === 0) return 'μέχρι την έναρξη';
            if (hours === 1) return 'έως 1 ώρα πριν';
            return `έως ${hours} ώρες πριν`;
        }

        function lateCancelPhrase(hours) {
            if (hours === 0) return 'μετά την έναρξη';
            if (hours === 1) return 'λιγότερο από 1 ώρα πριν';
            return `λιγότερο από ${hours} ώρες πριν`;
        }

        function renderBookingPolicyNote() {
            const el = document.getElementById('bookingPolicyNote');
            if (!el || !businessData) return;
            const hours = cancelHoursOfShop();
            const until = cancelUntilPhrase(hours);
            const late = lateCancelPhrase(hours);
            const holdOn = !!(businessData.client_hold_enabled && businessData.connect_ready
                && businessData.pay_shop_enabled !== false);
            const onlineOn = !!(businessData.client_hold_enabled && businessData.connect_ready
                && businessData.pay_online_enabled !== false);
            if (demoMode) {
                el.hidden = true;
                el.textContent = '';
                return;
            }
            el.hidden = false;
            if (holdOn) {
                el.textContent = `Επιτρέπεται ακύρωση online ${until}. Η εγγύηση δεν επιστρέφεται αν ακυρώσετε ${late} ή αν δεν εμφανιστείτε χωρίς ενημέρωση. Αν προσέλθετε κανονικά, η εγγύηση αποδεσμεύεται και πληρώνετε ολόκληρο το ποσό στο κατάστημα.`;
            } else if (onlineOn) {
                el.textContent = `Επιτρέπεται ακύρωση online ${until}. Το ποσό δεν επιστρέφεται αν ακυρώσετε ${late}.`;
            } else {
                el.textContent = `Επιτρέπεται ακύρωση online ${until}. Για αλλαγή ώρας επικοινωνήστε με το κατάστημα.`;
            }
        }

        function selectedServicePrice() {
            const name = serviceSelect.value;
            const service = (businessData.services || []).find((s) => s.name === name);
            return parseOptionalPrice(service && service.price);
        }

        function needsPaymentChoice() {
            return paymentsAvailable() && !waitlistMode && selectedServicePrice() !== null;
        }

        function closePayModal() {
            document.getElementById('payModal')?.classList.add('hidden');
        }

        function openPayModal() {
            const onlineOn = businessData.pay_online_enabled !== false;
            const shopOn = businessData.pay_shop_enabled !== false;
            const price = selectedServicePrice();
            const mode = businessData.deposit_mode === 'fixed' ? 'fixed' : 'percent';
            const pct = Number(businessData.deposit_percent) || 50;
            const fixed = Number(businessData.deposit_fixed_euros);
            const fixedEuros = Number.isFinite(fixed) && fixed > 0 ? fixed : 1;
            let holdNum = null;
            if (price !== null) {
                holdNum = mode === 'fixed'
                    ? Math.min(price, Math.max(0.5, fixedEuros))
                    : (price * pct / 100);
            }
            const hold = holdNum !== null ? holdNum.toFixed(2) : '';
            const euros = price !== null ? Number(price).toFixed(2) : '';
            document.getElementById('paySubtitle').textContent = euros
                ? `Υπηρεσία ${euros}€`
                : '';
            const onlineBtn = document.getElementById('payOptOnline');
            const shopBtn = document.getElementById('payOptShop');
            onlineBtn.hidden = !onlineOn;
            shopBtn.hidden = !shopOn;
            const hours = cancelHoursOfShop();
            const until = cancelUntilPhrase(hours);
            const late = lateCancelPhrase(hours);
            document.getElementById('payOptOnlineTitle').textContent = `Πληρωμή online · ${euros}€`;
            document.getElementById('payOptOnlineDesc').textContent =
                `Χρεώνεται τώρα ολόκληρο το ποσό. Ακύρωση online ${until}: επιστροφή. Αν ακυρώσετε ${late}, το ποσό δεν επιστρέφεται.`;
            document.getElementById('payOptShopTitle').textContent = `Πληρωμή στο κατάστημα · εγγύηση ${hold}€`;
            const how = mode === 'fixed'
                ? `σταθερό ποσό ${hold}€`
                : `${hold}€ (${pct}% της τιμής)`;
            const holdDays = Number(businessData.hold_days_before);
            const days = Number.isFinite(holdDays) ? Math.min(14, Math.max(0, Math.floor(holdDays))) : 2;
            const holdWhen = days === 0
                ? 'αμέσως μετά την κράτηση'
                : days === 1
                    ? '1 ημέρα πριν το ραντεβού'
                    : `${days} ημέρες πριν το ραντεβού`;
            const holdTiming = days === 0
                ? `Η δέσμευση γίνεται ${holdWhen}.`
                : `Η δέσμευση γίνεται ${holdWhen}, ώστε τα χρήματα να μην μείνουν δεμένα στην κάρτα σας νωρίτερα. Μέχρι τότε αποθηκεύεται μόνο η κάρτα.`;
            document.getElementById('payOptShopDesc').textContent =
                `Δεν χρεώνεστε σήμερα (${how}). ${holdTiming} Αν προσέλθετε κανονικά, η εγγύηση αποδεσμεύεται και πληρώνετε ολόκληρο το ποσό στο κατάστημα. Η εγγύηση δεν επιστρέφεται αν ακυρώσετε ${late} ή αν δεν εμφανιστείτε χωρίς ενημέρωση.`;
            const policy = document.getElementById('payPolicy');
            if (policy) {
                policy.textContent = shopOn
                    ? `Πριν βάλετε την κάρτα: η εγγύηση είναι για ασφάλεια και φερεγγυότητα. Αν προσέλθετε κανονικά, αποδεσμεύεται και πληρώνετε ολόκληρο το ποσό στο κατάστημα. Αν την ώρα της δέσμευσης η κάρτα δεν έχει το ποσό, το ραντεβού γίνεται εκκρεμές (αδυναμία εγγύησης) και ενημερώνεστε και οι δύο. Το όριο ακύρωσης (${until}) το ορίζει το κατάστημα. Ισχύουν οι όροι χρήσης.`
                    : `Πριν βάλετε την κάρτα: ακύρωση online ${until}. Αν ακυρώσετε ${late}, το ποσό δεν επιστρέφεται. Ισχύουν οι όροι χρήσης.`;
            }
            document.getElementById('payModal').classList.remove('hidden');
        }

        function extraBookingValue(inputId, index) {
            const labels = publicExtraLabels((businessData && businessData.form_fields) || null);
            if (!labels[index]) return '';
            const input = document.getElementById(inputId);
            return input ? input.value.trim() : '';
        }

        function buildBookingPayload(payMode) {
            const selectedOption = serviceSelect.options[serviceSelect.selectedIndex];
            const duration = parseInt(selectedOption.getAttribute('data-duration')) || 60;
            const fields = (businessData && businessData.form_fields) || {};
            const notesVal = fields.notes === false ? '' : (document.getElementById('notes').value || '').trim();
            const waitlistNote = notifyTakenTime
                ? `Ειδοποίηση αν ακυρωθεί η ${notifyTakenTime}`
                : 'Λίστα αναμονής — χωρίς συγκεκριμένη ώρα';
            const queued = waitlistMode || !!notifyTakenTime;
            return {
                name: document.getElementById('name').value.trim(),
                phone: fields.phone === false ? '' : document.getElementById('phone').value.trim(),
                email: fields.email === false ? '' : document.getElementById('email').value.trim(),
                instagram: extraBookingValue('instagram', 0),
                extra_2: extraBookingValue('extra2', 1),
                extra_3: extraBookingValue('extra3', 2),
                service_name: serviceSelect.value,
                duration,
                date: dateInput.value,
                time: notifyTakenTime || (waitlistMode ? '' : selectedTimeValue()),
                notes: queued
                    ? (notesVal && !notesVal.includes(waitlistNote) ? `${notesVal}\n${waitlistNote}` : (notesVal || waitlistNote))
                    : notesVal,
                waitlist: queued,
                pay_mode: payMode || '',
                rebook: !queued && /^[a-f0-9]{32}$/.test(urlParams.get('rebook') || '') ? urlParams.get('rebook') : ''
            };
        }

        async function sendBooking(payload) {
            const submitBtn = document.getElementById('submitBtn');
            const submitBtnText = document.getElementById('submitBtnText');
            const submitSpinner = document.getElementById('submitSpinner');
            submitBtn.disabled = true;
            submitBtnText.textContent = 'Αποστολή...';
            submitSpinner.classList.remove('hidden');
            responseContainer.classList.add('hidden');
            responseContainer.closest('.booking-card')?.classList.remove('is-answered');
            gcalBtn.classList.add('hidden');
            try {
                if (demoMode) {
                    const embedded = urlParams.get('embed') === '1' && window.parent !== window;
                    if (embedded) {
                        window.parent.postMessage({
                            type: 'quickbook-demo-book',
                            name: payload.name,
                            service: payload.service_name,
                            date: payload.date,
                            time: payload.time
                        }, location.origin);
                    }
                    addDemoRequest(payload);
                    bookingForm.reset();
                    resetTimePickers();
                    hideWaitlistBox();
                    slotHint.textContent = 'Επιλέξτε μέρα και ώρα. Θα ενημερωθείτε σύντομα για την έγκριση του ραντεβού σας.';
                    slotHint.className = 'field-help';
                    fp.clear();
                    showSuccessDialog('Το αίτημα φάνηκε στον πίνακα δίπλα. Σε πραγματικό κατάστημα θα ερχόταν για έγκριση.', '');
                    return;
                }
                const res = await fetch(`${API_BASE_URL}/api/${business_code}/bookings`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.checkout_url) {
                    window.location.href = data.checkout_url;
                    return;
                }
                if (res.ok) {
                    const successText = data.message || businessData?.success_message || 'Η κράτηση ολοκληρώθηκε επιτυχώς!';
                    let calendarUrl = '';
                    if (data.status !== 'WAITLIST' && !isRequestMode()) {
                        calendarUrl = generateGoogleCalendarUrl(payload.service_name, payload.date, payload.time, payload.duration);
                    }
                    bookingForm.reset();
                    resetTimePickers();
                    hideWaitlistBox();
                    slotHint.textContent = isRequestMode()
                        ? 'Επιλέξτε μέρα και ώρα. Θα ενημερωθείτε σύντομα για την έγκριση του ραντεβού σας.'
                        : 'Επιλέξτε ώρα και μετά 00 ή 30, μόνο από τις διαθέσιμες.';
                    slotHint.className = 'field-help';
                    document.getElementById('submitBtnText').textContent = isRequestMode() ? 'Αίτημα ραντεβού' : 'Υποβολή Αιτήματος Κράτησης';
                    fp.clear();
                    responseContainer.classList.add('hidden');
                    gcalBtn.classList.add('hidden');
                    showSuccessDialog(successText, calendarUrl);
                } else {
                    responseMessage.className = 'text-red-600';
                    responseMessage.textContent = data.error || 'Προέκυψε σφάλμα.';
                    revealBookingResponse();
                }
            } catch (err) {
                responseMessage.className = 'text-red-600';
                responseMessage.textContent = 'Σφάλμα σύνδεσης με τον διακομιστή.';
                revealBookingResponse();
            } finally {
                submitBtn.disabled = false;
                submitSpinner.classList.add('hidden');
                submitBtnText.textContent = waitlistMode
                    ? 'Ναι, ενημερώστε με'
                    : (isRequestMode() ? 'Αίτημα ραντεβού' : 'Υποβολή Αιτήματος Κράτησης');
            }
        }

        // [SECTION: JS-INIT] — GET /info, εμφάνιση επιχείρησης, ημερολόγιο
        function handleHoldReturn() {
            if (queryPolluted) return;
            const hold = urlParams.get('hold');
            const apt = urlParams.get('apt');
            const token = urlParams.get('t') || '';
            if (!hold) return;
            urlParams.delete('hold');
            urlParams.delete('apt');
            urlParams.delete('mode');
            urlParams.delete('rebook');
            urlParams.delete('t');
            const query = urlParams.toString();
            history.replaceState({}, '', `${location.pathname}${query ? `?${query}` : ''}`);
            if (hold === 'cancel' && apt && business_code) {
                fetch(`${API_BASE_URL}/api/${business_code}/bookings/abandon`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: apt, token })
                }).then((res) => res.json()).then((data) => {
                    if (data && data.removed) showSuccessDialog('Η εγγύηση ακυρώθηκε. Δεν κρατήθηκε κάρτα.');
                }).catch(() => {});
                return;
            }
            if (hold === 'ok') {
                showSuccessDialog('Επέστρεψες από την πληρωμή. Αν ολοκληρώθηκε, η επιβεβαίωση έρχεται στο email.');
            }
        }

        function demoOccupied() {
            return [
                { start_time: '11:00', end_time: '11:45', status: 'BOOKED' },
                { start_time: '17:00', end_time: '17:30', status: 'BOOKED' }
            ];
        }

        const demoRows = [
            { id: 'a', when: 'Δευ 5 Οκτ', time: '09:00', name: 'Μάκης', service: 'Κούρεμα', status: 'ok' },
            { id: 'b', when: 'Τρι 6 Οκτ', time: '11:00', name: 'Αντώνης', service: 'Fade', status: 'ok' },
            { id: 'c', when: 'Τετ 7 Οκτ', time: '15:00', name: 'Πέτρος', service: 'Κούρεμα', status: 'move' },
            { id: 'd', when: 'Τετ 7 Οκτ', time: '17:00', name: 'Γιώργος', service: 'Κούρεμα', status: 'wait' }
        ];
        const demoStatusLabel = { ok: 'Κλεισμένο', wait: 'Εκκρεμεί', move: 'Αλλαγή ώρας', no: 'Απορρίφθηκε' };

        function demoWhen(iso) {
            const parts = String(iso || '').split('-').map(Number);
            if (parts.length !== 3 || parts.some((n) => !n)) return iso || '';
            return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('el-GR', {
                weekday: 'short', day: 'numeric', month: 'short'
            });
        }

        function renderDemoDesk() {
            const list = document.getElementById('demoDeskList');
            if (!list) return;
            list.innerHTML = '';
            demoRows.forEach((row) => {
                const item = document.createElement('li');
                item.className = 'demo-row' + (row.fresh ? ' is-new' : '');
                const top = document.createElement('div');
                top.className = 'demo-row-top';
                const name = document.createElement('b');
                name.textContent = row.name;
                const when = document.createElement('span');
                when.textContent = `${row.when} · ${row.time}`;
                top.append(name, when);
                const service = document.createElement('p');
                service.textContent = row.service;
                const chip = document.createElement('span');
                chip.className = `demo-chip is-${row.status}`;
                chip.textContent = demoStatusLabel[row.status] || row.status;
                item.append(top, service, chip);
                if (row.status === 'wait' || row.status === 'move') {
                    const actions = document.createElement('div');
                    actions.className = 'demo-row-actions';
                    const approve = document.createElement('button');
                    approve.type = 'button';
                    approve.className = 'is-yes';
                    approve.textContent = 'Έγκριση';
                    approve.addEventListener('click', () => {
                        row.status = 'ok';
                        row.fresh = false;
                        renderDemoDesk();
                    });
                    const reject = document.createElement('button');
                    reject.type = 'button';
                    reject.className = 'is-no';
                    reject.textContent = 'Απόρριψη';
                    reject.addEventListener('click', () => {
                        row.status = 'no';
                        row.fresh = false;
                        renderDemoDesk();
                    });
                    actions.append(approve);
                    if (row.status === 'wait') {
                        const move = document.createElement('button');
                        move.type = 'button';
                        move.textContent = 'Αλλαγή ώρας';
                        move.addEventListener('click', () => {
                            row.picking = !row.picking;
                            renderDemoDesk();
                        });
                        actions.append(move);
                    }
                    actions.append(reject);
                    item.append(actions);
                    if (row.picking) {
                        const picker = document.createElement('div');
                        picker.className = 'demo-move';
                        const select = document.createElement('select');
                        select.setAttribute('aria-label', 'Νέα ώρα');
                        ['09:00', '10:00', '11:00', '12:00', '13:00', '15:00', '16:00', '18:00', '19:00'].forEach((time) => {
                            select.append(new Option(time, time));
                        });
                        select.value = row.time;
                        select.addEventListener('change', () => {
                            row.time = select.value;
                            row.status = 'move';
                            row.picking = false;
                            row.fresh = false;
                            renderDemoDesk();
                        });
                        picker.append(select);
                        item.append(picker);
                    }
                }
                list.append(item);
            });
        }

        function showDemoPane(pane) {
            document.documentElement.dataset.demoPane = pane;
            document.querySelectorAll('.demo-tab').forEach((button) => {
                button.classList.toggle('is-on', button.dataset.pane === pane);
            });
        }

        function addDemoRequest(payload) {
            demoRows.unshift({
                id: 'n' + Date.now(),
                when: demoWhen(payload.date),
                time: payload.time,
                name: payload.name,
                service: payload.service_name,
                status: 'wait',
                fresh: true
            });
            renderDemoDesk();
            if (window.matchMedia('(max-width: 800px)').matches) showDemoPane('desk');
        }

        function initDemoDesk() {
            renderDemoDesk();
            document.querySelectorAll('.demo-tab').forEach((button) => {
                button.addEventListener('click', () => showDemoPane(button.dataset.pane));
            });
        }

        function initHomeShow() {
            const root = document.querySelector('.home-show');
            const stage = root && root.querySelector('.home-show-stage');
            const reel = root && root.querySelector('.home-show-reel');
            if (!root || !stage || !reel) return;
            const caption = root.querySelector('.home-show-caption');
            const dots = [...root.querySelectorAll('.home-show-dots button')];
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const slides = [
                {
                    src: 'landing/slide-form.png?v=20261204a',
                    alt: 'Η φόρμα του πελάτη, συμπληρωμένη για αίτημα ραντεβού',
                    caption: 'Ο πελάτης στέλνει την κράτηση από τον σύνδεσμό σου.',
                    w: 496,
                    h: 637,
                    maxW: 520,
                    maxH: 560
                },
                {
                    src: 'landing/slide-approve.png?v=20261204a',
                    alt: 'Ο διαχειριστής εγκρίνει το αίτημα',
                    caption: 'Εσύ το εγκρίνεις, το απορρίπτεις ή αλλάζεις ώρα.',
                    w: 680,
                    h: 590,
                    maxW: 500,
                    maxH: 440
                },
                {
                    src: 'landing/slide-calendar.png?v=20261204a',
                    alt: 'Το εβδομαδιαίο πρόγραμμα του καταστήματος',
                    caption: 'Και το βλέπεις στο πρόγραμμα.',
                    w: 678,
                    h: 482,
                    maxW: 600,
                    maxH: 420
                }
            ];
            let index = 0;
            let timer = 0;
            let current = reel.querySelector('img');
            let animating = false;

            const fit = (slide) => {
                const maxW = Math.min(slide.maxW, Math.max(220, stage.clientWidth || root.clientWidth));
                const maxH = Math.max(220, Math.min(slide.maxH, Math.round(window.innerHeight * 0.5)));
                const scale = Math.min(maxW / slide.w, maxH / slide.h);
                return { w: Math.round(slide.w * scale), h: Math.round(slide.h * scale) };
            };
            const place = (img, slide) => {
                const box = fit(slide);
                img.style.width = `${box.w}px`;
                img.style.height = `${box.h}px`;
                return box;
            };
            const applySize = (slide, img) => {
                const box = place(img || current, slide);
                stage.style.height = `${box.h}px`;
                stage.style.setProperty('--slide-shift', `${Math.round(Math.max(box.w, stage.clientWidth || box.w) * 0.72)}px`);
                return box;
            };
            const paintChrome = () => {
                const slide = slides[index];
                caption.textContent = slide.caption;
                dots.forEach((dot, i) => {
                    const on = i === index;
                    dot.classList.toggle('is-on', on);
                    if (on) dot.setAttribute('aria-current', 'true');
                    else dot.removeAttribute('aria-current');
                });
            };
            const show = (next, dir) => {
                const n = (next + slides.length) % slides.length;
                if (n === index && current) return;
                if (animating) return;
                const slide = slides[n];
                const direction = dir || 1;
                if (!current || reduce) {
                    if (!current) {
                        current = document.createElement('img');
                        reel.appendChild(current);
                    }
                    current.src = slide.src;
                    current.alt = slide.alt;
                    current.className = 'is-on';
                    applySize(slide, current);
                    index = n;
                    paintChrome();
                    return;
                }
                animating = true;
                const incoming = document.createElement('img');
                incoming.src = slide.src;
                incoming.alt = slide.alt;
                applySize(slide, incoming);
                incoming.className = direction > 0 ? 'is-enter-next' : 'is-enter-prev';
                current.className = direction > 0 ? 'is-leave-next' : 'is-leave-prev';
                reel.appendChild(incoming);
                const outgoing = current;
                current = incoming;
                index = n;
                paintChrome();
                let finished = false;
                const done = () => {
                    if (finished) return;
                    finished = true;
                    outgoing.remove();
                    incoming.className = 'is-on';
                    animating = false;
                };
                outgoing.addEventListener('animationend', done, { once: true });
                window.setTimeout(done, 720);
            };
            const start = () => {
                window.clearInterval(timer);
                timer = window.setInterval(() => show(index + 1, 1), 5000);
            };
            root.querySelectorAll('.home-show-nav').forEach((button) => {
                button.addEventListener('click', () => {
                    const dir = Number(button.dataset.dir || 1);
                    show(index + dir, dir);
                    start();
                });
            });
            dots.forEach((dot, i) => {
                dot.addEventListener('click', () => {
                    if (i === index) return;
                    show(i, i > index ? 1 : -1);
                    start();
                });
            });
            root.addEventListener('mouseenter', () => window.clearInterval(timer));
            root.addEventListener('mouseleave', start);
            window.addEventListener('resize', () => applySize(slides[index]));
            if (current) current.className = 'is-on';
            applySize(slides[0]);
            paintChrome();
            start();
        }

        async function initPage() {
            initHomeShow();
            if (queryPolluted) {
                const el = document.getElementById('responseMessage');
                if (el) {
                    el.textContent = 'Ο σύνδεσμος δεν είναι έγκυρος.';
                    el.className = 'text-red-600';
                }
                document.getElementById('initialLoader')?.classList.add('hidden');
                return;
            }
            if (!business_code && !demoMode) return;
            if (!demoMode) handleHoldReturn();

            try {
                let payload;
                if (demoMode) {
                    payload = DEMO_SHOP;
                    document.getElementById('demoBanner')?.classList.remove('hidden');
                } else {
                    const res = await fetch(`${API_BASE_URL}/api/${business_code}/info`, { cache: 'no-store' });
                    payload = {};
                    try { payload = await res.json(); } catch (e) {}
                    if (!res.ok) {
                        throw new Error(payload.error || 'Η επιχείρηση δεν βρέθηκε.');
                    }
                }

                businessData = payload;

                applyClientTheme(businessData.client_theme || 'light', businessData.theme_colors);

                if (/^#[0-9a-fA-F]{6}$/.test(String(businessData.brand_color || ''))) {
                    const ink = brandInk(businessData.brand_color);
                    const field = cssHex('--field-bg') || '#f1f5f9';
                    const card = cssHex('--card-bg') || '#ffffff';
                    document.documentElement.style.setProperty('--brand-color', businessData.brand_color);
                    document.body.style.setProperty('--brand-color', businessData.brand_color);
                    document.documentElement.style.setProperty('--on-brand', ink);
                    document.body.style.setProperty('--on-brand', ink);
                    document.documentElement.style.setProperty('--brand-mark', brandMark(businessData.brand_color, field));
                    document.body.style.setProperty('--brand-mark', brandMark(businessData.brand_color, field));
                    document.documentElement.style.setProperty('--brand-link', inkOn(businessData.brand_color, card));
                    document.body.style.setProperty('--brand-link', inkOn(businessData.brand_color, card));
                }
                document.getElementById('businessName').textContent = businessData.name;
                document.getElementById('pageTitle').textContent = `Κράτηση Ραντεβού | ${businessData.name}`;
                const businessLogo = document.getElementById('businessLogo');
                const logoUrl = displayLogoUrl(businessData.logo_url);
                businessLogo.referrerPolicy = 'no-referrer';
                businessLogo.onerror = () => {
                    businessLogo.onerror = null;
                    businessLogo.src = 'logos/quickbook_cropped.png';
                    document.getElementById('businessLogoBtn')?.classList.add('is-fallback');
                };
                businessLogo.src = logoUrl || 'logos/quickbook_cropped.png';
                businessLogo.alt = `Λογότυπο ${businessData.name}`;
                const logoBg = /^#[0-9a-fA-F]{6}$/.test(String(businessData.logo_bg || '')) ? businessData.logo_bg : '';
                businessLogo.classList.toggle('has-logo-bg', !!logoBg);
                businessLogo.style.backgroundColor = logoBg;
                const logoBtn = document.getElementById('businessLogoBtn');
                if (logoBtn) logoBtn.classList.toggle('is-fallback', !logoUrl);
                document.getElementById('businessSubtitle').textContent =
                    businessData.booking_subtitle || 'Κλείστε το ραντεβού σας εύκολα και γρήγορα';
                const welcomeText = document.getElementById('welcomeText');
                if (businessData.welcome_text) {
                    welcomeText.textContent = businessData.welcome_text;
                    welcomeText.classList.remove('hidden');
                } else {
                    welcomeText.classList.add('hidden');
                }
                renderBookingPolicyNote();

                document.getElementById('shopInfoTitle').textContent = businessData.name || 'Πληροφορίες';
                if (businessData.address) {
                    const addrLink = document.getElementById('businessAddress');
                    addrLink.textContent = businessData.address;
                    addrLink.href = `https://maps.google.com/?q=${encodeURIComponent(businessData.address)}`;
                    document.getElementById('shopInfoAddressRow').classList.remove('hidden');
                }
                if (businessData.phone) {
                    const phoneLink = document.getElementById('businessPhone');
                    phoneLink.textContent = businessData.phone;
                    phoneLink.href = `tel:${businessData.phone}`;
                    document.getElementById('shopInfoPhoneRow').classList.remove('hidden');
                }

                fp.set('disableMobile', true);
                fp.set('disable', [(date) => isShopClosedOn(date)]);
                const fields = { ...(businessData.form_fields || {}) };
                if (paymentsAvailable()) fields.email = true;
                applyPublicFormFields(fields);

                businessHeader.classList.remove('hidden');

                (businessData.services || []).forEach(s => {
                    const opt = document.createElement('option');
                    opt.value = s.name;
                    opt.setAttribute('data-duration', s.duration || 60);
                    opt.textContent = formatServiceLabel(s);
                    serviceSelect.appendChild(opt);
                });
                syncServicePicker();
                const askBtn = document.getElementById('askShopBtn');
                if (askBtn && businessData.questions_enabled) askBtn.classList.remove('hidden');

                initialLoader.classList.add('hidden');
                bookingForm.classList.remove('hidden');
                if (demoMode) initDemoDesk();

                if (isRequestMode()) {
                    document.getElementById('timeLabel').textContent = 'Προτιμώμενη ώρα *';
                    slotHint.textContent = 'Επιλέξτε μέρα και ώρα. Θα ενημερωθείτε σύντομα για την έγκριση του ραντεβού σας.';
                    document.getElementById('submitBtnText').textContent = 'Αίτημα ραντεβού';
                    if (!businessData.booking_subtitle) {
                        document.getElementById('businessSubtitle').textContent = 'Στείλτε αίτημα ραντεβού για μέρα και ώρα';
                    }
                }
                const presetDate = urlParams.get('date');
                if (presetDate && /^\d{4}-\d{2}-\d{2}$/.test(presetDate) && !isShopClosedOn(presetDate)) {
                    fp.setDate(presetDate, true);
                }

            } catch (err) {
                initialLoader.classList.add('hidden');
                const errorEl = document.getElementById('loadingError');
                errorEl.textContent = err.message || 'Η επιχείρηση δεν βρέθηκε ή υπάρχει πρόβλημα σύνδεσης.';
                errorEl.classList.remove('hidden');
            }
        }

        const fp = flatpickr(dateInput, {
            locale: 'gr',
            dateFormat: 'Y-m-d',
            minDate: 'today',
            disableMobile: true,
            disable: [(date) => businessData ? isShopClosedOn(date) : false],
            onChange: function (selectedDates, dateStr) {
                if (!dateStr) return;
                if (isShopClosedOn(dateStr)) {
                    dateInput.value = '';
                    fp.clear();
                    resetTimePickers('Κλειστό');
                    slotHint.textContent = 'Η επιχείρηση είναι κλειστή αυτή την ημέρα.';
                    slotHint.className = 'field-help field-help-wait';
                    return;
                }
                if (serviceSelect.value) {
                    fetchAvailableSlots(dateStr);
                }
            }
        });

        serviceSelect.addEventListener('change', () => {
            syncServicePicker();
            if (dateInput.value) {
                fetchAvailableSlots(dateInput.value);
            }
        });
        bookingForm.addEventListener('reset', () => {
            window.setTimeout(syncServicePicker, 0);
        });
        serviceSelect.addEventListener('invalid', (event) => {
            if (!window.matchMedia('(max-width: 640px)').matches) return;
            event.preventDefault();
            setServiceMenu(true);
        });

        const servicePickerBtn = document.getElementById('servicePickerBtn');
        const servicePickerList = document.getElementById('servicePickerList');

        function serviceMenuOpen() {
            return servicePickerList && !servicePickerList.classList.contains('hidden');
        }

        function setServiceMenu(open) {
            if (!servicePickerList || !servicePickerBtn) return;
            servicePickerList.classList.toggle('hidden', !open);
            servicePickerBtn.classList.toggle('is-open', open);
            servicePickerBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
            document.documentElement.classList.toggle('service-menu-open', open);
            if (open) {
                const roomBelow = window.innerHeight - servicePickerBtn.getBoundingClientRect().bottom;
                servicePickerList.classList.toggle('is-up', roomBelow < 220);
                servicePickerList.classList.toggle('can-scroll', servicePickerList.scrollHeight > servicePickerList.clientHeight + 2);
            }
        }

        function syncServicePicker() {
            if (!servicePickerBtn || !servicePickerList) return;
            const chosen = serviceSelect.selectedOptions[0];
            servicePickerBtn.textContent = chosen && chosen.value ? chosen.textContent : 'Επιλέξτε υπηρεσία';
            servicePickerList.innerHTML = '';
            [...serviceSelect.options].forEach((option) => {
                if (!option.value) return;
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'service-picker-item' + (option.selected ? ' is-on' : '');
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', option.selected ? 'true' : 'false');
                item.textContent = option.textContent;
                item.addEventListener('click', () => {
                    serviceSelect.value = option.value;
                    serviceSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    setServiceMenu(false);
                });
                servicePickerList.appendChild(item);
            });
        }

        servicePickerBtn?.addEventListener('click', (event) => {
            event.stopPropagation();
            if (!window.matchMedia('(max-width: 640px)').matches) return;
            setServiceMenu(!serviceMenuOpen());
        });
        servicePickerList?.addEventListener('click', (event) => event.stopPropagation());
        servicePickerList?.addEventListener('touchmove', (event) => {
            if (!servicePickerList.classList.contains('can-scroll')) event.preventDefault();
        }, { passive: false });
        document.addEventListener('click', () => {
            if (serviceMenuOpen()) setServiceMenu(false);
        });

        timeHourSelect.addEventListener('change', refreshMinuteOptions);
        document.getElementById('timePickerWrap').addEventListener('click', (event) => {
            event.stopPropagation();
            if (timeBtn.contains(event.target)) {
                if (timeHourSelect.disabled) return;
                timePanel.classList.toggle('hidden');
                timeBtn.classList.toggle('is-open', !timePanel.classList.contains('hidden'));
                paintTime();
                const hourCol = document.getElementById('timeHourCol');
                if (hourCol) hourCol.scrollTop = 0;
                return;
            }
            const hour = event.target.getAttribute('data-h');
            const min = event.target.getAttribute('data-m');
            if (hour) {
                if (notifyTakenTime && !notifyTakenTime.startsWith(`${hour}:`)) {
                    notifyTakenTime = '';
                    waitlistMode = false;
                }
                timeHourSelect.value = hour;
                refreshMinuteOptions();
            }
            if (min) {
                const full = `${timeHourSelect.value}:${min}`;
                if (takenSlots.includes(full)) {
                    openTakenDialog(full);
                    return;
                }
                notifyTakenTime = '';
                waitlistMode = false;
                timeMinuteSelect.value = min;
                timeMinuteSelect.disabled = false;
                if (timeHourSelect.value) closeTimeRollers();
                paintTime();
                document.getElementById('submitBtnText').textContent = isRequestMode()
                    ? 'Αίτημα ραντεβού'
                    : 'Υποβολή Αιτήματος Κράτησης';
            }
        });
        document.addEventListener('click', closeTimeRollers);
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                closeTimeRollers();
                closeTakenDialog();
            }
        });
        paintTime();

        function openTakenDialog(time) {
            const modal = document.getElementById('takenModal');
            const ask = document.getElementById('takenAsk');
            const yes = document.getElementById('takenYes');
            if (!modal) return;
            modal.dataset.time = time;
            if (ask) {
                ask.textContent = waitlistAllowed()
                    ? 'Η ώρα είναι δεσμευμένη. Θα θέλατε να ενημερωθείτε σε περίπτωση ακύρωσης;'
                    : 'Η ώρα είναι δεσμευμένη.';
            }
            if (yes) yes.hidden = !waitlistAllowed();
            modal.classList.remove('hidden');
            closeTimeRollers();
        }

        function closeTakenDialog() {
            document.getElementById('takenModal')?.classList.add('hidden');
        }

        function acceptTakenNotify() {
            const time = document.getElementById('takenModal')?.dataset.time || '';
            if (!time || !waitlistAllowed()) {
                closeTakenDialog();
                return;
            }
            notifyTakenTime = time;
            waitlistMode = true;
            closeTakenDialog();
            closeTimeRollers();
            paintTime();
            document.getElementById('submitBtnText').textContent = 'Ναι, ενημερώστε με';
            slotHint.textContent = `Θα ενημερωθείτε αν ακυρωθεί η ${time}. Συμπληρώστε τα στοιχεία και πατήστε αποστολή.`;
            slotHint.className = 'field-help field-help-wait';
            if (bookingForm.reportValidity()) bookingForm.requestSubmit();
        }

        // [SECTION: JS-SLOTS] — GET /availability, κλασικά slots (όχι request mode)
        async function fetchAvailableSlots(dateStr) {
            const requestId = ++availabilityRequestId;
            waitlistMode = false;
            hideWaitlistBox();
            resetTimePickers('Υπολογισμός...');
            slotHint.textContent = 'Παρακαλώ περιμένετε...';
            slotHint.className = 'field-help';
            if (!isRequestMode()) {
                document.getElementById('timeLabel').textContent = 'Διαθέσιμη Ώρα *';
                document.getElementById('submitBtnText').textContent = 'Υποβολή Αιτήματος Κράτησης';
            }

            const selectedOption = serviceSelect.options[serviceSelect.selectedIndex];
            const duration = parseInt(selectedOption.getAttribute('data-duration')) || 60;
            const bufferMinutes = (businessData && businessData.buffer_minutes) || 0;

            const shifts = getShiftsForDate(dateStr);
            if (shifts.length === 0) {
                if (requestId !== availabilityRequestId) return;
                resetTimePickers('Κλειστό');
                slotHint.textContent = 'Η επιχείρηση είναι κλειστή αυτή την ημέρα.';
                slotHint.className = 'field-help field-help-wait';
                return;
            }

            try {
                let data;
                if (demoMode) {
                    data = { occupied: demoOccupied() };
                } else {
                    const response = await fetch(`${API_BASE_URL}/api/${business_code}/availability?date=${dateStr}`, { cache: 'no-store' });
                    if (!response.ok) throw new Error('Availability request failed');
                    data = await response.json();
                }

                if (requestId !== availabilityRequestId) return;
                window._lastOccupied = data.occupied || [];

                if (data.cap_full) {
                    if (waitlistAllowed()) {
                        showWaitlistCta(dateStr);
                    } else {
                        resetTimePickers('—');
                        slotHint.textContent = 'Η ημέρα έχει ήδη τα ραντεβού που δέχεται (όριο ημέρας).';
                        slotHint.className = 'field-help field-help-wait';
                    }
                    return;
                }

                showSchedule(
                    dateStr,
                    data.occupied || [],
                    duration,
                    bufferMinutes,
                    isRequestMode()
                        ? 'Προτιμώμενη ώρα μέσα στο ωράριο. Οι γκρι ώρες είναι δεσμευμένες.'
                        : 'Οι γκρι ώρες είναι δεσμευμένες.'
                );

            } catch (err) {
                if (requestId !== availabilityRequestId) return;
                resetTimePickers('Σφάλμα');
                slotHint.textContent = 'Αποτυχία σύνδεσης με τον διακομιστή.';
                slotHint.className = 'field-help field-help-err';
            }
        }

        function generateGoogleCalendarUrl(serviceName, dateStr, timeStr, durationMinutes) {
            const cleanDate = dateStr.replace(/-/g, '');
            const startCleanTime = timeStr.replace(/:/g, '') + '00';

            const startMins = timeToMinutes(timeStr);
            const endMins = startMins + durationMinutes;
            const endCleanTime = minutesToTime(endMins).replace(/:/g, '') + '00';

            const startDateTime = `${cleanDate}T${startCleanTime}`;
            const endDateTime = `${cleanDate}T${endCleanTime}`;

            const title = encodeURIComponent(`Ραντεβού: ${serviceName} (${businessData?.name || ''})`);
            const details = encodeURIComponent(`Κράτηση ραντεβού μέσω ${businessData?.name || 'πλατφόρμας'}.`);
            const location = encodeURIComponent(businessData?.address || '');

            return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${startDateTime}/${endDateTime}&details=${details}&location=${location}&ctz=Europe/Athens`;
        }

        function showSuccessDialog(text, calendarUrl) {
            const modal = document.getElementById('successModal');
            document.getElementById('successText').textContent = text;
            const calendar = document.getElementById('successCalendar');
            if (calendarUrl) {
                calendar.href = calendarUrl;
                calendar.classList.remove('hidden');
            } else {
                calendar.classList.add('hidden');
            }
            modal.classList.remove('hidden');
            document.getElementById('successOk').focus();
        }

        function closeSuccessDialog() {
            document.getElementById('successModal').classList.add('hidden');
        }

        function openLogoPreview() {
            const button = document.getElementById('businessLogoBtn');
            const source = document.getElementById('businessLogo');
            const modal = document.getElementById('logoModal');
            const image = document.getElementById('logoModalImg');
            if (!button || !source || !modal || !image || button.classList.contains('is-fallback')) return;
            image.src = source.currentSrc || source.src;
            image.alt = source.alt || 'Λογότυπο καταστήματος';
            image.classList.toggle('has-logo-bg', source.classList.contains('has-logo-bg'));
            image.style.backgroundColor = source.style.backgroundColor || '';
            modal.classList.remove('hidden');
            document.getElementById('logoModalClose')?.focus();
        }

        function closeLogoPreview() {
            document.getElementById('logoModal')?.classList.add('hidden');
        }

        function revealBookingResponse() {
            responseContainer.classList.remove('hidden');
            const card = responseContainer.closest('.booking-card');
            if (card) card.classList.add('is-answered');
            if (document.activeElement && document.activeElement !== document.body) {
                document.activeElement.blur();
            }
            if (!window.matchMedia('(max-width: 640px)').matches) return;
            window.setTimeout(() => {
                responseContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
                responseMessage.focus({ preventScroll: true });
            }, 60);
        }

        // [SECTION: JS-SUBMIT] — POST /bookings (slots | request | waitlist)
        bookingForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (document.getElementById('website').value !== '') return;
            if (!notifyTakenTime && !waitlistMode && (!selectedTimeValue() || !availableSlots.includes(selectedTimeValue()))) {
                gcalBtn.classList.add('hidden');
                responseMessage.className = 'text-red-600';
                responseMessage.textContent = 'Παρακαλώ επιλέξτε διαθέσιμη ώρα (π.χ. 18:00 ή 18:30).';
                revealBookingResponse();
                return;
            }
            if (!needsPaymentChoice()) {
                await sendBooking(buildBookingPayload(''));
                return;
            }
            const onlineOn = businessData.pay_online_enabled !== false;
            const shopOn = businessData.pay_shop_enabled !== false;
            if (onlineOn && !shopOn) {
                await sendBooking(buildBookingPayload('online'));
                return;
            }
            if (shopOn && !onlineOn) {
                await sendBooking(buildBookingPayload('shop'));
                return;
            }
            openPayModal();
        });

        document.getElementById('payCancel')?.addEventListener('click', closePayModal);
        document.getElementById('payOptOnline')?.addEventListener('click', async () => {
            closePayModal();
            await sendBooking(buildBookingPayload('online'));
        });
        document.getElementById('payOptShop')?.addEventListener('click', async () => {
            closePayModal();
            await sendBooking(buildBookingPayload('shop'));
        });

function openAskSheet() {
    const sheet = document.getElementById('askShopSheet');
    const btn = document.getElementById('askShopBtn');
    if (!sheet) return;
    const phone = document.getElementById('phone');
    const email = document.getElementById('email');
    const askPhone = document.getElementById('askPhone');
    const askEmail = document.getElementById('askEmail');
    if (askPhone && phone && !askPhone.value) askPhone.value = phone.value || '';
    if (askEmail && email && !askEmail.value) askEmail.value = email.value || '';
    sheet.hidden = false;
    sheet.classList.remove('hidden');
    if (btn) {
        btn.classList.add('hidden');
        btn.setAttribute('aria-expanded', 'true');
    }
    document.getElementById('askMessage')?.focus();
}

function closeAskSheet() {
    const sheet = document.getElementById('askShopSheet');
    const btn = document.getElementById('askShopBtn');
    if (sheet) {
        sheet.hidden = true;
        sheet.classList.add('hidden');
    }
    if (btn && businessData && businessData.questions_enabled) {
        btn.classList.remove('hidden');
        btn.setAttribute('aria-expanded', 'false');
    }
}

document.getElementById('askShopBtn')?.addEventListener('click', openAskSheet);
document.getElementById('askShopClose')?.addEventListener('click', closeAskSheet);
document.getElementById('askShopBackdrop')?.addEventListener('click', closeAskSheet);
document.getElementById('askShopForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!business_code) return;
    const note = document.getElementById('askShopNote');
    const button = document.getElementById('askShopSend');
    if (note) note.textContent = '';
    if (button) button.disabled = true;
    try {
        const res = await fetch(`${API_BASE_URL}/api/${business_code}/questions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: document.getElementById('askMessage').value.trim(),
                phone: document.getElementById('askPhone').value.trim(),
                email: document.getElementById('askEmail').value.trim(),
                website: document.getElementById('askWebsite').value
            })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Το μήνυμα δεν στάλθηκε.');
        document.getElementById('askMessage').value = '';
        if (note) note.textContent = 'Στάλθηκε. Η απάντηση θα έρθει στο email σας.';
        setTimeout(closeAskSheet, 1200);
    } catch (err) {
        if (note) note.textContent = err.message || 'Το μήνυμα δεν στάλθηκε.';
    } finally {
        if (button) button.disabled = false;
    }
});

document.getElementById('takenYes')?.addEventListener('click', acceptTakenNotify);
document.getElementById('takenNo')?.addEventListener('click', closeTakenDialog);
document.getElementById('takenModal')?.addEventListener('click', (event) => {
    if (event.target.id === 'takenModal') closeTakenDialog();
});
document.getElementById('businessLogoBtn')?.addEventListener('click', openLogoPreview);
document.getElementById('logoModalClose')?.addEventListener('click', closeLogoPreview);
document.getElementById('logoModalBackdrop')?.addEventListener('click', closeLogoPreview);
document.addEventListener('keydown', (event) => {
    const modal = document.getElementById('logoModal');
    if (event.key === 'Escape' && modal && !modal.classList.contains('hidden')) closeLogoPreview();
});
document.getElementById('shopInfoBtn')?.addEventListener('click', openShopInfo);
document.getElementById('sharePageBtn')?.addEventListener('click', shareBookingPage);
document.getElementById('successOk')?.addEventListener('click', closeSuccessDialog);
document.getElementById('shopInfoModal')?.addEventListener('click', (event) => {
    if (event.target.id === 'shopInfoModal') closeShopInfo();
});
document.querySelector('.shop-info-close')?.addEventListener('click', closeShopInfo);

initPage();
