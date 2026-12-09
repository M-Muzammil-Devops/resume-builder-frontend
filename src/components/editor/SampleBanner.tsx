"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { countUneditedSamples, uneditedSampleValues } from "@/lib/sampleReminder";

/**
 * Phase 1: reminder that template text is sample text (names, employers, numbers and bullets) until the
 * user edits it. Untouched sample text is left out of PDF / DOCX / TXT exports.
 * Dismiss hides it for this resume in this browser tab session.
 */
export function SampleBanner({ documentId }: { documentId: string }) {
  const content = useEditorStore((s) => s.document?.content);
  const count = countUneditedSamples(content);
  const storeKey = `rb.sampleBanner.${documentId}`;
  const [hiddenFor, setHiddenFor] = useState<string | null>(() => {
    try {
      return typeof window !== "undefined" && sessionStorage.getItem(storeKey) === "1" ? storeKey : null;
    } catch {
      return null;
    }
  });
  const hidden = hiddenFor === storeKey;
  const cursor = useRef(0);

  /** Highlight every untouched sample text on the page for a moment and scroll to the next one. */
  const showMe = () => {
    const values = new Set(uneditedSampleValues(useEditorStore.getState().document?.content));
    if (!values.size) return;
    const norm = (t: string) => t.replace(/\s+/g, " ").trim();
    const els = Array.from(window.document.querySelectorAll<HTMLElement>(".resume-page .rb-editable")).filter((el) => values.has(norm(el.innerText || el.textContent || "")));
    if (!els.length) return;
    for (const el of els) {
      el.classList.remove("rb-sample-flash");
      void el.offsetWidth;
      el.classList.add("rb-sample-flash");
      window.setTimeout(() => el.classList.remove("rb-sample-flash"), 2600);
    }
    const target = els[cursor.current % els.length];
    cursor.current += 1;
    target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  };

  if (hidden || count === 0) return null;
  return (
    <div
      role="status"
      data-sample-banner
      className="rb-studio mx-3.5 mt-2.5 flex shrink-0 items-center gap-2.5 rounded-[10px] border-[1.5px] border-[#f59e0b] bg-[#fef3c7] px-3 py-2 text-[12.5px] font-semibold leading-snug text-[#78350f] max-[720px]:mx-auto max-[720px]:mt-2 max-[720px]:w-fit max-[720px]:max-w-[calc(100%-20px)] max-[720px]:rounded-full max-[720px]:px-3 max-[720px]:py-1 max-[720px]:text-[11.5px]"
    >
      <span aria-hidden className="flex-none text-[14px]">⚠️</span>
      <p className="m-0 flex-1">
        <span className="max-[720px]:hidden">This resume still has <strong className="font-extrabold">{count} sample {count === 1 ? "text" : "texts"}</strong>. Click any grey text and type your own.</span>
        <span className="hidden max-[720px]:inline">{count} sample {count === 1 ? "text" : "texts"} left. Tap grey text to replace.</span>
        <span className="sr-only"> Untouched sample text is left out of your PDF, DOCX and TXT.</span>
      </p>
      <button
        type="button"
        data-testid="sample-show-me"
        onClick={showMe}
        className="flex-none whitespace-nowrap rounded px-1 text-[12.5px] font-extrabold text-[#92400e] underline underline-offset-2 hover:bg-[#fde68a] max-[720px]:hidden"
      >
        Show me ›
      </button>
      <button
        type="button"
        aria-label="Hide sample text reminder"
        className="flex-none rounded p-0.5 hover:bg-[#fde9c3]"
        onClick={() => {
          setHiddenFor(storeKey);
          try {
            sessionStorage.setItem(storeKey, "1");
          } catch {
            /* ignore */
          }
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
}
