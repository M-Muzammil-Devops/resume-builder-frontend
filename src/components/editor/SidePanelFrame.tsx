"use client";

import { useRef, type ReactNode, type RefObject } from "react";
import { useDialogFocus } from "@/hooks/useDialogFocus";

const LABELS: Record<string, string> = {
  improve: "Improve text",
  templates: "Templates",
  design: "Design and font",
  share: "Share",
  guide: "Guided edit",
  ats: "ATS checker",
  rearrange: "Rearrange sections",
};

function PanelFocus({ boxRef }: { boxRef: RefObject<HTMLElement | null> }) {
  // BUG-1859: same focus rules as the Download dialog, but non-modal: focus moves in, Tab wraps inside the panel,
  // Esc / close gives focus back to the toolbar button that opened it. A click on the resume is left alone.
  useDialogFocus(boxRef, undefined, { modal: false });
  return null;
}

/** Wrapper for every editor side panel (Improve, ATS, Share, Guide, Design, Templates, Rearrange). */
export function SidePanelFrame({ panel, className, children }: { panel: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <aside ref={ref} role="dialog" aria-modal="false" aria-label={LABELS[panel] ?? "Panel"} data-panel={panel} className={className}>
      <PanelFocus key={panel === "templates" ? "design" : panel} boxRef={ref} />
      {children}
    </aside>
  );
}
