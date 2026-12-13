"use client";
import { useSyncExternalStore } from "react";
import { ApiError, apiFetch, getToken } from "@/lib/api";

/**
 * AI (Gemini) is paid-only. The server is the gate (402 AI_PAID_ONLY, no Gemini call); this only decides what the UI shows:
 * a Pro lock + upgrade prompt for Free accounts instead of a button that fails. Unknown (offline / not loaded) never locks.
 */
export type AiTier = "free" | "pro" | "admin" | "unknown";

let tier: AiTier = "unknown";
export type AiInfo = { tier: AiTier; dailyLimit: number; used: number; remaining: number; resetsAt: string | null };
let info: AiInfo = { tier: "unknown", dailyLimit: 0, used: 0, remaining: 0, resetsAt: null };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function setTier(next: AiTier) {
  if (tier === next) return;
  tier = next;
  if (next === "free") info = { tier: "free", dailyLimit: 0, used: 0, remaining: 0, resetsAt: info.resetsAt };
  else if (next === "unknown") info = { tier: "unknown", dailyLimit: 0, used: 0, remaining: 0, resetsAt: null };
  emit();
}

type AccessBody = { tier: "free" | "pro" | "admin"; dailyLimit?: number; used?: number; remaining?: number; resetsAt?: string };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

function apply(r: AccessBody) {
  const t: AiTier = r.tier === "pro" || r.tier === "admin" ? r.tier : "free";
  info = { tier: t, dailyLimit: num(r.dailyLimit), used: num(r.used), remaining: num(r.remaining), resetsAt: typeof r.resetsAt === "string" ? r.resetsAt : null };
  tier = t;
  emit();
}

function load() {
  if (inflight || tier !== "unknown" || !getToken()) return;
  inflight = apiFetch<AccessBody>("/ai/access")
    .then(apply)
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

/** Tier plus today's AI allowance ("AI: Pro · 26/30 left today"). */
export function useAiInfo(): AiInfo {
  return useSyncExternalStore(subscribe, () => info, () => info);
}

/** Re-read the allowance (after an AI run). */
export function refreshAiAccess() {
  if (inflight || !getToken()) return;
  inflight = apiFetch<AccessBody>("/ai/access")
    .then(apply)
    .catch(() => undefined)
    .finally(() => {
      inflight = null;
    });
}

/** Short label for the panel and the Upgrade dialog. Null while unknown. */
export function aiInfoLabel(i: AiInfo): string | null {
  if (i.tier === "unknown") return null;
  if (i.tier === "free") return "AI: Free plan · not included (Pro only)";
  const plan = i.tier === "admin" ? "Admin" : "Pro";
  return `AI: ${plan} · ${i.remaining}/${i.dailyLimit} left today`;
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
  info = { tier: "unknown", dailyLimit: 0, used: 0, remaining: 0, resetsAt: null };
  inflight = null;
  emit();
}

if (typeof window !== "undefined") window.addEventListener("rb-session-cleared", resetAiAccess);
