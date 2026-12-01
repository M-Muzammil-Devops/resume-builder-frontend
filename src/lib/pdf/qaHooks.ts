/**
 * QA test hook (client only, this tab only): `?qa_noshaper=1` makes the Urdu / Arabic text shaper count as
 * "did not load" in Edit PDF, so the refused-save path (nothing saved, no hourly task used) can be checked
 * live. Kept in sessionStorage so it survives in-app navigation; `?qa_noshaper=0` clears it. Never sent to
 * the server and has no effect on other tabs or users.
 */
const KEY = "rb_qa_noshaper";

export function qaNoShaper(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const v = new URLSearchParams(window.location.search).get("qa_noshaper");
    if (v === "1") sessionStorage.setItem(KEY, "1");
    else if (v === "0") sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
