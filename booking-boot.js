(function () {
  const Q = window.QBShopUrl;
  if (!Q) return;

  const bootParams = new URLSearchParams(location.search);
  const bootPolluted = ['business_code', 'c', 'demo', 'embed', 'hold', 'apt', 't', 'rebook', 'date', 'mode']
    .some((name) => bootParams.getAll(name).length > 1);
  const bootHost = String(location.hostname || '').toLowerCase();
  const bootLegacyCode = Q.normalizeCode(bootParams.get('business_code') || bootParams.get('c') || '');

  // Redirect apex → subdomain μόνο όταν το DNS/proxy είναι ενεργό
  if (Q.SHOP_SUBDOMAIN_LIVE && !bootPolluted && Q.isApexHost(bootHost) && Q.isAssignableShopCode(bootLegacyCode)) {
    const next = new URL(location.href);
    next.hostname = bootLegacyCode + '.' + Q.PUBLIC_HOST;
    next.searchParams.delete('business_code');
    next.searchParams.delete('c');
    location.replace(next.toString());
    return;
  }

  const bootShopCode = Q.shopCodeFromHost(bootHost);
  const bootQueryCode = Q.isAssignableShopCode(bootLegacyCode) ? bootLegacyCode : '';
  const bootQueryOk = !!(bootQueryCode && (Q.isApexHost(bootHost) || Q.isDevHost(bootHost) || !Q.SHOP_SUBDOMAIN_LIVE));
  const bootHasShop = !!(bootShopCode || (bootQueryOk && bootQueryCode));

  document.documentElement.dataset.mode = (!bootPolluted && (bootHasShop || bootParams.get('demo') === '1')) ? 'book' : 'home';
  if (!bootPolluted && bootParams.get('embed') === '1') document.documentElement.dataset.embed = '1';
  if (!bootPolluted && bootParams.get('demo') === '1') document.documentElement.dataset.demo = '1';
  if (bootPolluted) document.documentElement.dataset.polluted = '1';
  if (document.documentElement.dataset.mode === 'home') document.title = 'QuickBook';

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
