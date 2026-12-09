"use client";

import type { RefObject } from "react";
import { useDialogFocus } from "@/hooks/useDialogFocus";

/** Drop inside a conditionally rendered dialog: focus in on open, Tab trapped, focus back on close. */
export function FocusGuard({ boxRef, initial, returnTo, modal }: { boxRef: RefObject<HTMLElement | null>; initial?: string; returnTo?: string | string[]; modal?: boolean }) {
  useDialogFocus(boxRef, initial, { returnTo, modal });
  return null;
}
