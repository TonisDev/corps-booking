const bootParams = new URLSearchParams(location.search);
const bootPolluted = ['business_code', 'demo', 'embed', 'hold', 'apt', 't', 'rebook', 'date', 'mode']
  .some((name) => bootParams.getAll(name).length > 1);
const bootCode = String(bootParams.get('business_code') || '').trim().toLowerCase();
const bootCodeOk = bootCode.length >= 2 && bootCode.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(bootCode);
document.documentElement.dataset.mode = (!bootPolluted && (bootCodeOk || bootParams.get('demo') === '1')) ? 'book' : 'home';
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
