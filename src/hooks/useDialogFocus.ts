import { useEffect, type RefObject } from "react";

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** Where focus goes when the control that opened a dialog is gone (auto-opened dialogs, closed menus, re-rendered toolbars). */
const DEFAULT_RETURN = [
  "[data-dialog-return]",
  "button[aria-label='Finalize resume']",
  "button[aria-label='Download']",
  "[data-testid=mobile-bar-download]",
  "main h1",
  "h1",
  "main",
];

type Options = {
  /** CSS selector(s) tried, in order, when the opener is no longer on screen. */
  returnTo?: string | string[];
  /**
   * Side panels (not modal): Tab / Shift+Tab wrap inside the panel while focus is in it, but a click on the page
   * outside is left alone. Modal dialogs (default) also pull a stray focus back in on Tab.
   */
  modal?: boolean;
  /** The control that opened the dialog, when it is known for sure (focus goes back there first). */
  opener?: HTMLElement | null | RefObject<HTMLElement | null>;
};

/** Only the newest open dialog handles Tab (a dialog opened over another one). */
const stack: symbol[] = [];
/** The control that opened each dialog box, kept across a re-run of the effect (React Strict Mode, panel switch). */
const openers = new WeakMap<HTMLElement, HTMLElement>();

function visible(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement) || !el.isConnected || el === document.body) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.closest("[inert],[aria-hidden='true']")) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

function focusables(box: HTMLElement) {
  return Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => visible(el) || el === document.activeElement);
}

function focusEl(el: HTMLElement) {
  if (el.tabIndex < 0 && !el.matches(FOCUSABLE) && !el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus?.({ preventScroll: true });
}

/**
 * A4 / BUG-1859..1861: dialogs and side panels move focus in when they open, keep Tab / Shift+Tab inside, and give
 * focus back to the control that opened them when they close (or to a sensible fallback when that control is gone).
 * Escape is handled by useEscapeClose.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, initial?: string, opts: Options = {}) {
  useEffect(() => {
    const id = Symbol("dialog");
    stack.push(id);
    const modal = opts.modal !== false;
    let box = ref.current;
    const active = document.activeElement as HTMLElement | null;
    const given = opts.opener && "current" in opts.opener ? opts.opener.current : (opts.opener ?? null);
    const prev = given ?? (box && active && box.contains(active) ? (openers.get(box) ?? null) : active);
    let raf = 0;
    let tries = 0;
    // BUG-1862: a dialog rendered through a portal after its first effect (Manage Photo) has no element yet; wait a few frames.
    const focusIn = () => {
      box = ref.current;
      if (!box) {
        if (tries++ < 30) raf = requestAnimationFrame(focusIn);
        return;
      }
      if (prev && !box.contains(prev)) openers.set(box, prev);
      box.addEventListener("focusout", onFocusOut);
      if (box.contains(document.activeElement)) return;
      const target = (initial ? box.querySelector<HTMLElement>(initial) : null) ?? focusables(box)[0] ?? box;
      focusEl(target);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || stack[stack.length - 1] !== id) return;
      const root = ref.current;
      if (!root) return;
      const els = focusables(root);
      if (!els.length) return;
      const first = els[0];
      const last = els[els.length - 1];
      const active = document.activeElement;
      if (!root.contains(active)) {
        if (!modal && active && active !== document.body) return;
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (active === first || active === root)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    // Modal dialogs: if the focused control disappears or becomes disabled (a busy button), focus would drop to the
    // page behind. Put it back on the dialog.
    const onFocusOut = () => {
      if (!modal) return;
      window.setTimeout(() => {
        const root = ref.current;
        if (!root || !root.isConnected || stack[stack.length - 1] !== id) return;
        if (document.activeElement && document.activeElement !== document.body) return;
        focusEl(focusables(root)[0] ?? root);
      }, 0);
    };
    focusIn();
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      box?.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("keydown", onKey, true);
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
      const depth = i < 0 ? stack.length : i;
      const extra = opts.returnTo ? (Array.isArray(opts.returnTo) ? opts.returnTo : [opts.returnTo]) : [];
      // Run after React has finished removing the dialog, so a re-rendered opener is found too.
      window.setTimeout(() => {
        // A newer dialog / panel opened in its place (switching panels): it owns focus now.
        if (stack.length > depth) return;
        const now = document.activeElement;
        // Something already holds focus on purpose (the opener, another dialog, a jump-to-field). Leave it.
        if (now && now !== document.body && document.contains(now) && !box?.contains(now)) return;
        if (visible(prev)) return focusEl(prev);
        for (const sel of [...extra, ...DEFAULT_RETURN]) {
          const el = Array.from(document.querySelectorAll(sel)).find(visible);
          if (el) return focusEl(el);
        }
      }, 0);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
