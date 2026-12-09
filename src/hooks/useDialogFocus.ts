import { useEffect, type RefObject } from "react";

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A4: modal dialogs move focus in when they open, keep Tab / Shift+Tab inside, and give focus back to the
 * control that opened them when they close. Escape is handled by useEscapeClose.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, initial?: string) {
  useEffect(() => {
    const box = ref.current;
    const prev = document.activeElement as HTMLElement | null;
    if (box) {
      const target = (initial ? box.querySelector<HTMLElement>(initial) : null) ?? box.querySelector<HTMLElement>(FOCUSABLE);
      (target ?? box).focus?.({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !ref.current) return;
      const els = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!els.length) return;
      const first = els[0];
      const last = els[els.length - 1];
      const active = document.activeElement;
      if (!ref.current.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (prev && document.contains(prev)) prev.focus?.({ preventScroll: true });
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
