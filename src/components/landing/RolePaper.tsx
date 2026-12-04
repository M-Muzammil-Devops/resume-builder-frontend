"use client";

import { useEffect, useMemo, useRef } from "react";
import { ResumeCanvas } from "@/components/resume/ResumeCanvas";
import { useEditorStore } from "@/store/editorStore";
import { setProvenanceMode } from "@/lib/placeholders";
import { buildRoleDocument, roleSectionLabels } from "@/lib/roleTemplates";
import type { ResumeDocument } from "@/shared";

/** One section box in template pixels (794 px wide sheets): [label, top, height, left, width]. */
export type PaperSec = [label: string, top: number, height: number, left: number, width: number];
export type PaperInfo = { key: string; sheets: number; secs: PaperSec[] };

/** Editor canvas geometry: A4 sheet 1123 px tall, 36 px gap between sheets. */
export const SHEET_H = 1123;
export const SHEET_GAP = 36;
export const SHEET_W = 794;

const ORDER = ["header", "summary", "experience", "projects", "achievements", "skills", "education", "certifications", "languages"];
const rank = (id: string) => {
  const i = ORDER.indexOf(id);
  return i < 0 ? ORDER.length : i;
};

/**
 * Phase 1: the landing preview renders the role template with the editor's own ResumeCanvas (read-only),
 * so the visitor sees crisp, real text and exactly what the editor will open. Loaded lazily.
 */
export default function RolePaper({ roleKey, onInfo }: { roleKey: string; onInfo?: (info: PaperInfo) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const setDocument = useEditorStore((s) => s.setDocument);
  const storeDoc = useEditorStore((s) => s.document);
  const source = useMemo<ResumeDocument | null>(() => {
    const doc = buildRoleDocument(roleKey);
    if (!doc) return null;
    return {
      id: `role-preview-${roleKey}`,
      title: doc.title,
      templateId: doc.templateId,
      layoutKey: doc.layoutKey,
      content: doc.content,
      design: doc.design,
      isComplete: false,
    } as ResumeDocument;
  }, [roleKey]);

  const ready = Boolean(source && storeDoc?.id === source.id);

  useEffect(() => {
    if (!source || useEditorStore.getState().document?.id === source.id) return;
    // Show the sample text as written (the editor opens it the same way); exports strip it until edited.
    setProvenanceMode(true);
    setDocument(source);
  }, [source, setDocument]);

  const infoRef = useRef(onInfo);
  useEffect(() => {
    infoRef.current = onInfo;
  });

  useEffect(() => {
    if (!ready) return;
    let off = false;
    const labels = roleSectionLabels(roleKey);
    const report = () => {
      const host = hostRef.current?.querySelector<HTMLElement>(".resume-sheet-host");
      if (off || !host || !infoRef.current) return;
      const box = host.getBoundingClientRect();
      const scale = box.width ? host.offsetWidth / box.width : 1; // undo the CSS scale of the preview
      const sheets = Math.max(1, host.querySelectorAll(".resume-sheet").length);
      // Read-only sections carry data-rb-sid; the header block carries data-section-id.
      const SEL = "[data-rb-sid], [data-section-id]";
      const secs: PaperSec[] = [...host.querySelectorAll<HTMLElement>(SEL)]
        .filter((el) => el.offsetHeight > 0 && !el.parentElement?.closest(SEL))
        .map((el) => {
          const r = el.getBoundingClientRect();
          const id = el.dataset.rbSid || el.dataset.sectionId || "";
          const isHeader = id === "header" || el.dataset.rbType === "header";
          const h = el.querySelector("h2, h3");
          const label = isHeader ? "Header" : (labels[id] || h?.textContent || id).trim();
          return { id, sec: [label, Math.round((r.top - box.top) * scale), Math.round(r.height * scale), Math.round((r.left - box.left) * scale), Math.round(r.width * scale)] as PaperSec };
        })
        // Reading order for the sections rail (two-column juniors list the main column first).
        .sort((a, b) => rank(a.id) - rank(b.id) || a.sec[1] - b.sec[1])
        .map((x) => x.sec);
      infoRef.current({ key: roleKey, sheets, secs });
    };
    const t1 = window.setTimeout(report, 60);
    const t2 = window.setTimeout(report, 600);
    void document.fonts?.ready.then(() => window.setTimeout(report, 60));
    return () => {
      off = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [ready, roleKey]);

  if (!source) return null;
  return (
    <div ref={hostRef} data-role-paper={roleKey} style={{ width: SHEET_W }}>
      {ready ? <ResumeCanvas readOnly /> : null}
    </div>
  );
}
