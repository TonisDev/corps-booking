/** Δημόσιο URL φόρμας: https://quickbook.gr/?business_code=CODE */
(function (global) {
  const PUBLIC_HOST = 'quickbook.gr';
  const RESERVED = {
    www: 1, api: 1, app: 1, admin: 1, manager: 1, login: 1, signup: 1, pay: 1, billing: 1,
    demo: 1, test: 1, dev: 1, mail: 1, support: 1, help: 1, secure: 1, auth: 1,
    quickbook: 1, rhapsodus: 1
  };

  function normalizeCode(value) {
    return String(value || '').trim().toLowerCase();
  }

  function isAssignableShopCode(code) {
    const value = normalizeCode(code);
    if (!value || value.length < 2 || value.length > 48) return false;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) return false;
    if (RESERVED[value] || value.startsWith('xn--') || /^\d+$/.test(value)) return false;
    return true;
  }

  function shopPublicUrl(code, params) {
    const value = normalizeCode(code);
    const qs = new URLSearchParams();
    if (isAssignableShopCode(value) || (value && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))) {
      qs.set('business_code', value);
    }
    if (params && typeof params === 'object') {
      Object.entries(params).forEach(([key, entry]) => {
        if (entry === undefined || entry === null || entry === '') return;
        qs.set(key, String(entry));
      });
    }
    const query = qs.toString();
    return query ? `https://${PUBLIC_HOST}/?${query}` : `https://${PUBLIC_HOST}/`;
  }

  global.QBShopUrl = {
    PUBLIC_HOST,
    normalizeCode,
    isAssignableShopCode,
    isValidShopCodeShape: isAssignableShopCode,
    isReservedShopSubdomain: function (code) { return !!RESERVED[normalizeCode(code)]; },
    shopPublicUrl,
    shopPublicOrigin: function () { return `https://${PUBLIC_HOST}`; },
    shopCodeFromHost: function () { return ''; },
    isDevHost: function (hostname) {
      const host = String(hostname || '').toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || /\.github\.io$/i.test(host);
    },
    isApexHost: function (hostname) {
      const host = String(hostname || '').toLowerCase();
      return host === PUBLIC_HOST || host === 'www.' + PUBLIC_HOST;
    },
    SHOP_SUBDOMAIN_LIVE: false
  };
})(typeof window !== 'undefined' ? window : globalThis);
