(function () {
  if (window.top === window.self) {
    var node = document.getElementById('qb-frame-hide');
    if (node) node.remove();
    return;
  }
  try { window.top.location.replace(window.self.location.href); } catch (err) {}
})();
