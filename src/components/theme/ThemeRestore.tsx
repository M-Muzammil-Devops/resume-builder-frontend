"use client";

import { useLayoutEffect } from "react";

/**
 * BUG-1878: public/theme-init.js sets <html data-theme> before first paint. If hydration fails (e.g. the CDN
 * rewrites an email address in the HTML), React re-creates <html> on the client and that attribute is lost,
 * so the page falls back to dark. Re-apply the same choice (saved, else system, else dark) only when it is missing.
 */
export function ThemeRestore() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (root.hasAttribute("data-theme")) return;
    let theme = "dark";
    try {
      const saved = window.localStorage.getItem("rb_theme");
      if (saved === "light" || saved === "dark") theme = saved;
      else if (window.matchMedia?.("(prefers-color-scheme: light)").matches) theme = "light";
    } catch {
      /* storage blocked: keep dark */
    }
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
  }, []);
  return null;
}
