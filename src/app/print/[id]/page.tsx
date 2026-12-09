"use client";

import { use, useEffect, useState, Suspense } from "react";
import { ResumeCanvas } from "@/components/resume/ResumeCanvas";
import { useEditorStore } from "@/store/editorStore";
import type { ResumeDocument } from "@/shared";
import { PAPER_COLORS } from "@/lib/paper";
import { useDocumentCss } from "@/hooks/useDocumentCss";
import { scrubPlaceholders, setProvenanceMode } from "@/lib/placeholders";
import { hasSampleMarks, isLetterPage, pageMarginsPx } from "@/shared";

declare global {
  interface Window {
    __RB_PRINT_TOKEN__?: string;
  }
}

/**
 * BUG-1100: the PDF renderer injects a short-lived token into the page before it loads.
 * It is never read from the URL, so no link on the page can carry it into the PDF.
 */
function printToken(): string {
  if (typeof window === "undefined") return "";
  return typeof window.__RB_PRINT_TOKEN__ === "string" ? window.__RB_PRINT_TOKEN__ : "";
}

function PrintView({ id }: { id: string }) {
  const [token] = useState(printToken);
  const setDocument = useEditorStore((s) => s.setDocument);
  const resumeDoc = useEditorStore((s) => s.document);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Missing print token");
      return;
    }
    let cancel = false;
    async function load() {
      const res = await fetch(`/rb-api/resumes/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        if (!cancel) setError(`Could not load resume (HTTP ${res.status})`);
        return;
      }
      const data = (await res.json()) as { resume: ResumeDocument };
      // BUG-1240b: this page only renders the export, so typed text is never treated as a placeholder.
      setProvenanceMode(hasSampleMarks(data.resume.content));
      if (!cancel) setDocument(scrubPlaceholders(data.resume));
    }
    load().catch(() => {
      if (!cancel) setError("Could not load resume (network error)");
    });
    return () => {
      cancel = true;
    };
  }, [id, token, setDocument]);

  const letter = isLetterPage(resumeDoc?.design.pageSize);
  // BUG-506: the page (margins included) uses the paper colour the user picked.
  const paper = PAPER_COLORS[resumeDoc?.design.background || "white"] || "#ffffff";
  const margins = pageMarginsPx(resumeDoc?.design);
  const pagePad = margins.y;

  const banner = resumeDoc?.design.headerStyle === "banner";
  // BUG-050 / BUG-506: page margins are padding that repeats on every printed page
  // (box-decoration-break: clone), so each page gets the same top/bottom margin and the
  // paper colour reaches the page edge. This style comes after ResumeCanvas's own
  // @page rule so it wins.
  // BUG-1829: on white paper the top/bottom margins are real page margins, so a resume that fills the
  // page never spills its bottom padding (or the branding line) onto an empty extra page. Tinted paper
  // keeps the full-bleed padding so its colour reaches the page edge (BUG-506).
  const pageMarginsY = paper.toLowerCase() === "#ffffff";
  const padY = pageMarginsY ? 0 : pagePad;
  const printCss = `
        @page { size: ${letter ? "8.5in 11in" : "A4"}; margin: ${pageMarginsY ? `${pagePad}px 0` : "0"}; }
        html, body { margin: 0 !important; background: ${paper} !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        [data-print-ready] .resume-sheet-host { min-height: 0 !important; }
        [data-print-ready] .resume-page {
          padding: ${banner ? `${padY}px 0` : `${padY}px ${margins.x}px`} !important;
          min-height: 0 !important;
          box-decoration-break: clone;
          -webkit-box-decoration-break: clone;
          box-shadow: none !important;
        }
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
        /* BUG-1824: a page's text is emitted page by page, so the side column can never come after a main column
           that runs onto page 2. The main column paints last instead: Header, side column, then the whole main
           column (the DOCX uses the same order). */
        [data-print-ready] .resume-page .rb-col-main, [data-print-ready] .resume-page .rb-col-side { position: relative !important; }
        [data-print-ready] .resume-page .rb-col-main.rb-col-main.rb-col-main { z-index: 1 !important; }
        [data-print-ready] .resume-page .rb-branding.rb-branding.rb-branding { z-index: 2 !important; }
        /* BUG-1829: the branding line takes no height, so it can never start a page of its own. */
        [data-print-ready] .rb-branding { height: 0; margin-top: -16px !important; overflow: visible; top: 22px; line-height: 12px; break-before: avoid; page-break-before: avoid; }
        [data-page-push] { margin-top: var(--rb-base-mt, 0px) !important; }
        a { color: inherit; text-decoration: underline; }
        /* BUG-027: empty fields never print their placeholder hint. */
        input::placeholder, textarea::placeholder { color: transparent !important; }
        [data-placeholder]:empty::before { content: none !important; }
      `;
  // Applied once the resume (and so ResumeCanvas) is mounted, so this sheet is added
  // after the canvas @page rule and wins (BUG-1404 moved both out of inline <style>).
  useDocumentCss(resumeDoc ? printCss : "");

  return (
    <div style={{ background: paper }}>
      {/* The export renderer waits for data-print-ready or data-print-error (BUG-705). */}
      {error ? <p data-print-error={error}>{error}</p> : null}
      {resumeDoc ? (
        <div data-print-ready data-page-pad={pagePad} data-paper={paper}>
          <ResumeCanvas readOnly />
        </div>
      ) : (
        !error && <p>Loading resume…</p>
      )}
    </div>
  );
}

export default function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense fallback={<p>Loading resume…</p>}>
      <PrintView id={id} />
    </Suspense>
  );
}
