// ui-mode.js — Applied synchronously in <head> to prevent theme flash on navigation
(function () {
    var STORAGE_KEY = 'pp_ui_theme';
    try {
        var params = new URLSearchParams(window.location.search);
        var urlMode = params.get('ui');
        if (urlMode === 'beta' || urlMode === 'classic') {
            localStorage.setItem(STORAGE_KEY, urlMode);
        }
        var saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'beta') {
            document.documentElement.setAttribute('data-ui', 'beta');
        }
    } catch (e) {
        // Ignore storage restrictions
    }
})();
