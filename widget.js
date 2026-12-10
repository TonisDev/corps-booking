(function () {
  var script = document.currentScript;
  if (!script) return;
  var Q = window.QBShopUrl;
  var shop = String(script.getAttribute('data-shop') || '').trim().toLowerCase();
  if (!shop) return;
  if (Q && !Q.isAssignableShopCode(shop)) return;
  if (!Q && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(shop)) return;

  var targetId = script.getAttribute('data-target');
  var target = targetId ? document.getElementById(targetId) : null;
  var frame = document.createElement('iframe');
  var frameSrc = (Q && Q.shopPublicUrl)
    ? Q.shopPublicUrl(shop, { embed: '1' })
    : ('https://quickbook.gr/?business_code=' + encodeURIComponent(shop) + '&embed=1');
  var expectedOrigin = (Q && Q.SHOP_SUBDOMAIN_LIVE)
    ? ('https://' + encodeURIComponent(shop) + '.quickbook.gr')
    : 'https://quickbook.gr';
  frame.title = 'Κράτηση ραντεβού';
  frame.src = frameSrc;
  frame.style.cssText = 'width:100%;border:0;display:block;min-height:720px;background:transparent;';
  frame.setAttribute('loading', 'lazy');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  var box = target || document.createElement('div');
  if (!target) script.parentNode.insertBefore(box, script);
  box.appendChild(frame);
  window.addEventListener('message', function (event) {
    if (!event.data || event.data.type !== 'quickbook-height') return;
    if (event.source !== frame.contentWindow) return;
    if (event.origin !== expectedOrigin) return;
    var height = Number(event.data.height);
    if (height > 240 && height < 5000) frame.style.height = Math.ceil(height) + 'px';
  });
})();
