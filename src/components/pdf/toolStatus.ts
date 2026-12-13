"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getApiUrl } from "@/lib/api";

/**
 * BUG-1517: which tools the admin switched off (Admin → Settings → PDF tool limits). The public
 * /tools pages are static, so the browser asks `GET /pdf-tools/status` (no sign-in, no-store) and
 * hides / blocks switched-off tools. The server refuses them on its own too (PDF_TOOL_UNAVAILABLE).
 */
type Status = Record<string, { live: boolean; enabled: boolean }>;

let value: Status | null = null;
/** True when signed-out visitors may use the tools (server: PDF_GUEST_ENABLED + Turnstile secret). */
let guestOn = false;
let at = 0;
let flight: Promise<void> | null = null;
const subs = new Set<() => void>();
const MAX_AGE = 30_000;

function emit() {
  subs.forEach((f) => f());
}

/** Fetches the on/off states (at most every 30 s unless `fresh`). A failed fetch keeps tools usable. */
export function refreshToolStatus(fresh = false): Promise<void> {
  if (!fresh && value && Date.now() - at < MAX_AGE) return Promise.resolve();
  flight ??= fetch(`${getApiUrl()}/pdf-tools/status`, { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<{ tools?: Status; guest?: boolean }>) : null))
    .then((j) => {
      if (j?.tools) {
        value = j.tools;
        guestOn = j.guest === true;
        at = Date.now();
        emit();
      }
    })
    .catch(() => undefined)
    .finally(() => {
      flight = null;
    });
  return flight;
}

/** Sets the states from data the page already has (e.g. the signed-in limits). */
export function setToolStatus(tools: Record<string, { live: boolean; enabled: boolean }>) {
  value = Object.fromEntries(Object.entries(tools).map(([id, t]) => [id, { live: t.live, enabled: t.enabled }]));
  at = Date.now();
  emit();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** `isOff(slug)`: true only when the server says the tool is switched off (unknown = on). */
export function useToolStatus(): { ready: boolean; guestOn: boolean; isOff: (slug: string) => boolean } {
  const v = useSyncExternalStore(subscribe, () => value, () => null);
  useEffect(() => {
    void refreshToolStatus();
    const onFocus = () => void refreshToolStatus();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  return { ready: v !== null, guestOn: v !== null && guestOn, isOff: (slug) => v?.[slug]?.enabled === false };
}

export const TOOL_OFF_MESSAGE = (title: string) => `${title} is switched off right now. Please try again later or use another tool.`;
