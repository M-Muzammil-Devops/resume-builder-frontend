"use client";

import type { LimitHit } from "./limits";
import { guestFailed, guestStart } from "./guest";
import { ApiError } from "@/lib/api";

/** Guest version of startTask: null when allowed, else the limit that was hit (same contract as the signed-in path). */
export async function guestStartTask(
  tool: string,
  files: Array<{ size: number }>,
  feature: string | undefined,
  onTask: ((id: string) => void) | undefined,
  toHit: (err: unknown) => LimitHit | null
): Promise<LimitHit | null> {
  try {
    const r = await guestStart(tool, files, feature);
    onTask?.(r.taskId);
    return null;
  } catch (err) {
    const hit = toHit(err);
    if (hit) return hit;
    // bot check failed / unavailable, guest mode off, rate limited: shown as a plain message
    if (err instanceof ApiError) return { reason: "other", message: err.message, plan: "guest", upgrade: false };
    throw err;
  }
}

export const failTaskGuest = guestFailed;
