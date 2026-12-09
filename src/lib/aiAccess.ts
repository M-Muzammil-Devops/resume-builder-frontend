"use client";
import { useSyncExternalStore } from "react";
import { ApiError, apiFetch, getToken } from "@/lib/api";

/**
 * AI (Gemini) is paid-only. The server is the gate (402 AI_PAID_ONLY, no Gemini call); this only decides what the UI shows:
 * a Pro lock + upgrade prompt for Free accounts instead of a button that fails. Unknown (offline / not loaded) never locks.
 */
export type AiTier = "free" | "pro" | "admin" | "unknown";

let tier: AiTier = "unknown";
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function setTier(next: AiTier) {
  if (tier === next) return;
  tier = next;
  emit();
}

function load() {
  if (inflight || tier !== "unknown" || !getToken()) return;
  inflight = apiFetch<{ tier: "free" | "pro" | "admin" }>("/ai/access")
    .then((r) => setTier(r.tier === "pro" || r.tier === "admin" ? r.tier : "free"))
    .catch(() => {
      /* stay unknown: never lock on a failed lookup, the server still enforces */
    })
    .finally(() => {
      inflight = null;
    });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  load();
  return () => {
    listeners.delete(fn);
  };
}

export function useAiAccess() {
  const t = useSyncExternalStore(subscribe, () => tier, () => "unknown" as AiTier);
  return { tier: t, locked: t === "free", paid: t === "pro" || t === "admin" };
}

/** True when the server refused because the account is on the Free plan. Also flips the UI to locked. */
export function isAiPaidOnly(err: unknown): boolean {
  const hit = err instanceof ApiError && err.status === 402 && (err.body as { code?: unknown } | undefined)?.code === "AI_PAID_ONLY";
  if (hit) setTier("free");
  return hit;
}

export const AI_UPGRADE_NOTE = "AI features are part of the Pro plan. Your free tools keep working.";

/** Opens the account menu's Upgrade dialog (ProfileMenu listens for this). */
export function openUpgrade() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("rb-open-upgrade"));
}

/** Test / sign-out hook. */
export function resetAiAccess() {
  tier = "unknown";
  inflight = null;
  emit();
}

if (typeof window !== "undefined") window.addEventListener("rb-session-cleared", resetAiAccess);
