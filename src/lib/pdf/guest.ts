"use client";

import { ApiError, apiFetch, getToken } from "@/lib/api";
import { getTurnstileToken, TurnstileError } from "./turnstile";

/**
 * Signed-out ("guest") PDF tools. A task is started with POST /pdf-tools/guest/start (bot check + the server-side daily
 * quota). Browser tools only need the count. Server tools (Repair, Protect, Unlock, Word/Excel to PDF) also get a
 * single-use upload grant that the upload sends as X-Pdf-Grant.
 */
export const isGuestSession = () => !getToken();

export type GuestDaily = { limit: number; used: number; remaining: number; resetInSec: number };

const grants = new Map<string, string>();

/** Starts a guest task. Throws ApiError (PDF_LIMIT etc.) or TurnstileError. Returns the task id. */
export async function guestStart(tool: string, files: Array<{ size: number }>, feature?: string): Promise<{ taskId: string; daily?: GuestDaily }> {
  let token: string;
  try {
    token = await getTurnstileToken();
  } catch (e) {
    throw e instanceof TurnstileError ? new ApiError(e.message, 403, { code: "TURNSTILE_FAILED" }) : e;
  }
  const r = await apiFetch<{ taskId: string; grant?: string; daily?: GuestDaily }>("/pdf-tools/guest/start", {
    method: "POST",
    body: JSON.stringify({ tool, files: files.map((f) => ({ size: f.size })), ...(feature ? { feature } : {}), turnstileToken: token }),
  });
  if (r.grant) grants.set(tool, r.grant);
  return { taskId: r.taskId, daily: r.daily };
}

/** The upload grant for this tool (once). */
export function takeGrant(tool: string): string | undefined {
  const g = grants.get(tool);
  grants.delete(tool);
  return g;
}

export async function guestFailed(taskId: string): Promise<void> {
  try {
    await apiFetch(`/pdf-tools/guest/usage/${encodeURIComponent(taskId)}/failed`, { method: "POST", body: "{}" });
  } catch {
    /* the task keeps counting */
  }
}

/**
 * For a server call made outside useTask (the password prompt in browser tools): starts a guest task and returns the
 * grant header; `{}` for a signed-in user (their own plan limits apply on the server).
 */
export async function runHeaders(tool: string, file: { size: number }): Promise<Record<string, string>> {
  if (!isGuestSession()) return {};
  await guestStart(tool, [file]);
  const g = takeGrant(tool);
  return g ? { "X-Pdf-Grant": g } : {};
}
