"use client";

import { useSyncExternalStore } from "react";
import { PENDING_ROLE_KEY, pendingRoleLabel, readPendingRole } from "@/lib/pendingRole";

const subscribe = (cb: () => void) => {
  const on = (e: StorageEvent) => {
    if (!e.key || e.key === PENDING_ROLE_KEY) cb();
  };
  window.addEventListener("storage", on);
  return () => window.removeEventListener("storage", on);
};
/** "" = nothing pending; "\u0000" = pending but no usable name (neutral wording). */
const snapshot = () => {
  const p = readPendingRole();
  return p ? pendingRoleLabel(p) || "\u0000" : "";
};

/** Phase 1: tells the visitor their landing role template is saved and opens after sign-up / log-in. */
export function PendingRoleNote({ className, mode }: { className?: string; mode: "register" | "login" }) {
  const label = useSyncExternalStore(subscribe, snapshot, () => "");
  if (!label) return null;
  const named = label !== "\u0000";
  const lead = named ? `Your “${label}” template is saved.` : "Your template is saved.";
  return (
    <p className={className} data-pending-role={named ? label : ""} role="status">
      {mode === "register" ? `${lead} Create an account and it opens in your editor.` : `${lead} Log in and it opens in your editor.`}
    </p>
  );
}
