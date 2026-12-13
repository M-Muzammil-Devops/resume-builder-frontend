"use client";

import { ApiError, getApiUrl, getToken, tryRefreshSession } from "@/lib/api";
import { takeGrant } from "./guest";

/**
 * BUG-1752: server tools (Repair, Protect, Unlock, Word / Excel to PDF) upload with XMLHttpRequest so the
 * user sees how far the upload is and about how long is left; `fetch` gives no upload progress, so a
 * 40 MB upload on a slow line looked frozen for minutes.
 */
export type UploadProgress = (note: string, fraction?: number) => void;

const MB = 1024 * 1024;
const mb = (n: number) => (n >= 10 * MB ? Math.round(n / MB).toString() : (n / MB).toFixed(1));

/** "about 25 s left" / "about 3 min left" (null until the speed is known). */
export function etaText(loaded: number, total: number, ms: number): string | null {
  if (ms < 1500 || loaded <= 0 || loaded >= total) return null;
  const left = ((total - loaded) / (loaded / ms)) / 1000;
  if (!Number.isFinite(left)) return null;
  return left < 60 ? `about ${Math.max(1, Math.round(left / 5) * 5)} s left` : `about ${Math.round(left / 60)} min left`;
}

/** Upload text for the progress panel: "Uploading 12 of 40 MB · about 25 s left". */
export function uploadNote(loaded: number, total: number, ms: number): string {
  const eta = etaText(loaded, total, ms);
  return `Uploading ${mb(loaded)} of ${mb(total)} MB${eta ? ` · ${eta}` : ""}`;
}

type Result = { status: number; bytes: Uint8Array; headers: (name: string) => string | null };

function send(path: string, form: FormData, onProgress: UploadProgress, processingNote: string): Promise<Result> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${getApiUrl()}${path}`);
    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    else {
      // Signed out: the single-use upload grant from /pdf-tools/guest/start (sent for /pdf-tools/run/<tool>)
      const tool = /^\/pdf-tools\/run\/([a-z-]+)$/.exec(path)?.[1];
      const grant = tool ? takeGrant(tool) : undefined;
      if (grant) xhr.setRequestHeader("X-Pdf-Grant", grant);
    }
    xhr.responseType = "arraybuffer";
    const t0 = Date.now();
    let last = 0;
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const now = Date.now();
      if (now - last < 250 && e.loaded < e.total) return;
      last = now;
      onProgress(uploadNote(e.loaded, e.total, now - t0), (e.loaded / e.total) * 0.8);
    };
    xhr.upload.onload = () => onProgress(processingNote, 0.85);
    const d0 = { at: 0 };
    xhr.onprogress = (e) => {
      if (!e.lengthComputable || e.total < 2 * MB) return;
      if (!d0.at) d0.at = Date.now();
      onProgress(`Downloading the result ${mb(e.loaded)} of ${mb(e.total)} MB`, 0.85 + (e.loaded / e.total) * 0.15);
    };
    xhr.onload = () => resolve({ status: xhr.status, bytes: new Uint8Array((xhr.response as ArrayBuffer) || new ArrayBuffer(0)), headers: (n) => xhr.getResponseHeader(n) });
    xhr.onerror = () => reject(new ApiError("The upload was interrupted. Check your connection and try again.", 0));
    xhr.ontimeout = () => reject(new ApiError("The upload took too long. Check your connection and try again.", 0));
    xhr.send(form);
  });
}

/**
 * POST a multipart form to the API with progress. Same errors as `apiFetch` (ApiError with the JSON
 * body, so plan-limit answers still open the Upgrade popup); an expired session is refreshed once.
 */
export async function uploadWithProgress(path: string, form: FormData, onProgress: UploadProgress, processingNote = "Processing on our server…"): Promise<Result> {
  let r = await send(path, form, onProgress, processingNote);
  if (r.status === 401 && (await tryRefreshSession())) r = await send(path, form, onProgress, processingNote);
  if (r.status >= 200 && r.status < 300) return r;
  let body: unknown = null;
  try {
    body = JSON.parse(new TextDecoder().decode(r.bytes));
  } catch {
    body = null;
  }
  const o = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  // nginx answers 429 itself (plain HTML, no JSON) when one network sends too many uploads in a minute.
  const fallback = r.status === 429 ? "Too many uploads from your network in a short time. Wait a minute and try again." : `Request failed (${r.status})`;
  const msg = typeof o.error === "string" && o.error !== "Internal Server Error" && o.error.length <= 160 ? o.error : fallback;
  throw new ApiError(msg, r.status, body);
}
