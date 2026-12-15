        // [SECTION: JS-SETUP]
        const API_BASE_URL = "https://corporate-bookings.tonisdevv.workers.dev";
        const CLIENT_THEMES = ['light', 'dark', 'warm', 'ocean', 'blush', 'medical', 'botanical', 'terracotta', 'lavender', 'noir', 'midnight', 'ember', 'custom'];
        const DARK_CLIENT_THEMES = ['dark', 'noir', 'midnight', 'ember'];
        const THEME_TONE_DEFAULT = { bg: '#eef1f6', card: '#ffffff', text: '#1e293b', muted: '#64748b', field: '#f1f5f9', border: '#e2e8f0' };
        const urlParams = new URLSearchParams(window.location.search);
        const queryPolluted = ['business_code', 'demo', 'embed', 'hold', 'apt', 't', 'rebook', 'date', 'mode'].some((name) => urlParams.getAll(name).length > 1);
        const rawBusinessCode = String(urlParams.get('business_code') || '').trim().toLowerCase();
        const business_code = (!queryPolluted
          && rawBusinessCode.length >= 2
          && rawBusinessCode.length <= 48
          && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawBusinessCode))
          ? rawBusinessCode
          : null;
        const demoMode = !queryPolluted && urlParams.get('demo') === '1' && !business_code;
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
            success_message: 'Σε πραγματικό κατάστημα αυτό το αίτημα θα έφτανε για έγκριση. Εδώ δεν καταχωρήθηκε τίποτα.',
            public_reviews: [
                { stars: 5, comment: 'Πολύ προσεκτικοί και στην ώρα τους.', service_name: 'Κούρεμα' },
                { stars: 5, comment: 'Άψογο fade, θα ξανάρθω.', service_name: 'Fade' },
                { stars: 4, comment: 'Ωραία ατμόσφαιρα και καθαριότητα.', service_name: 'Κούρεμα + περιποίηση' }
            ]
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
                const darkTheme = DARK_CLIENT_THEMES.includes(next);
                document.documentElement.style.colorScheme = darkTheme ? 'dark' : 'light';
                document.documentElement.setAttribute('data-scheme', darkTheme ? 'dark' : 'light');
                document.body.setAttribute('data-scheme', darkTheme ? 'dark' : 'light');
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
        const serviceCards = document.getElementById('serviceCards');
        const miniCal = document.getElementById('miniCal');
        const clientTimePicker = document.getElementById('clientTimePicker');
        const bookBack = document.getElementById('bookBack');
        const bookKicker = document.getElementById('bookKicker');
        const bookProgress = document.getElementById('bookProgress');
        const dateNext = document.getElementById('dateNext');
        const timeNext = document.getElementById('timeNext');

        let businessData = null;
        let availableSlots = [];
        let programSlots = [];
        let takenSlots = [];
        let waitlistMode = false;
        let notifyTakenTime = '';
        let pendingDayWaitlist = '';
        let bookStep = 'service';
        let farthestBookStep = 0;
        let calCursor = null;
        let monthBusyCache = {};
        let monthRequestId = 0;
        let clientWheelLock = 0;
        let selectedGroup = null;
        let selectedGroupSessions = [];
        let groupSessionsCache = [];
        let groupSoftHoldToken = '';
        let groupSoftHoldTimer = 0;
        const BOOK_STEPS = ['service', 'date', 'time', 'details', 'pay'];
        const BOOK_KICKERS = {
            service: 'Διάλεξε υπηρεσία',
            date: 'Διάλεξε ημέρα',
            time: 'Διαθέσιμες ώρες',
            details: 'Τα στοιχεία σου',
            pay: 'Πληρωμή / κράτηση'
        };

        function groupsPublic() {
            const g = businessData && businessData.groups;
            if (!g || !g.enabled || !Array.isArray(g.classes) || !g.classes.length) return null;
            return g;
        }

        function isGroupMode() {
            return !!(selectedGroup && selectedGroup.id);
        }

        function clearGroupSelection() {
            selectedGroup = null;
            selectedGroupSessions = [];
            groupSessionsCache = [];
            if (groupSoftHoldToken) {
                syncGroupSoftHold([]);
            }
            groupSoftHoldToken = '';
            if (groupSoftHoldTimer) {
                window.clearTimeout(groupSoftHoldTimer);
                groupSoftHoldTimer = 0;
            }
            const panel = document.getElementById('groupSessionsPanel');
            const mini = document.getElementById('miniCal');
            if (panel) {
                panel.classList.add('hidden');
                panel.hidden = true;
            }
            if (mini) {
                mini.classList.remove('hidden');
                mini.hidden = false;
            }
        }

        function isRequestMode() {
            return businessData && businessData.intake_mode === 'request';
        }

        function defaultSubmitLabel() {
            if (waitlistMode || notifyTakenTime) return 'Ναι, ενημερώστε με';
            return isRequestMode() ? 'Αίτημα ραντεβού' : 'Κράτηση';
        }

        function paymentStepNeeded() {
            if (!needsPaymentChoice()) return false;
            if (isGroupMode()) {
                const price = Number(selectedGroup.price);
                if (!(Number.isFinite(price) && price > 0) || !selectedGroupSessions.length) return false;
            }
            const onlineOn = businessData.pay_online_enabled !== false;
            const shopOn = businessData.pay_shop_enabled !== false;
            return onlineOn && shopOn;
        }

        function visibleSteps() {
            let steps = paymentStepNeeded()
                ? BOOK_STEPS.slice()
                : BOOK_STEPS.filter((step) => step !== 'pay');
            if (isGroupMode()) steps = steps.filter((step) => step !== 'time');
            return steps;
        }

        function goToStep(step) {
            const steps = visibleSteps();
            if (!steps.includes(step)) step = steps[0];
            bookStep = step;
            const stepIndex = steps.indexOf(step);
            if (stepIndex > farthestBookStep) farthestBookStep = stepIndex;
            BOOK_STEPS.forEach((name) => {
                const pane = document.getElementById(`step${name[0].toUpperCase()}${name.slice(1)}`);
                if (!pane) return;
                const on = name === step;
                pane.classList.toggle('hidden', !on);
                pane.hidden = !on;
            });
            if (bookKicker) {
                bookKicker.textContent = isGroupMode() && step === 'date'
                    ? 'Διάλεξε ώρες group'
                    : (BOOK_KICKERS[step] || '');
            }
            if (bookBack) bookBack.hidden = step === 'service';
            renderBookProgress();
            if (step === 'date') {
                if (isGroupMode()) {
                    renderGroupSessionsStep();
                } else {
                    const panel = document.getElementById('groupSessionsPanel');
                    const mini = document.getElementById('miniCal');
                    if (panel) {
                        panel.classList.add('hidden');
                        panel.hidden = true;
                    }
                    if (mini) {
                        mini.classList.remove('hidden');
                        mini.hidden = false;
                    }
                    if (!calCursor) calCursor = monthStart(new Date());
                    renderMiniCal();
                    loadMonthBusy(calCursor);
                    syncDayWaitBanner();
                    syncDateNext();
                }
            }
            if (step === 'time') {
                syncTimeNext();
                if (dateInput.value) fetchAvailableSlots(dateInput.value);
            }
            if (step === 'details') renderBookingSummary();
            if (step === 'pay') fillPayStep();
        }

        function renderBookingSummary() {
            const box = document.getElementById('bookingSummary');
            if (!box) return;
            if (isGroupMode()) {
                if (!selectedGroupSessions.length) {
                    box.innerHTML = '';
                    box.classList.add('hidden');
                    box.hidden = true;
                    return;
                }
                const rows = [
                    `<li><strong>Group:</strong> ${escapeHtml(selectedGroup.name)}</li>`,
                    ...selectedGroupSessions
                        .slice()
                        .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))
                        .map((s) => `<li><strong>Ώρα:</strong> ${escapeHtml(formatDayLabel(s.date))} · ${escapeHtml(s.time)}</li>`)
                ];
                const unit = parseOptionalPrice(selectedGroup.price);
                if (unit !== null) {
                    const total = Math.round(unit * selectedGroupSessions.length * 100) / 100;
                    rows.push(`<li><strong>Σύνολο:</strong> ${total}€</li>`);
                }
                box.innerHTML = `<p class="booking-summary-title">Η επιλογή σας</p><ul>${rows.join('')}</ul>`;
                box.classList.remove('hidden');
                box.hidden = false;
                return;
            }
            const service = String(serviceSelect.value || '').trim();
            const dateStr = String(dateInput.value || '').trim();
            const queuedOnly = waitlistMode && !pendingDayWaitlist;
            const time = notifyTakenTime || (!waitlistMode ? selectedTimeValue() : '');
            if (!service || !dateStr) {
                box.innerHTML = '';
                box.classList.add('hidden');
                box.hidden = true;
                return;
            }
            const rows = [];
            rows.push(`<li><strong>Υπηρεσία:</strong> ${escapeHtml(service)}</li>`);
            if (queuedOnly) {
                rows.push(`<li><strong>Λίστα αναμονής:</strong> ${escapeHtml(formatDayLabel(dateStr))}${time ? ` · προτίμηση ${escapeHtml(time)}` : ' · χωρίς συγκεκριμένη ώρα'}</li>`);
            } else {
                rows.push(`<li><strong>Ραντεβού:</strong> ${escapeHtml(formatDayLabel(dateStr))}${time ? ` · ${escapeHtml(time)}` : ''}</li>`);
            }
            let note = '';
            if (pendingDayWaitlist) {
                rows.push(`<li><strong>Λίστα αναμονής:</strong> ${escapeHtml(formatDayLabel(pendingDayWaitlist))} · χωρίς συγκεκριμένη ώρα</li>`);
                note = '<p class="booking-summary-note">Κύριο είναι το διαθέσιμο ραντεβού. Αν ανοίξει θέση στη λίστα, το κατάστημα μπορεί να σας την προσφέρει· μόνο αν την αποδεχτείτε ακυρώνεται το κύριο (έως 1 μέρα πριν).</p>';
            } else if (queuedOnly) {
                note = '<p class="booking-summary-note">Θα ενημερωθείτε αν ανοίξει θέση. Το κατάστημα επιλέγει αν θα σας την προσφέρει.</p>';
            } else if (notifyTakenTime) {
                note = '<p class="booking-summary-note">Θα ενημερωθείτε αν ακυρωθεί αυτή η ώρα.</p>';
            }
            box.innerHTML = `<p class="booking-summary-title">Η επιλογή σας</p><ul>${rows.join('')}</ul>${note}`;
            box.classList.remove('hidden');
            box.hidden = false;
        }

        function escapeHtml(value) {
            return String(value || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        function renderBookProgress() {
            if (!bookProgress) return;
            const steps = visibleSteps();
            const labels = {
                service: 'Υπηρεσία',
                date: isGroupMode() ? 'Ώρες' : 'Ημέρα',
                time: 'Ώρα',
                details: 'Στοιχεία',
                pay: 'Πληρωμή'
            };
            const current = steps.indexOf(bookStep);
            if (current > farthestBookStep) farthestBookStep = current;
            // Αν άλλαξε λίστα βημάτων (π.χ. χωρίς pay), κράτα το farthest εντός ορίων
            farthestBookStep = Math.min(farthestBookStep, Math.max(0, steps.length - 1));
            bookProgress.innerHTML = '';
            steps.forEach((name, index) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = labels[name] || name;
                btn.classList.toggle('is-on', name === bookStep);
                // Ολοκληρωμένα (και όσα έχεις ήδη φτάσει) κρατούν brand tint
                btn.classList.toggle('is-done', name !== bookStep && index <= farthestBookStep);
                const canJump = index <= farthestBookStep && name !== bookStep;
                if (canJump) {
                    btn.addEventListener('click', () => goToStep(name));
                } else if (name !== bookStep) {
                    btn.disabled = true;
                }
                bookProgress.appendChild(btn);
            });
        }

        function monthKey(date) {
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        }

        function monthStart(date) {
            return new Date(date.getFullYear(), date.getMonth(), 1);
        }

        function shiftMonth(base, delta) {
            return new Date(base.getFullYear(), base.getMonth() + delta, 1);
        }

        function monthWithinWindow(cursor) {
            const today = monthStart(new Date());
            const max = shiftMonth(today, 6);
            return cursor >= today && cursor <= max;
        }

        // [SECTION: JS-WAITLIST]
        function waitlistAllowed() {
            return Boolean(businessData && Number(businessData.waitlist_enabled) === 1);
        }

        function hideWaitlistBox() {
            waitlistMode = false;
            notifyTakenTime = '';
            const box = document.getElementById('waitlistBox');
            const picker = document.getElementById('clientTimePicker');
            const label = document.getElementById('timeLabel');
            const next = document.getElementById('timeNext');
            if (box) box.classList.add('hidden');
            if (picker) picker.style.display = '';
            if (label) label.style.display = '';
            if (next) next.hidden = false;
        }

        function formatDayLabel(dateStr) {
            try {
                return new Date(`${dateStr}T12:00:00`).toLocaleDateString('el-GR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long'
                });
            } catch (_) {
                return dateStr;
            }
        }

        function syncDayWaitBanner() {
            const banner = document.getElementById('dayWaitBanner');
            if (!banner) return;
            if (!pendingDayWaitlist) {
                banner.textContent = '';
                banner.classList.add('hidden');
                banner.hidden = true;
                return;
            }
            banner.textContent = `Λίστα αναμονής για την ${formatDayLabel(pendingDayWaitlist)}. Τώρα διάλεξε διαθέσιμο ραντεβού (κύριο). Αν ανοίξει η λίστα, το κατάστημα μπορεί να σου την προσφέρει.`;
            banner.classList.remove('hidden');
            banner.hidden = false;
        }

        function clearPendingDayWaitlist() {
            pendingDayWaitlist = '';
            syncDayWaitBanner();
        }

        function enterDayWaitlistOnly(dateStr) {
            const day = dateStr || dateInput.value;
            if (!day) return;
            dateInput.value = day;
            waitlistMode = true;
            notifyTakenTime = '';
            clearPendingDayWaitlist();
            closeDayWaitModal();
            hideWaitlistBox();
            const submitText = document.getElementById('submitBtnText');
            if (submitText) submitText.textContent = 'Ναι, ενημερώστε με';
            goToStep('details');
        }

        function enterDayWaitlistWithBackup(dateStr) {
            const day = dateStr || dateInput.value;
            if (!day) return;
            pendingDayWaitlist = day;
            waitlistMode = false;
            notifyTakenTime = '';
            dateInput.value = '';
            resetTimePickers();
            hideWaitlistBox();
            closeDayWaitModal();
            syncDayWaitBanner();
            if (!calCursor) calCursor = monthStart(new Date());
            renderMiniCal();
            goToStep('date');
        }

        function openDayWaitModal(dateStr) {
            const modal = document.getElementById('dayWaitModal');
            if (!modal) {
                enterDayWaitlistOnly(dateStr);
                return;
            }
            modal.dataset.date = dateStr || dateInput.value || '';
            const ask = document.getElementById('dayWaitAsk');
            if (ask) {
                ask.textContent = 'Θα ενημερωθείτε για τυχόν ακυρώσεις. Θέλετε να επιλέξετε και μια διαθέσιμη ώρα αν δεν υπάρξουν ακυρώσεις;';
            }
            modal.classList.remove('hidden');
        }

        function closeDayWaitModal() {
            document.getElementById('dayWaitModal')?.classList.add('hidden');
        }

        function showWaitlistCta(dateStr) {
            waitlistMode = false;
            resetTimePickers('—');
            const picker = document.getElementById('clientTimePicker');
            const label = document.getElementById('timeLabel');
            const next = document.getElementById('timeNext');
            if (picker) picker.style.display = 'none';
            if (label) label.style.display = 'none';
            if (next) next.hidden = true;
            const box = document.getElementById('waitlistBox');
            const copy = document.getElementById('waitlistCopy');
            const ask = document.getElementById('waitlistAsk');
            if (copy) copy.textContent = 'Θα ενημερωθείτε για τυχόν ακυρώσεις.';
            if (ask) ask.textContent = 'Θέλετε να επιλέξετε και μια διαθέσιμη ώρα αν δεν υπάρξουν ακυρώσεις;';
            const waitBtn = document.getElementById('waitlistBtn');
            const onlyBtn = document.getElementById('waitlistOnlyBtn');
            if (waitBtn) {
                waitBtn.classList.remove('hidden');
                waitBtn.hidden = false;
                waitBtn.textContent = 'Ναι, διάλεξε ώρα';
                waitBtn.dataset.date = dateStr || dateInput.value || '';
            }
            if (onlyBtn) {
                onlyBtn.classList.remove('hidden');
                onlyBtn.hidden = false;
                onlyBtn.dataset.date = dateStr || dateInput.value || '';
            }
            if (box) box.classList.remove('hidden');
            slotHint.textContent = 'Η ημέρα είναι γεμάτη. Μπορείτε να μπείτε στη λίστα αναμονής.';
            slotHint.className = 'field-help field-help-wait';
            const submitText = document.getElementById('submitBtnText');
            if (submitText) submitText.textContent = 'Ναι, ενημερώστε με';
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

        function publicReviews() {
            const rows = businessData && Array.isArray(businessData.public_reviews)
                ? businessData.public_reviews
                : [];
            return rows.filter((row) => row && Number(row.stars) >= 1).slice(0, 6);
        }

        function reviewStarsHtml(stars) {
            const n = Math.min(5, Math.max(0, Number(stars) || 0));
            return '★'.repeat(n) + '☆'.repeat(5 - n);
        }

        function syncPublicReviewsBtn() {
            const btn = document.getElementById('shopReviewsBtn');
            if (!btn) return;
            const rows = publicReviews();
            const show = rows.length > 0;
            btn.hidden = !show;
            btn.classList.toggle('hidden', !show);
        }

        function openShopReviews() {
            const rows = publicReviews();
            const modal = document.getElementById('shopReviewsModal');
            const list = document.getElementById('shopReviewsList');
            if (!modal || !list || !rows.length) return;
            list.innerHTML = rows.map((row) => {
                const comment = String(row.comment || '').trim();
                const service = String(row.service_name || '').trim();
                return `
                  <article class="shop-review-card">
                    <div class="shop-review-top">
                      <span class="shop-review-stars" aria-label="${Number(row.stars) || 0} από 5">${reviewStarsHtml(row.stars)}</span>
                      ${service ? `<span class="shop-review-service">${escapeHtml(service)}</span>` : ''}
                    </div>
                    ${comment
                      ? `<p class="shop-review-comment">${escapeHtml(comment)}</p>`
                      : '<p class="shop-review-empty">Χωρίς σχόλιο — μόνο βαθμολογία.</p>'}
                  </article>`;
            }).join('');
            modal.classList.remove('hidden');
            document.body.classList.add('shop-info-open');
        }

        function closeShopReviews() {
            document.getElementById('shopReviewsModal')?.classList.add('hidden');
            if (document.getElementById('shopInfoModal')?.classList.contains('hidden')) {
                document.body.classList.remove('shop-info-open');
            }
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

        function overlapAllowance() {
            const raw = businessData && businessData.overlap_minutes;
            if (raw === undefined || raw === null || raw === '') return 0;
            const minutes = parseInt(raw, 10);
            if (!Number.isFinite(minutes) || minutes <= 0) return 0;
            return Math.min(180, minutes);
        }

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
                    const blocked = slotBlockedByRanges(mins, mins + duration + (bufferMinutes || 0), ranges, overlapAllowance());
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
            if (!availableSlots.length) {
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
                syncTimeNext();
                return;
            }
            fillHourOptions();
            const windows = getShiftsForDate(dateStr).map((shift) => `${minutesToTime(shift.start)}–${minutesToTime(shift.end)}`);
            slotHint.textContent = windows.length ? `Ωράριο: ${windows.join(', ')}.` : (hint || 'Επιλέξτε από τις διαθέσιμες ώρες.');
            slotHint.className = 'field-help';
            const timeLabel = document.getElementById('timeLabel');
            if (timeLabel) timeLabel.textContent = 'Διαθέσιμες ώρες';
            const submitText = document.getElementById('submitBtnText');
            if (submitText) submitText.textContent = defaultSubmitLabel();
            syncTimeNext();
        }

        function fillHourOptions() {
            const source = programSlots.length ? programSlots : availableSlots;
            const hours = [...new Set(source.map((slot) => slot.slice(0, 2)))];
            timeHourSelect.innerHTML = '<option value="">Ώρα</option>';
            hours.forEach((hour) => timeHourSelect.appendChild(new Option(hour, hour)));
            timeHourSelect.disabled = !hours.length;
            const selected = selectedTimeValue();
            const prefer = (selected && availableSlots.includes(selected))
                ? selected.slice(0, 2)
                : (availableSlots[0] || source[0] || '').slice(0, 2);
            if (prefer && hours.includes(prefer)) timeHourSelect.value = prefer;
            else if (hours[0]) timeHourSelect.value = hours[0];
            refreshMinuteOptions();
            const freeForHour = availableSlots.filter((slot) => slot.startsWith(`${timeHourSelect.value}:`));
            if (freeForHour.length) {
                const keep = freeForHour.find((slot) => slot.slice(3) === timeMinuteSelect.value);
                timeMinuteSelect.value = keep ? keep.slice(3) : freeForHour[0].slice(3);
            }
            renderClientTimePicker();
        }

        function selectedTimeValue() {
            if (!timeHourSelect.value || !timeMinuteSelect.value) return '';
            return `${timeHourSelect.value}:${timeMinuteSelect.value}`;
        }

        function syncDateNext() {
            if (!dateNext) return;
            if (isGroupMode()) {
                dateNext.disabled = selectedGroupSessions.length < 1;
                dateNext.textContent = selectedGroupSessions.length > 1
                    ? `Συνέχεια · ${selectedGroupSessions.length} ώρες`
                    : 'Συνέχεια';
                return;
            }
            const dateStr = String(dateInput.value || '');
            if (!dateStr) {
                dateNext.disabled = true;
                dateNext.textContent = 'Συνέχεια';
                return;
            }
            const state = dayAvailability(dateStr);
            const canContinue = state === 'free' || state === 'wait';
            dateNext.disabled = !canContinue;
            dateNext.textContent = state === 'wait'
                ? 'Μπες λίστα αναμονής για τη μέρα'
                : 'Συνέχεια';
        }

        function syncTimeNext() {
            if (!timeNext) return;
            timeNext.disabled = !(waitlistMode || (selectedTimeValue() && availableSlots.includes(selectedTimeValue())));
        }

        /** Αν το κουμπί συνέχειας δεν φαίνεται, σκρολάρει λίγο πιο κάτω ώστε να φαίνεται άνετα. */
        function ensureActionVisible(el) {
            if (!el || el.hidden || el.disabled) return;
            const rect = el.getBoundingClientRect();
            const vh = window.innerHeight || document.documentElement.clientHeight || 0;
            const pad = 16;
            const extra = 72;
            if (rect.top >= pad && rect.bottom <= vh - pad - extra) return;
            requestAnimationFrame(() => {
                const bottom = el.getBoundingClientRect().bottom + window.scrollY;
                const top = Math.max(0, bottom - vh + extra);
                window.scrollTo({ top, behavior: 'smooth' });
            });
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
            timeMinuteSelect.innerHTML = '<option value="">--</option>';
            timeMinuteSelect.value = '';
            timeMinuteSelect.disabled = true;
            availableSlots = [];
            if (clientTimePicker) {
                clientTimePicker.innerHTML = `<p class="field-help">${hourPlaceholder.textContent === 'Ώρα' ? 'Επιλέξτε ημέρα για να δείτε ώρες.' : hourPlaceholder.textContent}</p>`;
            }
            syncTimeNext();
        }

        // [SECTION: JS-TIME] — wheel επιλογείς όπως στο admin · μόνο διαθέσιμες ώρες
        function pad2(value) {
            return String(value).padStart(2, '0');
        }

        function paintClientDrum(col) {
            if (!col) return;
            const mid = col.scrollTop + col.clientHeight / 2;
            col.querySelectorAll('.client-tick').forEach((btn) => {
                const center = btn.offsetTop + btn.offsetHeight / 2;
                const dist = (center - mid) / (btn.offsetHeight || 48);
                const abs = Math.min(Math.abs(dist), 2.2);
                btn.style.transform = `rotateX(${dist * -34}deg)`;
                btn.style.opacity = String(Math.max(0.22, 1 - abs * 0.4));
            });
        }

        function centerClientColumn(col) {
            const on = col.querySelector('.is-on');
            clientWheelLock += 1;
            if (on) col.scrollTop = Math.max(0, on.offsetTop - (col.clientHeight - on.offsetHeight) / 2);
            requestAnimationFrame(() => {
                paintClientDrum(col);
                requestAnimationFrame(() => { clientWheelLock = Math.max(0, clientWheelLock - 1); });
            });
        }

        function clientTickFromWheel(col) {
            const mid = col.scrollTop + col.clientHeight / 2;
            let best = null;
            let bestDist = Infinity;
            col.querySelectorAll('.client-tick').forEach((btn) => {
                const dist = Math.abs(btn.offsetTop + btn.offsetHeight / 2 - mid);
                if (dist < bestDist) {
                    bestDist = dist;
                    best = btn;
                }
            });
            return best;
        }

        function bindClientWheels(picker, onPick) {
            picker.querySelectorAll('.client-clock-col').forEach((col) => {
                let timer = 0;
                col.addEventListener('scroll', () => {
                    if (clientWheelLock) {
                        paintClientDrum(col);
                        return;
                    }
                    paintClientDrum(col);
                    clearTimeout(timer);
                    timer = setTimeout(() => {
                        const btn = clientTickFromWheel(col);
                        if (!btn || btn.classList.contains('is-on')) return;
                        onPick(btn);
                    }, 140);
                }, { passive: true });
                paintClientDrum(col);
            });
        }

        function syncHiddenTimeSelects(time) {
            const source = programSlots.length ? programSlots : availableSlots;
            const hours = [...new Set(source.map((slot) => slot.slice(0, 2)))];
            timeHourSelect.innerHTML = '<option value="">Ώρα</option>';
            hours.forEach((hour) => timeHourSelect.appendChild(new Option(hour, hour)));
            timeHourSelect.disabled = !hours.length;
            const [hour = '', minute = ''] = String(time || '').split(':');
            if (hour && hours.includes(hour)) timeHourSelect.value = hour;
            else timeHourSelect.value = hours[0] || '';
            const mins = timeHourSelect.value
                ? source.filter((slot) => slot.startsWith(`${timeHourSelect.value}:`)).map((slot) => slot.slice(3))
                : [];
            timeMinuteSelect.innerHTML = '<option value="">--</option>';
            mins.forEach((min) => timeMinuteSelect.appendChild(new Option(min, min)));
            if (minute && mins.includes(minute)) timeMinuteSelect.value = minute;
            else timeMinuteSelect.value = mins[0] || '';
            timeMinuteSelect.disabled = !timeMinuteSelect.value;
        }

        function renderClientTimePicker() {
            if (!clientTimePicker) return;
            const program = programSlots.length ? programSlots.slice() : availableSlots.slice();
            if (!program.length) {
                clientTimePicker.innerHTML = '<p class="field-help">Δεν υπάρχουν διαθέσιμες ώρες για αυτή την ημέρα.</p>';
                syncTimeNext();
                return;
            }
            const freeSet = new Set(availableSlots);
            let selected = selectedTimeValue();
            if (!selected || !freeSet.has(selected)) {
                selected = availableSlots[0] || '';
            }
            if (selected) syncHiddenTimeSelects(selected);
            else syncHiddenTimeSelects(program[0]);

            const chips = program.map((slot) => {
                const free = freeSet.has(slot);
                const on = free && slot === selectedTimeValue();
                const classes = ['time-chip', free ? 'is-free' : 'is-taken'];
                if (on) classes.push('is-on');
                return `<button type="button" class="${classes.join(' ')}" data-time="${slot}" aria-pressed="${on ? 'true' : 'false'}">${slot}</button>`;
            }).join('');
            const hasTaken = program.some((slot) => !freeSet.has(slot));
            clientTimePicker.innerHTML = `
                <div class="client-time-grid" role="group" aria-label="Ώρες ημέρας">${chips}</div>
                <p class="mini-cal-legend time-chip-legend">
                    <span><i class="is-free"></i>Διαθέσιμη</span>
                    ${hasTaken ? '<span><i class="is-off"></i>Μη διαθέσιμη</span>' : ''}
                </p>`;
            clientTimePicker.querySelectorAll('.time-chip').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const time = btn.getAttribute('data-time') || '';
                    if (!time) return;
                    if (!freeSet.has(time)) {
                        openTakenDialog(time);
                        return;
                    }
                    notifyTakenTime = '';
                    waitlistMode = false;
                    syncHiddenTimeSelects(time);
                    renderClientTimePicker();
                    syncTimeNext();
                    ensureActionVisible(timeNext);
                });
            });
            syncTimeNext();
        }

        function refreshMinuteOptions() {
            const hour = timeHourSelect.value;
            const source = availableSlots.length ? availableSlots : programSlots;
            const minutes = hour
                ? source.filter((s) => s.startsWith(`${hour}:`)).map((s) => s.slice(3))
                : [...new Set(source.map((s) => s.slice(3)))];
            timeMinuteSelect.innerHTML = '<option value="">--</option>';
            minutes.forEach((min) => timeMinuteSelect.appendChild(new Option(min, min)));
            if (minutes.length && !minutes.includes(timeMinuteSelect.value)) {
                timeMinuteSelect.value = minutes[0];
            }
            timeMinuteSelect.disabled = !hour || !minutes.length;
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
            if (isGroupMode()) {
                const unit = parseOptionalPrice(selectedGroup && selectedGroup.price);
                if (unit === null || !selectedGroupSessions.length) return null;
                return Math.round(unit * selectedGroupSessions.length * 100) / 100;
            }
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

        function payCopy() {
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
            const hours = cancelHoursOfShop();
            const until = cancelUntilPhrase(hours);
            const late = lateCancelPhrase(hours);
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
            return {
                onlineOn,
                shopOn,
                euros,
                onlineTitle: `Πληρωμή online · ${euros}€`,
                onlineDesc: `Χρεώνεται τώρα ολόκληρο το ποσό. Ακύρωση online ${until}: επιστροφή. Αν ακυρώσετε ${late}, το ποσό δεν επιστρέφεται.`,
                shopTitle: `Πληρωμή στο κατάστημα · εγγύηση ${hold}€`,
                shopDesc: `Δεν χρεώνεστε σήμερα (${how}). ${holdTiming} Αν προσέλθετε κανονικά, η εγγύηση αποδεσμεύεται και πληρώνετε ολόκληρο το ποσό στο κατάστημα. Η εγγύηση δεν επιστρέφεται αν ακυρώσετε ${late} ή αν δεν εμφανιστείτε χωρίς ενημέρωση.`,
                policy: shopOn
                    ? `Πριν βάλετε την κάρτα: η εγγύηση είναι για ασφάλεια και φερεγγυότητα. Αν προσέλθετε κανονικά, αποδεσμεύεται και πληρώνετε ολόκληρο το ποσό στο κατάστημα. Αν την ώρα της δέσμευσης η κάρτα δεν έχει το ποσό, το ραντεβού γίνεται εκκρεμές (αδυναμία εγγύησης) και ενημερώνεστε και οι δύο. Το όριο ακύρωσης (${until}) το ορίζει το κατάστημα. Ισχύουν οι όροι χρήσης.`
                    : `Πριν βάλετε την κάρτα: ακύρωση online ${until}. Αν ακυρώσετε ${late}, το ποσό δεν επιστρέφεται. Ισχύουν οι όροι χρήσης.`,
                lead: euros ? `Υπηρεσία ${euros}€` : 'Επιλέξτε τρόπο πληρωμής'
            };
        }

        function fillPayStep() {
            const copy = payCopy();
            const lead = document.getElementById('payStepLead');
            const box = document.getElementById('payStepOptions');
            const policy = document.getElementById('payStepPolicy');
            if (lead) lead.textContent = copy.lead;
            if (policy) policy.textContent = copy.policy;
            if (!box) return;
            box.innerHTML = '';
            const add = (mode, title, desc) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'pay-option';
                btn.innerHTML = `<strong>${title}</strong><span>${desc}</span>`;
                btn.addEventListener('click', async () => {
                    if (isGroupMode()) await sendGroupBooking(buildGroupPayload(mode));
                    else await sendBooking(buildBookingPayload(mode));
                });
                box.appendChild(btn);
            };
            if (copy.onlineOn) add('online', copy.onlineTitle, copy.onlineDesc);
            if (copy.shopOn) add('shop', copy.shopTitle, copy.shopDesc);
        }

        function openPayModal() {
            const copy = payCopy();
            document.getElementById('paySubtitle').textContent = copy.euros ? `Υπηρεσία ${copy.euros}€` : '';
            const onlineBtn = document.getElementById('payOptOnline');
            const shopBtn = document.getElementById('payOptShop');
            if (onlineBtn) onlineBtn.hidden = !copy.onlineOn;
            if (shopBtn) shopBtn.hidden = !copy.shopOn;
            document.getElementById('payOptOnlineTitle').textContent = copy.onlineTitle;
            document.getElementById('payOptOnlineDesc').textContent = copy.onlineDesc;
            document.getElementById('payOptShopTitle').textContent = copy.shopTitle;
            document.getElementById('payOptShopDesc').textContent = copy.shopDesc;
            const policy = document.getElementById('payPolicy');
            if (policy) policy.textContent = copy.policy;
            document.getElementById('payModal')?.classList.remove('hidden');
        }

        function renderServiceCards() {
            if (!serviceCards || !serviceSelect) return;
            serviceCards.innerHTML = '';
            const services = businessData && Array.isArray(businessData.services) ? businessData.services : [];
            const groups = groupsPublic();
            const groupClasses = groups ? groups.classes : [];
            if (!services.length && !groupClasses.length) {
                serviceCards.innerHTML = '<p class="service-empty">Δεν υπάρχουν διαθέσιμες υπηρεσίες αυτή τη στιγμή.</p>';
                return;
            }
            services.forEach((service) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                const on = !isGroupMode() && serviceSelect.value === service.name;
                btn.className = 'service-card' + (on ? ' is-on' : '');
                btn.setAttribute('role', 'option');
                btn.setAttribute('aria-selected', on ? 'true' : 'false');
                const meta = [];
                meta.push(`${service.duration || 60} λεπτά`);
                const price = parseOptionalPrice(service.price);
                if (price !== null) meta.push(`${price}€`);
                btn.innerHTML = `<strong></strong><span></span>`;
                btn.querySelector('strong').textContent = service.name;
                btn.querySelector('span').textContent = meta.join(' · ');
                btn.addEventListener('click', () => {
                    clearGroupSelection();
                    const same = serviceSelect.value === service.name;
                    serviceSelect.value = service.name;
                    if (same) {
                        renderServiceCards();
                    } else {
                        farthestBookStep = 0;
                        serviceSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    goToStep('date');
                });
                serviceCards.appendChild(btn);
            });
            groupClasses.forEach((cls) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                const on = isGroupMode() && selectedGroup && selectedGroup.id === cls.id;
                btn.className = 'service-card is-group' + (on ? ' is-on' : '');
                btn.style.setProperty('--group-color', cls.color || '#e11d48');
                btn.setAttribute('role', 'option');
                btn.setAttribute('aria-selected', on ? 'true' : 'false');
                const meta = [];
                meta.push(`${cls.duration || 60} λεπτά`);
                meta.push(`έως ${cls.capacity || 10} άτομα`);
                const price = parseOptionalPrice(cls.price);
                if (price !== null) meta.push(`${price}€`);
                btn.innerHTML = `<strong></strong><span></span>`;
                const title = document.createElement('span');
                title.textContent = cls.name;
                const badge = document.createElement('span');
                badge.className = 'group-badge';
                badge.textContent = 'Group';
                btn.querySelector('strong').appendChild(title);
                btn.querySelector('strong').appendChild(document.createTextNode(' '));
                btn.querySelector('strong').appendChild(badge);
                btn.querySelector('span').textContent = meta.join(' · ');
                btn.addEventListener('click', () => {
                    const same = isGroupMode() && selectedGroup && selectedGroup.id === cls.id;
                    if (same) {
                        renderServiceCards();
                        goToStep('date');
                        return;
                    }
                    farthestBookStep = 0;
                    selectedGroup = cls;
                    selectedGroupSessions = [];
                    groupSessionsCache = [];
                    serviceSelect.value = '';
                    monthBusyCache = {};
                    dateInput.value = '';
                    clearPendingDayWaitlist();
                    resetTimePickers();
                    hideWaitlistBox();
                    renderServiceCards();
                    goToStep('date');
                });
                serviceCards.appendChild(btn);
            });
        }

        function paintGroupSessionChips() {
            const list = document.getElementById('groupSessionsList');
            if (!list || !selectedGroup) return;
            const groups = groupsPublic() || {};
            const maxSelect = Math.min(10, Math.max(1, Number(groups.max_select) || 3));
            if (!groupSessionsCache.length) {
                list.innerHTML = '<p class="service-empty">Δεν υπάρχουν διαθέσιμες ώρες στο επιτρεπόμενο διάστημα.</p>';
                syncDateNext();
                return;
            }
            const selectedKeys = new Set(selectedGroupSessions.map((s) => `${s.date}|${s.time}`));
            list.innerHTML = '';
            groupSessionsCache.forEach((session) => {
                const key = `${session.date}|${session.time}`;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'group-session-chip' + (selectedKeys.has(key) ? ' is-on' : '');
                btn.setAttribute('role', 'option');
                btn.setAttribute('aria-selected', selectedKeys.has(key) ? 'true' : 'false');
                const left = document.createElement('span');
                left.textContent = `${formatDayLabel(session.date)} · ${session.time}`;
                const seats = document.createElement('span');
                seats.className = 'seats';
                seats.textContent = `${session.seats_left} κενές / ${session.capacity}`;
                btn.appendChild(left);
                btn.appendChild(seats);
                btn.addEventListener('click', () => {
                    const exists = selectedGroupSessions.findIndex((s) => s.date === session.date && s.time === session.time);
                    if (exists >= 0) {
                        selectedGroupSessions.splice(exists, 1);
                    } else {
                        if (selectedGroupSessions.length >= maxSelect) {
                            responseMessage.className = 'text-red-600';
                            responseMessage.textContent = `Μπορείς να επιλέξεις μέχρι ${maxSelect} ώρες.`;
                            revealBookingResponse();
                            return;
                        }
                        selectedGroupSessions.push({ date: session.date, time: session.time });
                    }
                    paintGroupSessionChips();
                    queueGroupSoftHold();
                });
                list.appendChild(btn);
            });
            syncDateNext();
        }

        function queueGroupSoftHold() {
            if (groupSoftHoldTimer) window.clearTimeout(groupSoftHoldTimer);
            groupSoftHoldTimer = window.setTimeout(() => {
                syncGroupSoftHold(selectedGroupSessions.slice());
            }, 280);
        }

        async function syncGroupSoftHold(sessions) {
            if (!selectedGroup || !selectedGroup.id) return;
            if (isRequestMode()) {
                groupSoftHoldToken = '';
                return;
            }
            try {
                const res = await fetch(`${API_BASE_URL}/api/${encodeURIComponent(business_code)}/groups/soft-hold`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        class_id: selectedGroup.id,
                        sessions: (sessions || []).map((s) => ({ date: s.date, time: s.time })),
                        hold_token: groupSoftHoldToken || ''
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.status === 409) {
                    responseMessage.className = 'text-red-600';
                    responseMessage.textContent = data.error || 'Η ώρα μόλις γέμισε — ξαναδιάλεξε.';
                    revealBookingResponse();
                    selectedGroupSessions = [];
                    groupSoftHoldToken = '';
                    groupSessionsCache = [];
                    renderGroupSessionsStep();
                    return;
                }
                if (!res.ok) return;
                if (data.hold_token) groupSoftHoldToken = data.hold_token;
                if (data.expires_at) {
                    const ms = Date.parse(data.expires_at) - Date.now();
                    if (Number.isFinite(ms) && ms > 0) {
                        window.setTimeout(() => {
                            if (!selectedGroupSessions.length) return;
                            responseMessage.className = 'text-red-600';
                            responseMessage.textContent = 'Έληξε η προσωρινή κράτηση θέσης — ξαναδιάλεξε ώρα.';
                            revealBookingResponse();
                            selectedGroupSessions = [];
                            groupSoftHoldToken = '';
                            paintGroupSessionChips();
                            syncGroupSoftHold([]);
                        }, ms + 400);
                    }
                }
            } catch (err) {}
        }

        async function renderGroupSessionsStep() {
            const panel = document.getElementById('groupSessionsPanel');
            const mini = document.getElementById('miniCal');
            const list = document.getElementById('groupSessionsList');
            const hint = document.getElementById('groupSessionsHint');
            const label = document.getElementById('groupSessionsLabel');
            if (!panel || !list || !selectedGroup) return;
            if (mini) {
                mini.classList.add('hidden');
                mini.hidden = true;
            }
            panel.classList.remove('hidden');
            panel.hidden = false;
            panel.style.setProperty('--group-color', selectedGroup.color || '#e11d48');
            const groups = groupsPublic() || {};
            const maxSelect = Math.min(10, Math.max(1, Number(groups.max_select) || 3));
            if (label) label.textContent = selectedGroup.name;
            if (hint) {
                hint.textContent = `Επίλεξε έως ${maxSelect} ώρες του ίδιου group. Φαίνονται οι κενές θέσεις.`;
            }
            if (groupSessionsCache.length) {
                paintGroupSessionChips();
                return;
            }
            list.innerHTML = '<p class="field-help">Φόρτωση διαθέσιμων ωρών…</p>';
            syncDateNext();
            try {
                const res = await fetch(
                    `${API_BASE_URL}/api/${encodeURIComponent(business_code)}/groups/availability?class_id=${encodeURIComponent(selectedGroup.id)}`
                );
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.error || 'Αποτυχία φόρτωσης');
                groupSessionsCache = Array.isArray(data.sessions) ? data.sessions.filter((s) => !s.full && !s.blocked) : [];
                paintGroupSessionChips();
            } catch (err) {
                list.innerHTML = `<p class="service-empty">${escapeHtml(err.message || 'Σφάλμα φόρτωσης')}</p>`;
                selectedGroupSessions = [];
                syncDateNext();
            }
        }

        function dayAvailability(dateStr) {
            if (isShopClosedOn(dateStr)) return 'off';
            if (!serviceSelect.value) return 'off';
            const selectedOption = serviceSelect.options[serviceSelect.selectedIndex];
            const duration = parseInt(selectedOption && selectedOption.getAttribute('data-duration'), 10) || 60;
            const bufferMinutes = (businessData && businessData.buffer_minutes) || 0;
            const key = monthKey(new Date(dateStr + 'T12:00:00'));
            const monthData = monthBusyCache[key];
            if (!monthData) return 'pending';
            if (monthData.daily_cap > 0 && (monthData.booked_counts[dateStr] || 0) >= monthData.daily_cap) {
                return waitlistAllowed() ? 'wait' : 'off';
            }
            const occupied = monthData.occupied[dateStr] || [];
            const schedule = collectSchedule(dateStr, occupied, duration, bufferMinutes);
            if (schedule.free.length) return 'free';
            if (waitlistAllowed() && schedule.program.length) return 'wait';
            if (waitlistAllowed() && getShiftsForDate(dateStr).length) return 'wait';
            return 'off';
        }

        function renderMiniCal() {
            if (!miniCal || !calCursor) return;
            const today = new Date();
            const todayStr = isoDate(today);
            const y = calCursor.getFullYear();
            const m = calCursor.getMonth();
            const first = new Date(y, m, 1);
            const startPad = first.getDay();
            const daysInMonth = new Date(y, m + 1, 0).getDate();
            const title = first.toLocaleDateString('el-GR', { month: 'long', year: 'numeric' });
            const canPrev = monthWithinWindow(shiftMonth(calCursor, -1));
            const canNext = monthWithinWindow(shiftMonth(calCursor, 1));
            const week = ['Κυ', 'Δε', 'Τρ', 'Τε', 'Πε', 'Πα', 'Σα']
                .map((label) => `<span>${label}</span>`).join('');
            let cells = '';
            for (let i = 0; i < startPad; i++) cells += '<span></span>';
            for (let day = 1; day <= daysInMonth; day++) {
                const dateStr = `${y}-${pad2(m + 1)}-${pad2(day)}`;
                const past = dateStr < todayStr;
                let state = past ? 'off' : dayAvailability(dateStr);
                if (state === 'pending') state = 'off';
                const selected = dateInput.value === dateStr;
                const classes = ['mini-day', `is-${state}`];
                if (dateStr === todayStr) classes.push('is-today');
                if (selected) classes.push('is-on');
                // Backup pick after day-waitlist: μόνο διαθέσιμες μέρες
                const disabled = state === 'off' || past || (pendingDayWaitlist && state !== 'free');
                cells += `<button type="button" class="${classes.join(' ')}" data-day="${dateStr}" ${disabled ? 'disabled' : ''}>${day}</button>`;
            }
            miniCal.innerHTML = `
                <div class="mini-cal-nav">
                    <button type="button" id="calPrev" aria-label="Προηγούμενος μήνας" ${canPrev ? '' : 'disabled'}>‹</button>
                    <strong>${title}</strong>
                    <button type="button" id="calNext" aria-label="Επόμενος μήνας" ${canNext ? '' : 'disabled'}>›</button>
                </div>
                <div class="mini-cal-week">${week}</div>
                <div class="mini-cal-grid">${cells}</div>
                <p class="mini-cal-legend"><span><i class="is-free"></i>Διαθέσιμη</span><span><i class="is-off"></i>Μη διαθέσιμη</span></p>`;
            syncDayWaitBanner();
            document.getElementById('calPrev')?.addEventListener('click', () => {
                const next = shiftMonth(calCursor, -1);
                if (!monthWithinWindow(next)) return;
                calCursor = next;
                renderMiniCal();
                loadMonthBusy(calCursor);
            });
            document.getElementById('calNext')?.addEventListener('click', () => {
                const next = shiftMonth(calCursor, 1);
                if (!monthWithinWindow(next)) return;
                calCursor = next;
                renderMiniCal();
                loadMonthBusy(calCursor);
            });
            miniCal.querySelectorAll('.mini-day[data-day]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const dateStr = btn.getAttribute('data-day');
                    if (!dateStr || btn.disabled) return;
                    dateInput.value = dateStr;
                    resetTimePickers('Υπολογισμός...');
                    renderMiniCal();
                    syncDateNext();
                    ensureActionVisible(dateNext);
                });
            });
            syncDateNext();
        }

        async function loadMonthBusy(cursor) {
            if (!cursor || !serviceSelect.value) return;
            const key = monthKey(cursor);
            const requestId = ++monthRequestId;
            if (monthBusyCache[key] && !demoMode) {
                renderMiniCal();
                return;
            }
            try {
                let data;
                if (demoMode) {
                    data = {
                        occupied: { [isoDate(new Date())]: demoOccupied() },
                        booked_counts: {},
                        daily_cap: 0,
                        waitlist_enabled: 0
                    };
                } else {
                    const response = await fetch(`${API_BASE_URL}/api/${business_code}/availability?month=${key}`, { cache: 'no-store' });
                    if (!response.ok) throw new Error('month');
                    data = await response.json();
                }
                if (requestId !== monthRequestId) return;
                monthBusyCache[key] = {
                    occupied: data.occupied || {},
                    booked_counts: data.booked_counts || {},
                    daily_cap: Number(data.daily_cap) || 0,
                    waitlist_enabled: data.waitlist_enabled
                };
                renderMiniCal();
            } catch (err) {
                if (requestId !== monthRequestId) return;
                monthBusyCache[key] = { occupied: {}, booked_counts: {}, daily_cap: 0 };
                renderMiniCal();
            }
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
            const companionDay = (!queued && pendingDayWaitlist && pendingDayWaitlist !== dateInput.value)
                ? pendingDayWaitlist
                : '';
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
                waitlist_day: companionDay,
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
                    if (payload.waitlist_day) {
                        addDemoRequest({
                            ...payload,
                            date: payload.waitlist_day,
                            time: '',
                            waitlist: true
                        });
                    }
                    clearPendingDayWaitlist();
                    showBookingDone(payload, {
                        status: payload.waitlist ? 'WAITLIST' : 'PENDING',
                        message: 'Το αίτημα φάνηκε στον πίνακα δίπλα. Σε πραγματικό κατάστημα θα ερχόταν για έγκριση.'
                    });
                    return;
                }
                const res = await fetch(`${API_BASE_URL}/api/${business_code}/bookings`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.checkout_url) {
                    clearPendingDayWaitlist();
                    window.location.href = data.checkout_url;
                    return;
                }
                if (res.ok) {
                    clearPendingDayWaitlist();
                    const successText = data.message || businessData?.success_message || 'Η κράτηση ολοκληρώθηκε επιτυχώς!';
                    const status = String(data.status || (payload.waitlist ? 'WAITLIST' : 'PENDING')).toUpperCase();
                    let calendarUrl = '';
                    if (status !== 'WAITLIST' && !isRequestMode()) {
                        calendarUrl = generateGoogleCalendarUrl(payload.service_name, payload.date, payload.time, payload.duration);
                    }
                    showBookingDone(payload, { status, message: successText, calendarUrl });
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
                submitBtnText.textContent = defaultSubmitLabel();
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
                    src: 'landing/slide-form.png?v=20261215aj',
                    alt: 'Η φόρμα του πελάτη με επιλογή υπηρεσίας',
                    caption: 'Ο πελάτης στέλνει την κράτηση από τον σύνδεσμό σου.',
                    w: 1170,
                    h: 2496,
                    maxW: 420,
                    maxH: 640
                },
                {
                    src: 'landing/slide-approve.png?v=20261215aj',
                    alt: 'Ο διαχειριστής εγκρίνει το αίτημα',
                    caption: 'Εσύ το εγκρίνεις, το απορρίπτεις ή αλλάζεις ώρα.',
                    w: 1680,
                    h: 1428,
                    maxW: 560,
                    maxH: 500
                },
                {
                    src: 'landing/slide-calendar.png?v=20261215aj',
                    alt: 'Το εβδομαδιαίο πρόγραμμα του καταστήματος',
                    caption: 'Και το βλέπεις στο πρόγραμμα.',
                    w: 2460,
                    h: 1260,
                    maxW: 680,
                    maxH: 360
                }
            ];
            let index = 0;
            let timer = 0;
            let current = reel.querySelector('img');
            let animating = false;

            const fit = (slide) => {
                const maxW = Math.min(slide.maxW, Math.max(220, stage.clientWidth || root.clientWidth));
                const maxH = Math.max(220, Math.min(slide.maxH, Math.round(window.innerHeight * 0.55)));
                const scale = Math.min(maxW / slide.w, maxH / slide.h);
                return { w: Math.round(slide.w * scale), h: Math.round(slide.h * scale) };
            };
            const place = (img, slide) => {
                const box = fit(slide);
                // Μόνο πλάτος — το ύψος από το φυσικό ratio, χωρίς stretch.
                img.style.width = `${box.w}px`;
                img.style.height = 'auto';
                img.style.maxWidth = '100%';
                img.removeAttribute('height');
                img.setAttribute('width', String(box.w));
                return box;
            };
            const applySize = (slide, img) => {
                const target = img || current;
                const box = place(target, slide);
                const syncStage = () => {
                    const h = Math.round((target && target.getBoundingClientRect().height) || box.h);
                    stage.style.height = `${h}px`;
                    stage.style.setProperty('--slide-shift', `${Math.round(Math.max(box.w, stage.clientWidth || box.w) * 0.72)}px`);
                };
                syncStage();
                if (target && !target.complete) target.addEventListener('load', syncStage, { once: true });
                else if (target) requestAnimationFrame(syncStage);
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
                syncPublicReviewsBtn();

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

                const fields = { ...(businessData.form_fields || {}) };
                if (paymentsAvailable()) fields.email = true;
                applyPublicFormFields(fields);

                businessHeader.classList.remove('hidden');

                serviceSelect.innerHTML = '<option value="">Επιλέξτε υπηρεσία</option>';
                (businessData.services || []).forEach(s => {
                    const opt = document.createElement('option');
                    opt.value = s.name;
                    opt.setAttribute('data-duration', s.duration || 60);
                    opt.textContent = formatServiceLabel(s);
                    serviceSelect.appendChild(opt);
                });
                renderServiceCards();
                const askBtn = document.getElementById('askShopBtn');
                if (askBtn && businessData.questions_enabled) askBtn.classList.remove('hidden');

                initialLoader.classList.add('hidden');
                bookingForm.classList.remove('hidden');
                if (demoMode) initDemoDesk();

                if (isRequestMode()) {
                    const timeLabel = document.getElementById('timeLabel');
                    if (timeLabel) timeLabel.textContent = 'Διαθέσιμες ώρες';
                    if (slotHint) {
                        slotHint.textContent = 'Επιλέξτε μέρα και ώρα. Θα ενημερωθείτε σύντομα για την έγκριση του ραντεβού σας.';
                    }
                    document.getElementById('submitBtnText').textContent = 'Αίτημα ραντεβού';
                    if (!businessData.booking_subtitle) {
                        document.getElementById('businessSubtitle').textContent = 'Στείλτε αίτημα ραντεβού για μέρα και ώρα';
                    }
                } else {
                    document.getElementById('submitBtnText').textContent = 'Κράτηση';
                }
                calCursor = monthStart(new Date());
                const presetDate = urlParams.get('date');
                goToStep('service');
                if (presetDate && /^\d{4}-\d{2}-\d{2}$/.test(presetDate) && !isShopClosedOn(presetDate)) {
                    dateInput.value = presetDate;
                }

            } catch (err) {
                initialLoader.classList.add('hidden');
                const errorEl = document.getElementById('loadingError');
                errorEl.textContent = err.message || 'Η επιχείρηση δεν βρέθηκε ή υπάρχει πρόβλημα σύνδεσης.';
                errorEl.classList.remove('hidden');
            }
        }

        serviceSelect.addEventListener('change', () => {
            if (serviceSelect.value) clearGroupSelection();
            farthestBookStep = 0;
            monthBusyCache = {};
            dateInput.value = '';
            clearPendingDayWaitlist();
            resetTimePickers();
            hideWaitlistBox();
            renderServiceCards();
            if (bookStep === 'date' || bookStep === 'time') {
                calCursor = monthStart(new Date());
                renderMiniCal();
                loadMonthBusy(calCursor);
            }
        });
        bookingForm.addEventListener('reset', () => {
            farthestBookStep = 0;
            clearGroupSelection();
            clearPendingDayWaitlist();
            window.setTimeout(renderServiceCards, 0);
        });

        bookBack?.addEventListener('click', () => {
            const steps = visibleSteps();
            const index = steps.indexOf(bookStep);
            if (index <= 0) return;
            goToStep(steps[index - 1]);
        });
        dateNext?.addEventListener('click', () => {
            if (dateNext.disabled) return;
            if (isGroupMode()) {
                if (!selectedGroupSessions.length) return;
                selectedGroupSessions.sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)));
                dateInput.value = selectedGroupSessions[0].date;
                goToStep('details');
                return;
            }
            if (!dateInput.value) return;
            const state = dayAvailability(dateInput.value);
            if (state === 'wait') {
                openDayWaitModal(dateInput.value);
                return;
            }
            goToStep('time');
        });
        timeNext?.addEventListener('click', () => {
            if (waitlistMode || (selectedTimeValue() && availableSlots.includes(selectedTimeValue()))) {
                goToStep('details');
            }
        });
        document.getElementById('waitlistOnlyBtn')?.addEventListener('click', () => {
            const dateStr = document.getElementById('waitlistOnlyBtn')?.dataset.date || dateInput.value;
            enterDayWaitlistOnly(dateStr);
        });
        document.getElementById('waitlistBtn')?.addEventListener('click', () => {
            const dateStr = document.getElementById('waitlistBtn')?.dataset.date || dateInput.value;
            enterDayWaitlistWithBackup(dateStr);
        });
        document.getElementById('dayWaitNo')?.addEventListener('click', () => {
            const dateStr = document.getElementById('dayWaitModal')?.dataset.date || dateInput.value;
            enterDayWaitlistOnly(dateStr);
        });
        document.getElementById('dayWaitYes')?.addEventListener('click', () => {
            const dateStr = document.getElementById('dayWaitModal')?.dataset.date || dateInput.value;
            enterDayWaitlistWithBackup(dateStr);
        });
        document.getElementById('dayWaitModal')?.addEventListener('click', (event) => {
            if (event.target.id === 'dayWaitModal') closeDayWaitModal();
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                closeTakenDialog();
                closeDayWaitModal();
            }
        });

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
            document.getElementById('submitBtnText').textContent = 'Ναι, ενημερώστε με';
            slotHint.textContent = `Θα ενημερωθείτε αν ακυρωθεί η ${time}. Συμπληρώστε τα στοιχεία και πατήστε αποστολή.`;
            slotHint.className = 'field-help field-help-wait';
            goToStep('details');
        }

        // [SECTION: JS-SLOTS] — GET /availability, μόνο διαθέσιμες ώρες στο wheel
        async function fetchAvailableSlots(dateStr) {
            const requestId = ++availabilityRequestId;
            waitlistMode = false;
            hideWaitlistBox();
            resetTimePickers('Υπολογισμός...');
            slotHint.textContent = 'Παρακαλώ περιμένετε...';
            slotHint.className = 'field-help';
            const timeLabel = document.getElementById('timeLabel');
            if (timeLabel) timeLabel.textContent = 'Διαθέσιμες ώρες';
            document.getElementById('submitBtnText').textContent = defaultSubmitLabel();

            const selectedOption = serviceSelect.options[serviceSelect.selectedIndex];
            const duration = parseInt(selectedOption && selectedOption.getAttribute('data-duration'), 10) || 60;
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
                    syncTimeNext();
                    return;
                }

                showSchedule(
                    dateStr,
                    data.occupied || [],
                    duration,
                    bufferMinutes,
                    isRequestMode()
                        ? 'Διάλεξε προτιμώμενη ώρα μέσα στο ωράριο.'
                        : 'Οι διαθέσιμες ώρες είναι χρωματισμένες · οι δεσμευμένες γκρι.'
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
            const donePanel = document.getElementById('bookingDonePanel');
            if (donePanel) {
                donePanel.classList.add('hidden');
                donePanel.hidden = true;
            }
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

        function bookingDoneBadgeFor(status) {
            const s = String(status || '').toUpperCase();
            if (s === 'WAITLIST') return { text: 'Λίστα αναμονής', cls: 'is-waitlist' };
            if (s === 'BOOKED' || s === 'CONFIRMED') return { text: 'Επιβεβαιωμένο', cls: 'is-booked' };
            return { text: 'Προς έγκριση', cls: '' };
        }

        function buildDoneSummaryHtml(payload) {
            const rows = [];
            if (payload?.is_group && Array.isArray(payload.sessions) && payload.sessions.length) {
                rows.push(`<li><strong>Group:</strong> ${escapeHtml(payload.service_name || '')}</li>`);
                payload.sessions.forEach((s) => {
                    rows.push(`<li><strong>Ώρα:</strong> ${escapeHtml(formatDayLabel(s.date))} · ${escapeHtml(String(s.time || '').slice(0, 5))}</li>`);
                });
                return `<p class="booking-summary-title">Η κράτησή σας</p><ul>${rows.join('')}</ul>`;
            }
            const service = String(payload?.service_name || '').trim();
            const dateStr = String(payload?.date || '').trim();
            const time = String(payload?.time || '').slice(0, 5);
            const queued = !!payload?.waitlist;
            if (service) rows.push(`<li><strong>Υπηρεσία:</strong> ${escapeHtml(service)}</li>`);
            if (dateStr) {
                if (queued) {
                    rows.push(`<li><strong>Λίστα αναμονής:</strong> ${escapeHtml(formatDayLabel(dateStr))}${time ? ` · προτίμηση ${escapeHtml(time)}` : ' · χωρίς συγκεκριμένη ώρα'}</li>`);
                } else {
                    rows.push(`<li><strong>Ραντεβού:</strong> ${escapeHtml(formatDayLabel(dateStr))}${time ? ` · ${escapeHtml(time)}` : ''}</li>`);
                }
            }
            if (payload?.waitlist_day) {
                rows.push(`<li><strong>Λίστα αναμονής:</strong> ${escapeHtml(formatDayLabel(payload.waitlist_day))} · χωρίς συγκεκριμένη ώρα</li>`);
            }
            if (!rows.length) return '';
            return `<p class="booking-summary-title">Η κράτησή σας</p><ul>${rows.join('')}</ul>`;
        }

        function showBookingDone(payload, { status = 'PENDING', message = '', calendarUrl = '' } = {}) {
            const panel = document.getElementById('bookingDonePanel');
            const badge = document.getElementById('bookingDoneBadge');
            const summary = document.getElementById('bookingDoneSummary');
            const note = document.getElementById('bookingDoneNote');
            if (!panel || !badge || !summary) {
                showSuccessDialog(message || 'Η κράτηση καταχωρήθηκε.', calendarUrl);
                return;
            }
            const meta = bookingDoneBadgeFor(status);
            badge.textContent = meta.text;
            badge.className = `booking-done-badge${meta.cls ? ` ${meta.cls}` : ''}`;
            summary.innerHTML = buildDoneSummaryHtml(payload);
            if (note) {
                note.textContent = message
                    || (meta.cls === 'is-booked'
                        ? 'Η κράτηση καταχωρήθηκε.'
                        : meta.cls === 'is-waitlist'
                            ? 'Μπήκατε στη λίστα αναμονής. Θα ενημερωθείτε αν ανοίξει θέση.'
                            : 'Το αίτημα στάλθηκε στο κατάστημα και είναι προς έγκριση.');
            }
            if (calendarUrl) {
                gcalBtn.href = calendarUrl;
                gcalBtn.classList.remove('hidden');
            } else {
                gcalBtn.classList.add('hidden');
            }
            responseMessage.textContent = '';
            responseMessage.className = '';
            panel.classList.remove('hidden');
            panel.hidden = false;
            bookingForm.classList.add('hidden');
            if (bookProgress) bookProgress.hidden = true;
            if (bookBack) bookBack.hidden = true;
            if (bookKicker) bookKicker.hidden = true;
            responseContainer.classList.remove('hidden');
            const card = responseContainer.closest('.booking-card');
            if (card) card.classList.add('is-answered');
            const again = document.getElementById('bookAgainBtn');
            if (again) {
                again.textContent = payload?.is_group
                    ? 'Κράτηση άλλου group'
                    : 'Θέλετε να κάνετε άλλη κράτηση;';
            }
            window.setTimeout(() => {
                responseContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
                again?.focus({ preventScroll: true });
            }, 60);
        }

        function startAnotherBooking() {
            const panel = document.getElementById('bookingDonePanel');
            if (panel) {
                panel.classList.add('hidden');
                panel.hidden = true;
            }
            responseContainer.classList.add('hidden');
            responseContainer.closest('.booking-card')?.classList.remove('is-answered');
            responseMessage.textContent = '';
            gcalBtn.classList.add('hidden');
            farthestBookStep = 0;
            bookingForm.reset();
            dateInput.value = '';
            monthBusyCache = {};
            waitlistMode = false;
            notifyTakenTime = '';
            clearGroupSelection();
            clearPendingDayWaitlist();
            resetTimePickers();
            hideWaitlistBox();
            slotHint.textContent = isRequestMode()
                ? 'Επιλέξτε μέρα και ώρα. Θα ενημερωθείτε σύντομα για την έγκριση του ραντεβού σας.'
                : 'Επιλέξτε από τις διαθέσιμες ώρες.';
            slotHint.className = 'field-help';
            document.getElementById('submitBtnText').textContent = defaultSubmitLabel();
            const again = document.getElementById('bookAgainBtn');
            if (again) again.textContent = 'Θέλετε να κάνετε άλλη κράτηση;';
            renderServiceCards();
            bookingForm.classList.remove('hidden');
            if (bookProgress) bookProgress.hidden = false;
            if (bookKicker) bookKicker.hidden = false;
            goToStep('service');
            window.setTimeout(() => {
                bookingForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 40);
        }

        function buildGroupPayload(payMode) {
            const fields = (businessData && businessData.form_fields) || {};
            return {
                name: document.getElementById('name').value.trim(),
                phone: fields.phone === false ? '' : document.getElementById('phone').value.trim(),
                email: fields.email === false ? '' : document.getElementById('email').value.trim(),
                instagram: extraBookingValue('instagram', 0),
                extra_2: extraBookingValue('extra2', 1),
                extra_3: extraBookingValue('extra3', 2),
                notes: fields.notes === false ? '' : (document.getElementById('notes').value || '').trim(),
                class_id: selectedGroup.id,
                sessions: selectedGroupSessions.map((s) => ({ date: s.date, time: s.time })),
                pay_mode: payMode || '',
                soft_hold_token: groupSoftHoldToken || ''
            };
        }

        async function sendGroupBooking(payload) {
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
                const res = await fetch(`${API_BASE_URL}/api/${business_code}/bookings/group`, {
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
                    const donePayload = {
                        is_group: true,
                        service_name: selectedGroup.name,
                        sessions: selectedGroupSessions.slice(),
                        date: selectedGroupSessions[0] && selectedGroupSessions[0].date,
                        time: selectedGroupSessions[0] && selectedGroupSessions[0].time
                    };
                    showBookingDone(donePayload, {
                        status: String(data.status || 'BOOKED').toUpperCase(),
                        message: data.message || 'Η group κράτηση καταχωρήθηκε.'
                    });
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
                submitBtnText.textContent = defaultSubmitLabel();
            }
        }

        // [SECTION: JS-SUBMIT] — POST /bookings (slots | request | waitlist) ή /bookings/group
        bookingForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (document.getElementById('website').value !== '') return;
            if (isGroupMode()) {
                if (!selectedGroupSessions.length) {
                    goToStep('date');
                    return;
                }
                if (bookStep !== 'details' && bookStep !== 'pay') {
                    goToStep('details');
                    return;
                }
                const groupNeedsPay = needsPaymentChoice() && parseOptionalPrice(selectedGroup.price) !== null;
                if (!groupNeedsPay) {
                    await sendGroupBooking(buildGroupPayload(''));
                    return;
                }
                const onlineOn = businessData.pay_online_enabled !== false;
                const shopOn = businessData.pay_shop_enabled !== false;
                if (onlineOn && !shopOn) {
                    await sendGroupBooking(buildGroupPayload('online'));
                    return;
                }
                if (shopOn && !onlineOn) {
                    await sendGroupBooking(buildGroupPayload('shop'));
                    return;
                }
                goToStep('pay');
                return;
            }
            if (!serviceSelect.value) {
                goToStep('service');
                return;
            }
            if (!dateInput.value) {
                goToStep('date');
                return;
            }
            if (!notifyTakenTime && !waitlistMode && (!selectedTimeValue() || !availableSlots.includes(selectedTimeValue()))) {
                goToStep('time');
                gcalBtn.classList.add('hidden');
                responseMessage.className = 'text-red-600';
                responseMessage.textContent = 'Παρακαλώ επιλέξτε διαθέσιμη ώρα.';
                revealBookingResponse();
                return;
            }
            if (bookStep !== 'details' && bookStep !== 'pay') {
                goToStep('details');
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
            goToStep('pay');
        });

        document.getElementById('payCancel')?.addEventListener('click', closePayModal);
        document.getElementById('payOptOnline')?.addEventListener('click', async () => {
            closePayModal();
            if (isGroupMode()) await sendGroupBooking(buildGroupPayload('online'));
            else await sendBooking(buildBookingPayload('online'));
        });
        document.getElementById('payOptShop')?.addEventListener('click', async () => {
            closePayModal();
            if (isGroupMode()) await sendGroupBooking(buildGroupPayload('shop'));
            else await sendBooking(buildBookingPayload('shop'));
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
    if (event.key !== 'Escape') return;
    const logo = document.getElementById('logoModal');
    if (logo && !logo.classList.contains('hidden')) {
        closeLogoPreview();
        return;
    }
    const reviews = document.getElementById('shopReviewsModal');
    if (reviews && !reviews.classList.contains('hidden')) {
        closeShopReviews();
        return;
    }
    const info = document.getElementById('shopInfoModal');
    if (info && !info.classList.contains('hidden')) closeShopInfo();
});
document.getElementById('shopInfoBtn')?.addEventListener('click', openShopInfo);
document.getElementById('shopReviewsBtn')?.addEventListener('click', openShopReviews);
document.getElementById('sharePageBtn')?.addEventListener('click', shareBookingPage);
document.getElementById('successOk')?.addEventListener('click', closeSuccessDialog);
document.getElementById('bookAgainBtn')?.addEventListener('click', startAnotherBooking);
document.getElementById('shopInfoModal')?.addEventListener('click', (event) => {
    if (event.target.id === 'shopInfoModal') closeShopInfo();
});
document.querySelector('.shop-info-close')?.addEventListener('click', closeShopInfo);
document.getElementById('shopReviewsModal')?.addEventListener('click', (event) => {
    if (event.target.id === 'shopReviewsModal') closeShopReviews();
});
document.querySelector('.shop-reviews-close')?.addEventListener('click', closeShopReviews);

initPage();
