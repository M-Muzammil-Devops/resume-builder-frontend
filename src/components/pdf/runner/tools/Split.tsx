"use client";

import { useState } from "react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { everyN, parseRanges } from "@/lib/pdf/ranges";
import { SinglePdfTool } from "../frame";
import { PageCard, PageGrid } from "../pages";
import { Field, Seg, cx, runnerStyles as s } from "../kit";

type Mode = "ranges" | "every" | "all";

export default function SplitTool() {
  const [mode, setMode] = useState<Mode>("ranges");
  const [ranges, setRanges] = useState("");
  const [n, setN] = useState(1);
  const [merged, setMerged] = useState(false);

  const plan = (pages: number): { list: Array<[number, number]>; error: string | null } => {
    try {
      if (mode === "all") return { list: everyN(pages, 1), error: null };
      if (mode === "every") return { list: everyN(pages, n), error: null };
      return { list: parseRanges(ranges || defaultRanges(pages), pages), error: null };
    } catch (err) {
      return { list: [], error: err instanceof Error ? err.message : "Check the page ranges." };
    }
  };

  return (
    <SinglePdfTool
      slug="split"
      actionLabel="Split PDF"
      onFile={() => setRanges("")}
      canRun={(pages) => !plan(pages).error && plan(pages).list.length > 0}
      main={({ doc, pages }) => {
        const { list } = plan(pages);
        const group = new Map<number, number>();
        list.forEach(([a, b], i) => {
          for (let p = a; p <= b; p++) if (!group.has(p)) group.set(p, i);
        });
        return (
          <PageGrid count={pages} label="Pages">
            {(p) => <PageCard doc={doc} n={p} selected={group.has(p)} badge={group.has(p) && !merged ? `File ${group.get(p)! + 1}` : undefined} />}
          </PageGrid>
        );
      }}
      side={({ pages }) => {
        const { list, error } = plan(pages);
        return (
          <>
            <p className={s.sideTitle}>Split options</p>
            <Field label="Mode">
              <Seg label="Split mode" value={mode} options={[["ranges", "Ranges"], ["every", "Every N pages"], ["all", "All pages"]]} onChange={setMode} />
            </Field>
            {mode === "ranges" && (
              <>
                <Field label="Page ranges" hint={`Example: 1-3, 5, 8-${pages}. Each range becomes a PDF.`}>
                  <input className={cx(s.input, error && s.inputBad)} value={ranges} placeholder={defaultRanges(pages)} onChange={(e) => setRanges(e.target.value)} aria-invalid={Boolean(error)} />
                </Field>
                <label className={s.check}>
                  <input type="checkbox" checked={merged} onChange={(e) => setMerged(e.target.checked)} /> Merge all ranges into one PDF
                </label>
              </>
            )}
            {mode === "every" && (
              <Field label="Pages per file">
                <input className={s.input} type="number" min={1} max={pages} value={n} onChange={(e) => setN(Math.max(1, Math.min(pages, Number(e.target.value) || 1)))} />
              </Field>
            )}
            {error ? <p className={s.bad}>{error}</p> : <p className={s.count}>{mode === "ranges" && merged ? "1 PDF" : `${list.length} PDF${list.length === 1 ? "" : "s"}${list.length > 1 ? " in a ZIP" : ""}`}</p>}
          </>
        );
      }}
      onRun={({ file, pages, task }) => {
        const { list } = plan(pages);
        void task.run([file], async () => runPdfOp("split", { name: file.name, bytes: await readFileBytes(file) }, list, mode === "ranges" && merged));
      }}
    />
  );
}

function defaultRanges(pages: number) {
  if (pages <= 1) return "1";
  const half = Math.ceil(pages / 2);
  return `1-${half}, ${half + 1}-${pages}`.replace(/(\d+)-\1\b/g, "$1");
}
