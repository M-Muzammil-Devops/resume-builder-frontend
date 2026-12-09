"use client";

/** BUG-1851: one switch for every field (already-mounted ones too), kept across reloads. Also used by the account menu toggle. */
const OFF_KEY = "rb_field_assist_off";

export function assistDisabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return assistOffMemory;
  }
}

let assistOffMemory = false;
const assistListeners = new Set<() => void>();
export function setAssistDisabled(off: boolean) {
  if (typeof window === "undefined") return;
  assistOffMemory = off;
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {
    /* storage blocked: this tab still remembers */
  }
  assistListeners.forEach((fn) => fn());
}
export function subscribeAssist(fn: () => void) {
  assistListeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === OFF_KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    assistListeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}
