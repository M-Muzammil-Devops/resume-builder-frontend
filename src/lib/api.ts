/** Browser uses the Next proxy so a public tunnel works. Server calls the API directly. */
export function getApiUrl() {
  if (typeof window !== "undefined") return "/rb-api";
  return process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4000";
}

const TOKEN_KEY = "rb_token";
const REFRESH_KEY = "rb_refresh";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_KEY);
}

export function setToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
}

/**
 * BUG-1221: the /admin page guard cookie is HttpOnly and set by the API only for admins.
 * Call after the admin access token changes (login page bounce, console load).
 */
export async function refreshAdminCookie(opts: { force?: boolean } = {}): Promise<boolean> {
  // BUG-1931: the cookie only mirrors the access token, so one call per token is enough. Calls for the
  // same token share one request, and a token this tab already sent (e.g. the admin sign-in page just
  // before it opened the console) is not sent again.
  const token = getToken();
  const key = token ? tokenKey(token) : null;
  if (key && adminCookieFlight?.key === key) return adminCookieFlight.done;
  if (key && !opts.force && readAdminCookieMark() === key) return true;
  const done = apiFetch("/auth/admin/session", { method: "POST" }).then(
    () => {
      // apiFetch may have refreshed the token on the way; remember the token that was actually sent.
      const sent = getToken();
      if (sent) writeAdminCookieMark(tokenKey(sent));
      return true;
    },
    () => false,
  );
  adminCookieFlight = key ? { key, done } : null;
  void done.finally(() => {
    if (adminCookieFlight?.done === done) adminCookieFlight = null;
  });
  return done;
}

/** Marks the admin cookie as already set for this token (the admin sign-in response sets it). */
export function markAdminCookie(token: string) {
  writeAdminCookieMark(tokenKey(token));
}

const ADMIN_COOKIE_MARK = "rb_admin_cookie_for";
/** Only skip a resend right after one (e.g. sign-in page, then console); the API cookie lives 15 min. */
const ADMIN_COOKIE_MARK_MS = 60_000;
let adminCookieFlight: { key: string; done: Promise<boolean> } | null = null;

/** Short non-reversible fingerprint of a token (FNV-1a), so the token itself is not copied anywhere. */
function tokenKey(token: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${token.length}.${(h >>> 0).toString(36)}`;
}

function readAdminCookieMark(): string | null {
  try {
    const [key, at] = (window.sessionStorage.getItem(ADMIN_COOKIE_MARK) || "").split("|");
    const age = Date.now() - Number(at);
    return key && age >= 0 && age < ADMIN_COOKIE_MARK_MS ? key : null;
  } catch {
    return null;
  }
}

function writeAdminCookieMark(key: string) {
  try {
    window.sessionStorage.setItem(ADMIN_COOKIE_MARK, `${key}|${Date.now()}`);
  } catch {
    /* storage blocked: the next page load just asks again */
  }
}

export function setSession(token: string, refreshToken?: string) {
  setToken(token);
  if (typeof window === "undefined" || !refreshToken) return;
  localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearToken() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  try {
    sessionStorage.removeItem(ADMIN_COOKIE_MARK);
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new Event("rb-session-cleared"));
  // BUG-1731: saved Sign PDF signatures (rb_sigs:<user>) and the "remember" choice leave with the session.
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("rb_sigs:") || k === "rb_sigs_on" || k === "rb_sigs_off")) localStorage.removeItem(k);
    }
  } catch {
    /* storage blocked */
  }
}

export async function logoutSession() {
  const refreshToken = getRefreshToken();
  const token = getToken();
  try {
    await fetch(`${getApiUrl()}/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ refreshToken: refreshToken || undefined }),
    });
  } catch {
    /* still clear the local session */
  }
  clearToken();
}

let refreshFlight: Promise<boolean> | null = null;

async function refreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  const res = await fetch(`${getApiUrl()}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) {
    clearToken();
    return false;
  }
  const data = (await res.json()) as { token?: string; refreshToken?: string };
  if (!data.token || !data.refreshToken) {
    clearToken();
    return false;
  }
  setSession(data.token, data.refreshToken);
  return true;
}

/** One shared refresh for callers that hit /auth/* routes (those skip the automatic retry). */
export function tryRefreshSession(): Promise<boolean> {
  refreshFlight ??= refreshSession().finally(() => {
    refreshFlight = null;
  });
  return refreshFlight;
}

/** True when a JWT's `exp` is in the past (10 s skew). Unknown formats count as not expired. */
function tokenExpired(token: string | null | undefined): boolean {
  if (!token) return false;
  try {
    const part = token.split(".")[1];
    if (!part) return false;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
    return typeof json.exp === "number" && json.exp * 1000 < Date.now() + 10_000;
  } catch {
    return false;
  }
}

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  retried = false
): Promise<T> {
  const headers = new Headers(options.headers);

  // BUG-1523: an access token that has already expired is refreshed first (one shared refresh), so the
  // first signed-in page load does not fire a burst of 401s before the retry.
  if (!retried && !path.startsWith("/auth/") && tokenExpired(getToken()) && getRefreshToken()) {
    await tryRefreshSession();
  }
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const hasBody = options.body !== undefined && options.body !== null;
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (hasBody && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${getApiUrl()}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && !retried && !path.startsWith("/auth/")) {
    refreshFlight ??= refreshSession().finally(() => {
      refreshFlight = null;
    });
    if (await refreshFlight) return apiFetch<T>(path, options, true);
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/pdf") || contentType.includes("text/html")) {
    if (!res.ok) {
      throw new ApiError(`Request failed (${res.status})`, res.status);
    }
    return res as unknown as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const obj = typeof data === "object" && data ? (data as Record<string, unknown>) : null;
    const message =
      (typeof obj?.error === "string" && obj.error !== "Internal Server Error"
        ? obj.error
        : null) ||
      (typeof obj?.message === "string" ? obj.message : null) ||
      `Request failed (${res.status})`;
    // Prefer short user-facing text
    const short =
      message.includes("Email already")
        ? "Email already registered"
        : message.length > 120
          ? `Request failed (${res.status})`
          : message;
    throw new ApiError(short, res.status, data);
  }

  return data as T;
}

