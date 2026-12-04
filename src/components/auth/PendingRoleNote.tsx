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
const snapshot = () => {
  const p = readPendingRole();
  return p ? pendingRoleLabel(p) : "";
};

/** Phase 1: tells the visitor their landing role template is saved and opens after sign-up / log-in. */
export function PendingRoleNote({ className, mode }: { className?: string; mode: "register" | "login" }) {
  const label = useSyncExternalStore(subscribe, snapshot, () => "");
  if (!label) return null;
  return (
    <p className={className} data-pending-role={label} role="status">
      {mode === "register"
        ? `Your ${label} template is saved. Create an account and it opens in your editor.`
        : `Your ${label} template is saved. Log in and it opens in your editor.`}
    </p>
  );
}
