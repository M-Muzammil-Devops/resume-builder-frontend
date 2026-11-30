"use client";

import { useState } from "react";
import { pdfToExcel } from "@/lib/pdf/convert";
import { SinglePdfTool } from "../frame";
import { PageGrid, PageCard } from "../pages";
import { Field, Seg, runnerStyles as s } from "../kit";

export default function PdfToExcelTool() {
  const [mode, setMode] = useState<"pages" | "one">("pages");
  return (
    <SinglePdfTool
      slug="pdf-to-excel"
      actionLabel="Convert to Excel"
      main={({ doc, pages }) => <PageGrid count={pages} label="Pages">{(n) => <PageCard doc={doc} n={n} />}</PageGrid>}
      side={({ pages }) => (
        <>
          <p className={s.sideTitle}>
            PDF to Excel <span className={s.planChip}>Beta</span>
          </p>
          <p className={s.muted}>Finds rows and columns from the text positions. Works best on PDFs with real text tables (not scans). Numbers become real numbers.</p>
          <Field label="Sheets">
            <Seg label="Sheets" value={mode} options={[["pages", "One per page"], ["one", "All in one"]]} onChange={setMode} />
          </Field>
          <p className={s.count}>
            {pages} page{pages === 1 ? "" : "s"}
          </p>
        </>
      )}
      onRun={({ file, doc, task }) => void task.run([file], async (progress) => ({ file: await pdfToExcel(doc!, file.name, { oneSheet: mode === "one" }, progress), count: 1 }))}
    />
  );
}
