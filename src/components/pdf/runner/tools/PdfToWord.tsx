"use client";

import { useState } from "react";
import { pdfToWord } from "@/lib/pdf/convert";
import { SinglePdfTool } from "../frame";
import { PageGrid, PageCard } from "../pages";
import { runnerStyles as s } from "../kit";

export default function PdfToWordTool() {
  const [images, setImages] = useState(true);
  return (
    <SinglePdfTool
      slug="pdf-to-word"
      actionLabel="Convert to Word"
      main={({ doc, pages }) => <PageGrid count={pages} label="Pages">{(n) => <PageCard doc={doc} n={n} />}</PageGrid>}
      side={({ pages }) => (
        <>
          <p className={s.sideTitle}>PDF to Word</p>
          <p className={s.muted}>Text, headings, bold and paragraphs become an editable DOCX. Complex layouts (columns, text boxes) are simplified.</p>
          <label className={s.check}>
            <input type="checkbox" checked={images} onChange={(e) => setImages(e.target.checked)} /> Add scanned pages (no text) as pictures
          </label>
          <p className={s.count}>
            {pages} page{pages === 1 ? "" : "s"}
          </p>
        </>
      )}
      onRun={({ file, doc, task }) => void task.run([file], async (progress) => {
        const { note, ...out } = await pdfToWord(doc!, file.name, { images }, progress);
        return { file: out, count: 1, ...(note ? { note } : {}) };
      })}
    />
  );
}
