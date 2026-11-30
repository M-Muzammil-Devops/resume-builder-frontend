"use client";

import { useState } from "react";
import { pdfToPowerPoint } from "@/lib/pdf/convert";
import { SinglePdfTool } from "../frame";
import { PageGrid, PageCard } from "../pages";
import { Field, Seg, runnerStyles as s } from "../kit";

export default function PdfToPowerPointTool() {
  const [dpi, setDpi] = useState<"110" | "160" | "220">("160");
  const [kind, setKind] = useState<"edit" | "pic">("edit");
  return (
    <SinglePdfTool
      slug="pdf-to-powerpoint"
      actionLabel="Convert to PowerPoint"
      main={({ doc, pages }) => <PageGrid count={pages} label="Pages">{(n) => <PageCard doc={doc} n={n} />}</PageGrid>}
      side={({ pages }) => (
        <>
          <p className={s.sideTitle}>PDF to PowerPoint</p>
          <Field label="Slides">
            <Seg label="Slides" value={kind} options={[["edit", "Editable text"], ["pic", "Pictures only"]]} onChange={setKind} />
          </Field>
          <p className={s.muted}>
            {kind === "edit"
              ? "Every page becomes a slide sized like your PDF: the text as editable text boxes over the page's pictures and graphics."
              : "Every page becomes a slide (as a picture), sized like your PDF."}
          </p>
          <Field label="Quality">
            <Seg label="Quality" value={dpi} options={[["110", "Small"], ["160", "Standard"], ["220", "High"]]} onChange={setDpi} />
          </Field>
          <p className={s.count}>
            {pages} slide{pages === 1 ? "" : "s"}
          </p>
        </>
      )}
      onRun={({ file, doc, task }) => void task.run([file], async (progress) => {
        const { note, ...out } = await pdfToPowerPoint(doc!, file.name, { dpi: Number(dpi), editable: kind === "edit" }, progress);
        return { file: out, count: 1, ...(note ? { note } : {}) };
      })}
    />
  );
}
