/** Κοινό helper για δημόσιο URL καταστήματος.
 *  SHOP_SUBDOMAIN_LIVE=false → https://quickbook.gr/?business_code=CODE
 *  SHOP_SUBDOMAIN_LIVE=true  → https://CODE.quickbook.gr/
 *  Βάλε true μόνο όταν το *.quickbook.gr δουλεύει (Cloudflare + worker proxy).
 */
(function (global) {
  const PUBLIC_HOST = 'quickbook.gr';
  /** false μέχρι να μεταφερθεί το DNS στο Cloudflare και να ανοίγει το subdomain. */
  const SHOP_SUBDOMAIN_LIVE = false;
  const RESERVED = {
    www: 1, api: 1, app: 1, admin: 1, administrator: 1, manager: 1, super: 1, sa: 1,
    mail: 1, email: 1, smtp: 1, imap: 1, pop: 1, ftp: 1, ssh: 1, vpn: 1,
    cdn: 1, static: 1, assets: 1, img: 1, image: 1, images: 1, media: 1, logos: 1, files: 1,
    docs: 1, doc: 1, help: 1, support: 1, status: 1, health: 1, ping: 1,
    staging: 1, stage: 1, dev: 1, development: 1, test: 1, testing: 1, qa: 1, demo: 1, sandbox: 1,
    embed: 1, widget: 1, iframe: 1, pay: 1, payment: 1, payments: 1, billing: 1, invoice: 1, checkout: 1, stripe: 1,
    login: 1, log-in: 1, signin: 1, sign-in: 1, signup: 1, sign-up: 1, register: 1, auth: 1, oauth: 1, sso: 1,
    secure: 1, security: 1, account: 1, accounts: 1, dashboard: 1, portal: 1, panel: 1, console: 1,
    shop: 1, store: 1, stores: 1, booking: 1, bookings: 1, book: 1, calendar: 1, schedule: 1,
    quickbook: 1, quickbooks: 1, rhapsodus: 1, tonisdev: 1, root: 1, null: 1, undefined: 1,
    www-origin: 1, origin: 1, edge: 1, workers: 1, pages: 1, cloudflare: 1,
    ns: 1, ns1: 1, ns2: 1, dns: 1, mx: 1, autodiscover: 1, webmail: 1,
    blog: 1, news: 1, about: 1, contact: 1, legal: 1, privacy: 1, terms: 1, cookies: 1,
    home: 1, landing: 1, marketing: 1, pricing: 1, paketa: 1, oroi: 1, aporrito: 1
  };

  function normalizeCode(value) {
    return String(value || '').trim().toLowerCase();
  }

  function isReservedShopSubdomain(code) {
    return !!RESERVED[normalizeCode(code)];
  }

  function isValidShopCodeShape(code) {
    const value = normalizeCode(code);
    if (!value || value.length < 2 || value.length > 48) return false;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) return false;
    if (value.startsWith('xn--')) return false;
    if (/^\d+$/.test(value)) return false;
    return true;
  }

  function isAssignableShopCode(code) {
    const value = normalizeCode(code);
    return isValidShopCodeShape(value) && !isReservedShopSubdomain(value);
  }

  function shopPublicOrigin(code) {
    const value = normalizeCode(code);
    if (!isAssignableShopCode(value)) return `https://${PUBLIC_HOST}`;
    if (!SHOP_SUBDOMAIN_LIVE) return `https://${PUBLIC_HOST}`;
    return `https://${value}.${PUBLIC_HOST}`;
  }

  function shopPublicUrl(code, params) {
    const value = normalizeCode(code);
    const qs = new URLSearchParams();
    if (params && typeof params === 'object') {
      Object.entries(params).forEach(([key, entry]) => {
        if (entry === undefined || entry === null || entry === '') return;
        qs.set(key, String(entry));
      });
    }
    if (!isAssignableShopCode(value)) {
      const query = qs.toString();
      return query ? `https://${PUBLIC_HOST}/?${query}` : `https://${PUBLIC_HOST}/`;
    }
    if (!SHOP_SUBDOMAIN_LIVE) {
      qs.set('business_code', value);
      return `https://${PUBLIC_HOST}/?${qs.toString()}`;
    }
    const origin = `https://${value}.${PUBLIC_HOST}`;
    const query = qs.toString();
    return query ? `${origin}/?${query}` : `${origin}/`;
  }

  function shopCodeFromHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    if (!host.endsWith('.' + PUBLIC_HOST)) return '';
    const sub = host.slice(0, -(PUBLIC_HOST.length + 1));
    if (!sub || sub.includes('.') || !isAssignableShopCode(sub)) return '';
    return sub;
  }

  function isDevHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || /\.github\.io$/i.test(host);
  }

  function isApexHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === PUBLIC_HOST || host === 'www.' + PUBLIC_HOST;
  }

  global.QBShopUrl = {
    PUBLIC_HOST,
    SHOP_SUBDOMAIN_LIVE,
    RESERVED,
    normalizeCode,
    isReservedShopSubdomain,
    isValidShopCodeShape,
    isAssignableShopCode,
    shopPublicOrigin,
    shopPublicUrl,
    shopCodeFromHost,
    isDevHost,
    isApexHost
  };
})(typeof window !== 'undefined' ? window : globalThis);
