"use client";

/**
 * Cloudflare Turnstile for the signed-out PDF tools. One hidden widget (appearance "interaction-only": the visitor only
 * sees it when Cloudflare needs a click), a fresh single-use token per task. The script is added by our own bundle, so the
 * CSP's nonce + 'strict-dynamic' trusts it. No site key at build time = guest mode cannot run (the server also refuses).
 */
const SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim();
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Api = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove?: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Api;
  }
}

export const turnstileConfigured = SITE_KEY.length > 0;

/**
 * Cloudflare's always-pass TEST site key. The server sends it in /pdf-tools/guest/limits ONLY to a browser that holds a
 * valid QA token (QA link cookie or X-Pdf-Guest-Qa header), and then verifies with the matching test secret. Any other
 * value from the server is ignored, so this can never swap in a foreign key.
 */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
let qaKey: string | null = null;
export function applyQaTurnstileKey(key: unknown) {
  const next = key === TURNSTILE_TEST_SITE_KEY ? TURNSTILE_TEST_SITE_KEY : null;
  if (next === qaKey) return;
  qaKey = next;
  if (widget !== null && typeof window !== "undefined") {
    try {
      window.turnstile?.remove?.(widget);
    } catch {
      /* ignore */
    }
    widget = null;
  }
}
const siteKey = () => qaKey ?? SITE_KEY;

export class TurnstileError extends Error {
  constructor(message = "We could not run the security check. Reload the page and try again.") {
    super(message);
    this.name = "TurnstileError";
  }
}

let scriptFlight: Promise<Api> | null = null;
function loadScript(): Promise<Api> {
  if (typeof window === "undefined") return Promise.reject(new TurnstileError());
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptFlight ??= new Promise<Api>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = SRC;
    el.async = true;
    el.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new TurnstileError()));
    el.onerror = () => {
      scriptFlight = null;
      reject(new TurnstileError("The security check could not load. Check your connection (or an ad blocker) and try again."));
    };
    document.head.appendChild(el);
  });
  return scriptFlight;
}

let box: HTMLDivElement | null = null;
let widget: string | null = null;
let pending: { resolve: (t: string) => void; reject: (e: Error) => void; timer: number } | null = null;

function settle(fn: (p: NonNullable<typeof pending>) => void) {
  const p = pending;
  if (!p) return;
  pending = null;
  window.clearTimeout(p.timer);
  fn(p);
}

/** A fresh token (about 1-2 s when invisible). Rejects with a visitor-friendly TurnstileError. */
export async function getTurnstileToken(): Promise<string> {
  if (!siteKey()) throw new TurnstileError("PDF tools without an account are not available right now. Please sign in.");
  const api = await loadScript();
  settle((p) => p.reject(new TurnstileError())); // a previous attempt that never finished
  return new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => settle((p) => p.reject(new TurnstileError("The security check took too long. Please try again."))), 45_000);
    pending = { resolve, reject, timer };
    if (!box) {
      box = document.createElement("div");
      box.setAttribute("data-testid", "pdf-turnstile");
      box.style.cssText = "position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:2147483000;";
      document.body.appendChild(box);
    }
    if (widget === null) {
      widget = api.render(box, {
        sitekey: siteKey(),
        action: "pdf-guest",
        appearance: "interaction-only",
        retry: "auto",
        callback: (token: string) => settle((p) => p.resolve(token)),
        "error-callback": () => settle((p) => p.reject(new TurnstileError())),
        "timeout-callback": () => settle((p) => p.reject(new TurnstileError("The security check expired. Please try again."))),
        "expired-callback": () => undefined,
      });
    } else {
      api.reset(widget); // runs the check again and calls the same callbacks
    }
  });
}
