"use client";

import { applyQaTurnstileKey } from "./turnstile";
import { ApiError, apiFetch, getToken } from "@/lib/api";
import { failTaskGuest, guestStartTask } from "./limitsGuest";

export type PdfPlan = "guest" | "free" | "pro" | "admin";
export type ToolLimit = {
  live: boolean;
  enabled: boolean;
  multi: boolean;
  maxMb: number;
  maxFiles: number;
  perHour: number;
  usedThisHour: number;
  /** Seconds (at fetch time) until the oldest task of the hour expires. */
  resetInSec?: number;
  pro: { maxMb: number; maxFiles: number; perHour: number };
};
/** Tasks per rolling 24 h: guests (server count per device + IP) and Free accounts. */
export type DailyLimit = { limit: number; used: number; remaining?: number; resetInSec?: number };
export type PdfLimits = {
  plan: PdfPlan;
  daily?: DailyLimit;
  tools: Record<string, ToolLimit>;
  fetchedAt?: number;
  /** BUG-1601: Edit PDF > Edit Text. `allowed` false = Pro-only (Admin Settings) and the user is Free. */
  features?: { editText?: { proOnly: boolean; allowed: boolean } };
};

export type PdfFeature = "edit-text";

/** Why a task was blocked (drives the Upgrade popup text). */
export type LimitHit = {
  reason: "files" | "file_size" | "hourly" | "daily" | "pro_feature" | "unavailable" | "other";
  message: string;
  limit?: number;
  plan: PdfPlan;
  upgrade: boolean;
  /** Signed-out visitor over a limit: the dialog offers "Create a free account". */
  signup?: boolean;
  retryAfter?: number;
};

let cached: { at: number; value: PdfLimits } | null = null;

export async function fetchPdfLimits(fresh = false): Promise<PdfLimits> {
  if (!fresh && cached && Date.now() - cached.at < 20_000) return cached.value;
  // Signed out: the guest limits (same shape, plan "guest"). `enabled:false` = guest mode is off.
  if (!getToken()) {
    const g = await apiFetch<PdfLimits & { enabled?: boolean }>("/pdf-tools/guest/limits", { cache: "no-store" });
    if (g.enabled === false) throw new ApiError("Sign in to use the PDF tools.", 401, { code: "GUEST_DISABLED" });
    applyQaTurnstileKey((g as { turnstileSiteKey?: unknown }).turnstileSiteKey);
    const gv = { ...g, fetchedAt: Date.now() };
    cached = { at: Date.now(), value: gv };
    return gv;
  }
  const value = { ...(await apiFetch<PdfLimits>("/pdf-tools/limits", { cache: "no-store" })), fetchedAt: Date.now() };
  cached = { at: Date.now(), value };
  return value;
}

/** BUG-1754: drop the cached limits (after an admin change, or when the server said a tool is off). */
export function clearPdfLimitsCache() {
  cached = null;
}

const MB = 1024 * 1024;

/** Client pre-check (the server checks again and records the task). */
export function precheck(limits: PdfLimits, tool: string, files: Array<{ size: number }>, feature?: PdfFeature): LimitHit | null {
  const t = limits.tools[tool];
  if (!t) return null;
  const plan = limits.plan;
  const upgrade = plan === "free";
  const guest = plan === "guest";
  if (!t.live || !t.enabled) return { reason: "unavailable", message: "This tool is not available right now.", plan, upgrade: false };
  if (feature === "edit-text" && limits.features?.editText && !limits.features.editText.allowed) return editTextHit(plan);
  const maxFiles = t.multi ? t.maxFiles : 1;
  if (files.length > maxFiles) {
    return { reason: "files", limit: maxFiles, plan, upgrade, signup: guest, message: guest ? `Without an account you can use up to ${maxFiles} file${maxFiles === 1 ? "" : "s"} per task. A free account allows more.` : `Your ${planName(plan)} plan allows up to ${maxFiles} file${maxFiles === 1 ? "" : "s"} per task.` };
  }
  const big = files.find((f) => f.size > t.maxMb * MB);
  if (big) return { reason: "file_size", limit: t.maxMb, plan, upgrade, signup: guest, message: guest ? `Without an account, files can be up to ${t.maxMb} MB. A free account allows bigger files.` : `Your ${planName(plan)} plan allows files up to ${t.maxMb} MB.` };
  const d = limits.daily;
  if (d && d.limit > 0 && d.used >= d.limit) {
    const wait = d.resetInSec ? Math.max(1, Math.round(d.resetInSec - (Date.now() - (limits.fetchedAt ?? Date.now())) / 1000)) : undefined;
    return { reason: "daily", limit: d.limit, plan, upgrade, signup: guest, retryAfter: wait, message: guest ? `You've used your ${d.limit} free tasks for today. Create a free account to keep going.` : `You've used your ${d.limit} free tasks for today. Pro has no daily limit.` };
  }
  if (t.perHour > 0 && t.usedThisHour >= t.perHour) {
    const wait = t.resetInSec ? Math.max(1, Math.round(t.resetInSec - (Date.now() - (limits.fetchedAt ?? Date.now())) / 1000)) : undefined;
    return { reason: "hourly", limit: t.perHour, plan, upgrade, retryAfter: wait, message: `You've used this tool ${t.perHour} time${t.perHour === 1 ? "" : "s"} this hour, the limit on your ${planName(plan)} plan.` };
  }
  return null;
}

/** Upgrade popup for Edit Text when the admin made it Pro-only. */
export function editTextHit(plan: PdfPlan): LimitHit {
  return { reason: "pro_feature", message: "Edit Text (changing the existing text of a PDF) is part of Pro. Adding text, images and shapes stays free.", plan, upgrade: true };
}

export function planName(plan: PdfPlan) {
  return plan === "pro" ? "Pro" : plan === "admin" ? "Admin" : plan === "guest" ? "No account" : "Free";
}

/**
 * Asks the server to start a task: it checks the plan limits and records the task (no file is uploaded,
 * only file sizes). Returns null when allowed, else the limit that was hit.
 */
export async function startTask(tool: string, files: Array<{ size: number }>, feature?: PdfFeature, onTask?: (id: string) => void): Promise<LimitHit | null> {
  // Signed out: bot check + the server's daily guest quota (see guest.ts); same LimitHit contract as below.
  if (!getToken()) {
    const hit = await guestStartTask(tool, files, feature, onTask, limitHitFrom);
    if (!hit && cached?.value.daily) {
      cached.value.daily.used += 1;
      if (cached.value.daily.remaining !== undefined) cached.value.daily.remaining = Math.max(0, cached.value.daily.remaining - 1);
    }
    return hit;
  }
  try {
    const r = await apiFetch<{ taskId?: string | null }>("/pdf-tools/usage", { method: "POST", body: JSON.stringify({ tool, files: files.map((f) => ({ size: f.size })), ...(feature ? { feature } : {}) }) });
    if (cached?.value.tools[tool]) cached.value.tools[tool].usedThisHour += 1;
    if (r && typeof r === "object" && r.taskId) onTask?.(r.taskId);
    return null;
  } catch (err) {
    const hit = limitHitFrom(err);
    if (hit) return hit;
    throw err;
  }
}

/** BUG-1646: a browser task failed, give its hourly slot back (best effort; capped by the server). */
export async function failTask(tool: string, id: string): Promise<void> {
  if (!getToken()) {
    await failTaskGuest(id);
    if (cached?.value.daily) cached.value.daily.used = Math.max(0, cached.value.daily.used - 1);
    return;
  }
  try {
    await apiFetch(`/pdf-tools/usage/${encodeURIComponent(id)}/failed`, { method: "POST", body: "{}" });
    if (cached?.value.tools[tool]) cached.value.tools[tool].usedThisHour = Math.max(0, cached.value.tools[tool].usedThisHour - 1);
  } catch {
    /* the task keeps counting */
  }
}

/** Maps a PDF_LIMIT / PDF_TOOL_UNAVAILABLE / 429 API error to a LimitHit (else null). */
export function limitHitFrom(err: unknown): LimitHit | null {
  if (!(err instanceof ApiError)) return null;
  const b = (err.body && typeof err.body === "object" ? err.body : {}) as Record<string, unknown>;
  const plan = (b.plan as PdfPlan) || "free";
  if (b.code === "PDF_LIMIT") {
    const reason = b.reason === "files" || b.reason === "file_size" || b.reason === "hourly" || b.reason === "daily" || b.reason === "pro_feature" ? b.reason : "other";
    return { reason, message: err.message, limit: Number(b.limit) || undefined, plan, upgrade: Boolean(b.upgrade), signup: Boolean(b.signup), retryAfter: Number(b.retryAfter) || undefined };
  }
  if (b.code === "PDF_TOOL_UNAVAILABLE") {
    cached = null; // BUG-1517: switched off since the limits were loaded
    return { reason: "unavailable", message: err.message, plan, upgrade: false };
  }
  if (err.status === 429) return { reason: "other", message: err.message || "Too many requests. Please wait a minute.", plan, upgrade: false };
  return null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
}
