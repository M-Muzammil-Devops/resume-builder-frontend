"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TOUR_DONE_KEY, TOUR_PENDING_KEY } from "@/lib/firstRun";
import { useEditorStore } from "@/store/editorStore";

export const TOUR_EVENT = "rb-start-tour";

const STEPS = [
  { target: "[data-testid=tool-guided]", title: "Start with Guided edit", body: "It asks one simple question at a time, so you never stare at a blank page." },
  { target: ".editor-canvas-frame", title: "Click any text to edit", body: "Sample text from the template is only a hint. Click it and type your own. Changes save automatically." },
  { target: "[data-testid=tool-design]", title: "Pick a look", body: "Design & Font opens on six ready looks. One tap changes the style, never your text." },
  { target: "[data-testid=tool-ats]", title: "Check your ATS score", body: "See how job portals read your resume, and what to fix first." },
] as const;

type Box = { top: number; left: number; width: number; height: number };

function find(sel: string): HTMLElement | null {
  const els = Array.from(document.querySelectorAll<HTMLElement>(sel));
  return els.find((e) => e.getBoundingClientRect().width > 0) ?? null;
}

/** Four skippable steps, shown once after the first-run wizard. Also ?tour=1 and the profile menu ("Take the tour"). */
export function EditorTour() {
  const [step, setStep] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const docId = useEditorStore((s) => s.document?.id ?? null);

  const finish = useCallback(() => {
    setStep(null);
    try {
      localStorage.setItem(TOUR_DONE_KEY, "1");
      sessionStorage.removeItem(TOUR_PENDING_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const start = useCallback(() => {
    if (window.innerWidth > 720) setActivePanel("guide");
    setStep(0);
  }, [setActivePanel]);

  // BUG-1849: auto-start once the resume is loaded: a wizard-made resume (pending id) or ?tour=1.
  const askedByLink = useRef<boolean | null>(null);
  useEffect(() => {
    if (!docId) return;
    let auto = false;
    try {
      if (askedByLink.current === null) {
        const q = new URLSearchParams(window.location.search);
        askedByLink.current = q.get("tour") === "1";
        if (askedByLink.current) {
          q.delete("tour");
          const rest = q.toString();
          window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
        }
      }
      if (askedByLink.current) auto = true;
      const pending = sessionStorage.getItem(TOUR_PENDING_KEY);
      if (pending && (pending === docId || pending === "1")) auto = true;
    } catch {
      /* ignore */
    }
    const t = auto
      ? window.setTimeout(() => {
          askedByLink.current = false;
          start();
        }, 900)
      : undefined;
    return () => {
      if (t) window.clearTimeout(t);
    };
  }, [docId, start]);

  useEffect(() => {
    const onEvent = () => start();
    window.addEventListener(TOUR_EVENT, onEvent);
    return () => window.removeEventListener(TOUR_EVENT, onEvent);
  }, [start]);

  const measure = useCallback(() => {
    if (step === null) return;
    const el = find(STEPS[step].target);
    if (!el) {
      setBox(null);
      return;
    }
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    const r = el.getBoundingClientRect();
    setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step]);

  useLayoutEffect(() => {
    const t = window.setTimeout(measure, 60);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, finish]);

  if (step === null) return null;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  const W = Math.min(300, window.innerWidth - 24);
  const canvas = s.target.includes("canvas");
  const top = box ? (canvas ? box.top + 56 : Math.min(box.top + box.height + 12, window.innerHeight - 190)) : 120;
  const left = box ? Math.max(12, Math.min(canvas ? box.left + box.width / 2 - W / 2 : box.left, window.innerWidth - W - 12)) : 12;

  return (
    <div className="fixed inset-0 z-[70]" data-testid="tour" role="dialog" aria-modal="false" aria-label="Editor tour">
      <div className={box ? "absolute inset-0" : "absolute inset-0 bg-slate-900/40"} onClick={finish} />
      {box && (
        <div
          className="pointer-events-none absolute rounded-lg ring-2 ring-white"
          style={{ top: box.top - 4, left: box.left - 4, width: box.width + 8, height: Math.min(box.height + 8, canvas ? 120 : 9999), boxShadow: "0 0 0 9999px rgba(15,23,42,0.35)" }}
        />
      )}
      <div className="rb-studio absolute rounded-xl bg-white p-4 shadow-2xl" style={{ top, left, width: W }}>
        <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#4338ca]" data-testid="tour-count">
          Tour · step {step + 1} of {STEPS.length}
        </div>
        <div className="mt-1 text-[15px] font-bold text-slate-900">{s.title}</div>
        <p className="mt-1 text-[12.5px] leading-snug text-slate-600">{s.body}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1" aria-hidden>
            {STEPS.map((_, i) => (
              <span key={i} className={i === step ? "h-1.5 w-1.5 rounded-full bg-[#4338ca]" : "h-1.5 w-1.5 rounded-full bg-slate-300"} />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" data-testid="tour-skip" onClick={finish} className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-100">
              Skip tour
            </button>
            {step > 0 && (
              <button type="button" data-testid="tour-back" onClick={() => setStep(step - 1)} className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-100">
                Back
              </button>
            )}
            <button
              type="button"
              data-testid="tour-next"
              autoFocus
              onClick={() => (last ? finish() : setStep(step + 1))}
              className="rounded-lg bg-[#16a34a] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#15803d]"
            >
              {last ? "Done" : "Next →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
