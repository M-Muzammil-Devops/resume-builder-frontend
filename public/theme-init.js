/* Day/Night theme, applied before first paint (loaded by app/layout.tsx with the CSP nonce).
   Saved choice in localStorage wins; the first visit follows prefers-color-scheme. */
(function () {
  var theme = "dark";
  try {
    var saved = window.localStorage.getItem("rb_theme");
    if (saved === "light" || saved === "dark") theme = saved;
    else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) theme = "light";
  } catch (e) {
    /* storage blocked: keep dark */
  }
  var root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;

  /* BUG-1926: sign-in pages pad their top by the cookie bar height (--rb-consent-h). The bar mounts after
     hydration, so the card used to jump down (mobile CLS 0.175). When no consent cookie is saved yet, reserve
     the bar's usual height now; CookieConsent then sets the exact value or clears it. */
  try {
    var path = window.location.pathname;
    var authPage = /^\/(login|register|admin\/login)\/?$/.test(path) || /^\/auth(\/|$)/.test(path);
    if (authPage && !/(?:^|;\s*)rb_consent=1\.[01]{3}\.[A-Za-z0-9_-]{8,64}\.\d{1,12}\s*(?:;|$)/.test(document.cookie)) {
      var w = window.innerWidth;
      var h = w < 350 ? 162 : w < 440 ? 144 : w <= 560 ? 126 : w < 750 ? 121 : w <= 900 ? 103 : w < 940 ? 96 : w < 1130 ? 77 : w < 1780 ? 59 : 57;
      root.style.setProperty("--rb-consent-h", h + "px");
    }
  } catch (e) {
    /* cookies blocked: no reservation */
  }
})();
