"use client";

import { useEffect, useState } from "react";
import { getToken } from "@/lib/api";
import { pdfToolHref } from "@/components/nav/tools";

/** null until mounted (server render = logged out links), then true/false. */
export function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    const f = requestAnimationFrame(() => setSignedIn(Boolean(getToken())));
    return () => cancelAnimationFrame(f);
  }, []);
  return signedIn;
}

/**
 * Where a tool card goes: live tools run in the dashboard; logged-out visitors use the tool on its public page when
 * guest mode is on, otherwise they go to login first (then straight to the tool); "Soon" tools open their public page.
 */
export function toolLink(slug: string, live: boolean, signedIn: boolean | null, inApp = false, guestOn = false): string {
  if (!live) return inApp ? `${pdfToolHref(slug)}` : `/tools/pdf/${slug}`;
  if (inApp || signedIn) return pdfToolHref(slug);
  // Signed out and guest mode is on: the public tool page opens the tool itself (no login first).
  if (guestOn) return `/tools/pdf/${slug}#use`;
  return `/login?next=${encodeURIComponent(pdfToolHref(slug))}`;
}
