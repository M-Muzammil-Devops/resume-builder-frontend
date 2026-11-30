"use client";

import { useState } from "react";
import { parseRanges, pagesOf, baseName } from "@/lib/pdf/ranges";
import { renderPage } from "@/lib/pdf/pdfjs";
import { SinglePdfTool } from "../frame";
import { PageCard, PageGrid } from "../pages";
import { Field, Seg, cx, runnerStyles as s } from "../kit";

type Q = "96" | "150" | "220";

export default function PdfToJpgTool() {
  const [quality, setQuality] = useState<Q>("150");
  const [which, setWhich] = useState<"all" | "some">("all");
  const [ranges, setRanges] = useState("");
  const pick = (pages: number): { list: number[]; error: string | null } => {
    if (which === "all") return { list: Array.from({ length: pages }, (_, i) => i + 1), error: null };
    try {
      return { list: pagesOf(parseRanges(ranges || "1", pages)), error: null };
    } catch (err) {
      return { list: [], error: err instanceof Error ? err.message : "Check the pages." };
    }
  };
  return (
    <SinglePdfTool
      slug="pdf-to-jpg"
      actionLabel="Convert to JPG"
      canRun={(pages) => pick(pages).list.length > 0}
      main={({ doc, pages }) => {
        const set = new Set(pick(pages).list);
        return <PageGrid count={pages} label="Pages">{(p) => <PageCard doc={doc} n={p} selected={set.has(p)} badge={set.has(p) ? "JPG" : undefined} />}</PageGrid>;
      }}
      side={({ pages }) => {
        const { list, error } = pick(pages);
        return (
          <>
            <p className={s.sideTitle}>PDF to JPG options</p>
            <Field label="Image quality">
              <Seg label="Image quality" value={quality} options={[["96", "Normal"], ["150", "High"], ["220", "Best"]]} onChange={setQuality} />
            </Field>
            <Field label="Pages">
              <Seg label="Pages" value={which} options={[["all", "All pages"], ["some", "Choose pages"]]} onChange={setWhich} />
            </Field>
            {which === "some" && (
              <Field label="Pages to convert" hint={`Example: 1-3, 5 (of ${pages})`}>
                <input className={cx(s.input, error && s.inputBad)} value={ranges} placeholder="1" onChange={(e) => setRanges(e.target.value)} />
              </Field>
            )}
            {error ? <p className={s.bad}>{error}</p> : <p className={s.count}>{list.length} JPG image{list.length === 1 ? "" : "s"}{list.length > 1 ? " in a ZIP" : ""}</p>}
          </>
        );
      }}
      onRun={({ file, doc, pages, task }) => {
        const { list } = pick(pages);
        void task.run([file], async (progress) => {
          if (!doc) throw new Error("The PDF is still loading. Try again in a moment.");
          const scale = Number(quality) / 72;
          const base = baseName(file.name);
          const out: Array<{ name: string; bytes: Uint8Array; type: string }> = [];
          for (let i = 0; i < list.length; i++) {
            progress(`Converting page ${i + 1} of ${list.length}…`, i / list.length);
            const canvas = await renderPage(doc, list[i], scale);
            const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
            canvas.width = canvas.height = 0;
            if (!blob) throw new Error("Could not create the image.");
            out.push({ name: `${base}-page-${list[i]}.jpg`, bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg" });
            // Let the page breathe between pages (smooth UI on slow phones).
            await new Promise((r) => setTimeout(r, 0));
          }
          if (out.length === 1) return { file: out[0], count: 1 };
          progress("Packing the ZIP…", 1);
          const { zipFiles } = await import("@/lib/pdf/zip");
          return { file: zipFiles(out, `${base}-jpg.zip`), count: out.length };
        });
      }}
    />
  );
}
