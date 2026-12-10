(function () {
    var previewParams = new URLSearchParams(location.search);
    var repeatedCode = previewParams.getAll('business_code').length > 1;
    var classic = document.getElementById('classicLink');
    if (classic) classic.href = repeatedCode ? 'index.html' : ('index.html' + location.search);

    var code = repeatedCode ? '' : previewParams.get('business_code');
    if (!code) {
        var loader = document.getElementById('initialLoader');
        var errorEl = document.getElementById('loadingError');
        if (loader) loader.classList.add('hidden');
        if (errorEl) {
            errorEl.textContent = repeatedCode
                ? 'Ο σύνδεσμος δεν είναι έγκυρος.'
                : 'Άνοιξε τη φόρμα ως https://ΚΩΔΙΚΟΣ.quickbook.gr/ (ή τοπικά με ?business_code=).';
            errorEl.classList.remove('hidden');
        }
    }

    var name = document.getElementById('businessName');
    var hero = document.getElementById('heroShop');
    if (!name || !hero) return;
    var sync = function () {
        var text = (name.textContent || '').trim();
        if (text) hero.textContent = text;
    };
    new MutationObserver(sync).observe(name, { childList: true, characterData: true, subtree: true });
})();
