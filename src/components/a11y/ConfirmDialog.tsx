"use client";

import { useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useEscapeClose } from "@/hooks/useEscapeClose";

/**
 * In-page replacement for window.confirm() / window.alert(): same look everywhere, focus moves in, Tab stays inside,
 * Esc / Cancel resolves false, focus goes back to the control that asked. Mounted on demand (no layout change needed).
 */
type Req = { opener?: HTMLElement | null; title: string; body?: string; confirmLabel?: string; cancelLabel?: string | null; danger?: boolean; resolve: (ok: boolean) => void };

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const queue: Req[] = [];

function render() {
  if (typeof document === "undefined") return;
  if (!host) {
    host = document.createElement("div");
    host.setAttribute("data-confirm-host", "");
    document.body.appendChild(host);
    root = createRoot(host);
  }
  const cur = queue[0];
  root!.render(cur ? <Dialog key={queue.length + cur.title} req={cur} /> : null);
}

function done(ok: boolean) {
  const cur = queue.shift();
  render();
  cur?.resolve(ok);
}

function Dialog({ req }: { req: Req }) {
  const box = useRef<HTMLDivElement>(null);
  const alertOnly = req.cancelLabel === null;
  // BUG-1867: every confirm starts on Cancel (the safe choice); an alert starts on OK. BUG-1864: focus goes back to the asking control.
  useDialogFocus(box, alertOnly ? "[data-primary]" : "[data-testid=confirm-cancel]", { opener: req.opener });
  useEscapeClose(() => done(false));
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/45 p-4" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && done(false)}>
      <div
        ref={box}
        role={alertOnly ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby="rb-confirm-title"
        aria-describedby={req.body ? "rb-confirm-body" : undefined}
        data-testid="confirm-dialog"
        className="w-full max-w-sm whitespace-normal rounded-2xl bg-white p-5 text-slate-800 shadow-2xl"
      >
        <h2 id="rb-confirm-title" className="text-[15px] font-bold text-slate-900">{req.title}</h2>
        {req.body && <p id="rb-confirm-body" className="mt-1.5 text-[13px] leading-snug text-slate-600">{req.body}</p>}
        <div className="mt-4 flex justify-end gap-2">
          {!alertOnly && (
            <button type="button" data-testid="confirm-cancel" onClick={() => done(false)} className="rounded-lg px-3 py-2 text-[13px] font-semibold text-slate-600 hover:bg-slate-100">
              {req.cancelLabel ?? "Cancel"}
            </button>
          )}
          <button
            type="button"
            data-primary
            data-testid="confirm-ok"
            onClick={() => done(true)}
            className={req.danger ? "rounded-lg bg-rose-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-rose-700" : "rounded-lg bg-[#1e1b4b] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#2e2a6b]"}
          >
            {req.confirmLabel ?? (alertOnly ? "OK" : "Continue")}
          </button>
        </div>
      </div>
    </div>
  );
}

function activeControl(): HTMLElement | null {
  const a = document.activeElement;
  return a instanceof HTMLElement && a !== document.body ? a : null;
}

export function confirmDialog(opts: { title: string; body?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean }): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  return new Promise((resolve) => {
    queue.push({ ...opts, opener: activeControl(), resolve });
    if (queue.length === 1) render();
  });
}

/** In-page alert (one OK button). */
export function noticeDialog(title: string, body?: string): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
    queue.push({ opener: activeControl(), title, body, cancelLabel: null, confirmLabel: "OK", resolve: () => resolve() });
    if (queue.length === 1) render();
  });
}
