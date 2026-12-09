"use client";

import type { RefObject } from "react";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useEscapeClose } from "@/hooks/useEscapeClose";

/** Drop inside a conditionally rendered dialog: focus in on open, Tab trapped, focus back on close. */
export function FocusGuard({ boxRef, initial, returnTo, modal }: { boxRef: RefObject<HTMLElement | null>; initial?: string; returnTo?: string | string[]; modal?: boolean }) {
  useDialogFocus(boxRef, initial, { returnTo, modal });
  return null;
}

/** Esc closes this small dialog (window capture, so the editor's own Esc handler cannot swallow it). */
export function EscClose({ onClose }: { onClose: () => void }) {
  useEscapeClose(onClose);
  return null;
}
