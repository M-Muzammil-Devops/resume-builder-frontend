"use client";
// LOCAL QA HARNESS ONLY - never committed.
import { useEffect, useState } from "react";
import { ResumeCanvas } from "@/components/resume/ResumeCanvas";
import { DesignPanel } from "@/components/editor/DesignPanel";
import { GuidePanel } from "@/components/editor/GuidePanel";
import { AtsPanel } from "@/components/editor/AtsPanel";
import { ColourDock } from "@/components/editor/ColourDock";
import { TemplatesPanel } from "@/components/editor/TemplatesPanel";
import { EditorShell } from "@/components/editor/EditorShell";
import { useEditorStore } from "@/store/editorStore";
import { useDocumentCss } from "@/hooks/useDocumentCss";
import { pageMarginsPx, isLetterPage } from "@/shared";
import { templatePreviewDocument } from "@/lib/templateFingerprint";
import { LANDING_TEMPLATES } from "@/lib/landingTemplates";
import { scrubPlaceholders, setProvenanceMode } from "@/lib/placeholders";
import { resumeToDocxBlob } from "@/lib/resumeDocx";

export default function Harness() {
  const setDocument = useEditorStore((s) => s.setDocument);
  const doc = useEditorStore((s) => s.document);
  const [mode, setMode] = useState("editor");
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const id = q.get("t") || "engineer-sky";
    setMode(q.get("mode") || "editor");
    const landing = LANDING_TEMPLATES.find((t) => t.id === id);
    const src = templatePreviewDocument(id, landing?.layoutKey);
    if (!src) return;
    const design = JSON.parse(q.get("d") || "{}");
    setProvenanceMode(false);
    let content = src.content;
    if (q.get("fx") === "qa") {
      const loc = q.get("loc") ?? "Very Long Location Name, Greater Metropolitan District, Region, Country";
      const nb = Number(q.get("nb") || 20);
      content = { ...content, sections: content.sections.map((sec) => {
        if (sec.type === "experience") return { ...sec, items: sec.items.slice(0, 2).map((it, i) => ({ ...it, title: i ? "QA Analyst" : "Senior QA Engineer", company: i ? "Globex" : "Acme Corporation International Holdings Limited", location: i ? "London, UK" : loc, startDate: i ? "2019-02" : "2022-01", endDate: i ? "2020-11" : "Present", bullets: Array.from({ length: i ? 4 : nb }, (_, k) => `Built regression suite number ${k + 1} covering checkout, search and payments, cutting escaped defects by ${10 + k}%.`) })) };
        if (sec.type === "education") return { ...sec, items: sec.items.slice(0, 1).map((it) => ({ ...it, startDate: "2010-01", endDate: "2011-01" })) };
        return sec;
      }) } as typeof content;
    }
    setDocument(scrubPlaceholders({ ...src, content, design: { ...src.design, ...design } }));
    (window as unknown as Record<string, unknown>).__rbDocx = async () => {
      const d = useEditorStore.getState().document!;
      const blob = await resumeToDocxBlob(d);
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = ""; for (const b of buf) s += String.fromCharCode(b);
      return btoa(s);
    };
    (window as unknown as Record<string, unknown>).__rbStore = useEditorStore;
    (window as unknown as Record<string, unknown>).__rbDesign = () => useEditorStore.getState().document?.design;
  }, [setDocument]);
  const m = pageMarginsPx(doc?.design);
  const banner = doc?.design.headerStyle === "banner";
  const letter = isLetterPage(doc?.design.pageSize);
  const printCss = (doc && mode === "print" ? `
    @page { size: ${letter ? "8.5in 11in" : "A4"}; margin: ${m.y}px 0; }
    html, body { margin: 0 !important; }
    [data-print-ready] .resume-sheet-host { min-height: 0 !important; }
    [data-print-ready] .resume-page { padding: ${banner ? `0 0` : `0 ${m.x}px`} !important; min-height: 0 !important; box-decoration-break: clone; -webkit-box-decoration-break: clone; box-shadow: none !important; }
        /* BUG-1290 / BUG-1828: long sections split between entries, and a long entry splits between its
           bullets. Short entries (up to 5 bullets) stay whole; a heading stays with its first entry and an
           entry's title/company lines stay with its first bullet. */
        .rb-section-hit.group\\/header, .rb-section-hit:not(:has(.rb-entry)), .rb-entry:not(:has(li:nth-child(6))), li, p, h2, h3, table, tr { break-inside: avoid; page-break-inside: avoid; }
        h2, h3, .rb-section-hit > :first-child { break-after: avoid; page-break-after: avoid; }
        .rb-entry :is(ul, ol) > li:first-child { break-before: avoid; page-break-before: avoid; }
        /* BUG-1824: positioned layers paint (and so reach the PDF text layer) after normal text. Making every
           in-flow element positioned with no z-index keeps the PDF text in document order. */
        [data-print-ready] .resume-page *:not(.absolute):not(.fixed):not(.sticky):not(:has(.absolute)) { position: relative; }
        [data-print-ready] .resume-page *:not(.absolute):not(.fixed) { z-index: auto !important; }
        [data-print-ready] .resume-page .rb-col-main { z-index: 1 !important; }
        [data-print-ready] .resume-page .rb-branding { z-index: 2 !important; }
        /* BUG-1829: the branding line takes no height, so it can never start a page of its own. */
        [data-print-ready] .rb-branding { height: 0; margin-top: -16px !important; overflow: visible; top: 22px; line-height: 12px; break-before: avoid; page-break-before: avoid; }
    [data-page-push] { margin-top: var(--rb-base-mt, 0px) !important; }
    input::placeholder, textarea::placeholder { color: transparent !important; }
    [data-placeholder]:empty::before { content: none !important; }
  ` : "");
  if (!doc) return <p>loading</p>;
  const finalCss = typeof window !== "undefined" && location.search.includes("noorder") ? printCss.replace(/\[data-print-ready\] \.resume-page \*[^\n]*\n/g, "") : printCss;
  if (mode === "shell") return doc ? <EditorShell documentId={doc.id} /> : null;
  if (mode === "print") return <div data-print-ready><ResumeCanvas readOnly /><Css css={finalCss} /></div>;
  return (
    <div style={{ display: "flex", gap: 16, background: "#e5e7eb", minHeight: "100vh" }}>
      {mode === "templates" && <div style={{ position: "fixed", bottom: 24, left: "55%", zIndex: 50 }}><ColourDock /></div>}
      <div style={{ width: mode === "guide" ? "min(560px, 100vw)" : mode === "ats" ? "min(400px, 100vw)" : mode === "templates" ? 300 : 380, height: "100vh", position: "sticky", top: 0 }}>{mode === "guide" ? <GuidePanel /> : mode === "ats" ? <AtsPanel /> : mode === "templates" ? <TemplatesPanel /> : <DesignPanel />}</div>
      <div style={{ padding: 24 }}><ResumeCanvas /></div>
    </div>
  );
}

function Css({ css }: { css: string }) {
  useDocumentCss(css);
  return null;
}
