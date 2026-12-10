const PUBLIC_HOST = 'quickbook.gr';
const RESERVED_SHOP_SUBDOMAINS = {
  www: 1, api: 1, app: 1, admin: 1, manager: 1, super: 1, sa: 1, mail: 1, smtp: 1, ftp: 1,
  cdn: 1, static: 1, assets: 1, img: 1, images: 1, logos: 1, docs: 1, help: 1, support: 1,
  status: 1, staging: 1, dev: 1, test: 1, demo: 1, embed: 1, widget: 1, pay: 1, billing: 1,
  login: 1, signup: 1, auth: 1, secure: 1, account: 1, accounts: 1, dashboard: 1,
  portal: 1, shop: 1, store: 1, booking: 1, book: 1, quickbook: 1, rhapsodus: 1
};

function bootValidShopCode(code) {
  return typeof code === 'string' && code.length >= 2 && code.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)
    && !RESERVED_SHOP_SUBDOMAINS[code];
}

function bootShopCodeFromHost() {
  const host = String(location.hostname || '').toLowerCase();
  if (!host.endsWith('.' + PUBLIC_HOST)) return '';
  const sub = host.slice(0, -(PUBLIC_HOST.length + 1));
  if (!sub || sub.includes('.') || !bootValidShopCode(sub)) return '';
  return sub;
}

const bootParams = new URLSearchParams(location.search);
const bootPolluted = ['business_code', 'c', 'demo', 'embed', 'hold', 'apt', 't', 'rebook', 'date', 'mode'].some((name) => bootParams.getAll(name).length > 1);
const bootHost = String(location.hostname || '').toLowerCase();
const bootOnApex = bootHost === PUBLIC_HOST || bootHost === 'www.' + PUBLIC_HOST;
const bootLegacyCode = String(bootParams.get('business_code') || bootParams.get('c') || '').trim().toLowerCase();

// Παλιά links στο apex → subdomain (μόνο δοκιμαστικά μαγαζιά· ασφαλές redirect)
if (!bootPolluted && bootOnApex && bootValidShopCode(bootLegacyCode)) {
  const next = new URL(location.href);
  next.hostname = bootLegacyCode + '.' + PUBLIC_HOST;
  next.searchParams.delete('business_code');
  next.searchParams.delete('c');
  location.replace(next.toString());
}

const bootShopCode = bootShopCodeFromHost();
const bootDevHost = bootHost === 'localhost' || bootHost === '127.0.0.1' || /\.github\.io$/i.test(bootHost);
const bootDevCode = bootDevHost ? bootLegacyCode : '';
const bootHasShop = !!(bootShopCode || (bootValidShopCode(bootDevCode) && bootDevCode));

document.documentElement.dataset.mode = (!bootPolluted && (bootHasShop || bootParams.get('demo') === '1')) ? 'book' : 'home';
if (!bootPolluted && bootParams.get('embed') === '1') document.documentElement.dataset.embed = '1';
if (!bootPolluted && bootParams.get('demo') === '1') document.documentElement.dataset.demo = '1';
if (bootPolluted) document.documentElement.dataset.polluted = '1';
if (document.documentElement.dataset.mode === 'home') document.title = 'QuickBook';
(function () {
  if (document.documentElement.dataset.embed !== '1') return;
  function postEmbedHeight() {
    const card = document.querySelector('.booking-card') || document.body;
    if (!card || !window.parent || window.parent === window) return;
    const height = Math.ceil(card.getBoundingClientRect().height + 16);
    window.parent.postMessage({ type: 'quickbook-height', height }, '*');
  }
  function armEmbedHeight() {
    postEmbedHeight();
    const card = document.querySelector('.booking-card') || document.body;
    if (card && window.ResizeObserver) new ResizeObserver(postEmbedHeight).observe(card);
    window.addEventListener('load', postEmbedHeight);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', armEmbedHeight);
  else armEmbedHeight();
})();
