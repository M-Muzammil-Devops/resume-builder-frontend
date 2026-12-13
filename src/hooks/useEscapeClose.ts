"use client";

import { useEffect, useRef } from "react";

/**
 * Close overlays with Escape. Only the newest open overlay closes on one Esc press (BUG-1864: Esc on a small confirm
 * used to also run the editor's own Esc, which cleared the selection and sent focus to the top bar).
 * `base` handlers (the editor shell) run only when no other overlay is listening.
 */
type Entry = { fn: { current: () => void }; base: boolean };
const entries: Entry[] = [];
let installed = false;

function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape" || !entries.length) return;
  let top: Entry | undefined;
  for (let i = entries.length - 1; i >= 0; i--) if (!entries[i].base) { top = entries[i]; break; }
  if (!top) top = entries[entries.length - 1];
  e.preventDefault();
  e.stopPropagation();
  top.fn.current();
}

export function useEscapeClose(onClose: () => void, enabled = true, opts: { base?: boolean } = {}) {
  const fn = useRef(onClose);
  useEffect(() => {
    fn.current = onClose;
  });
  const base = opts.base === true;
  useEffect(() => {
    if (!enabled) return;
    if (!installed) {
      window.addEventListener("keydown", onKey, true);
      installed = true;
    }
    const entry: Entry = { fn, base };
    entries.push(entry);
    return () => {
      const i = entries.indexOf(entry);
      if (i >= 0) entries.splice(i, 1);
    };
  }, [enabled, base]);
}
