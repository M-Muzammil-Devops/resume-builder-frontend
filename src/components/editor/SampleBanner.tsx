"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { countUneditedSamples } from "@/lib/sampleReminder";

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

  if (hidden || count === 0) return null;
  return (
    <div
      role="status"
      data-sample-banner
      className="flex items-start gap-3 border-b border-[#f0d9a8] bg-[#fff8e8] px-4 py-2.5 text-[13px] leading-snug text-[#7a4f0e]"
    >
      <span aria-hidden className="mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#f6c66b] text-[12px] font-bold text-[#5c3a06]">!</span>
      <p className="m-0 flex-1">
        <strong className="font-semibold">This resume still has {count} sample {count === 1 ? "text" : "texts"}.</strong>{" "}
        Names, employers, numbers and bullets come from the template. Click any text to replace it with your own details.
        Unedited sample text is left out of your PDF, DOCX and TXT.
      </p>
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
