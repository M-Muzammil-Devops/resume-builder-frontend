"use client";

import { useState } from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { SinglePdfTool } from "../frame";
import { PageCard, PageGrid } from "../pages";
import { runnerStyles as s } from "../kit";

const norm = (a: number) => ((a % 360) + 360) % 360;

export default function RotateTool() {
  const [rot, setRot] = useState<Record<number, number>>({});
  const turned = Object.values(rot).filter((v) => norm(v) !== 0).length;
  const all = (pages: number, by: number) =>
    setRot((prev) => {
      const next: Record<number, number> = {};
      for (let p = 1; p <= pages; p++) next[p] = norm((prev[p] ?? 0) + by);
      return next;
    });
  return (
    <SinglePdfTool
      slug="rotate"
      actionLabel="Rotate PDF"
      onFile={() => setRot({})}
      canRun={() => turned > 0}
      batch={async (f) => {
        // BUG-1685: same turn for every file: one angle for all pages, or page by page
        const vals = Object.values(rot).map(norm);
        const uniform = vals.length && vals.every((v) => v === vals[0]) ? vals[0] : 0;
        const per: Record<number, number> = uniform ? Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [i + 1, uniform])) : rot;
        return runPdfOp("rotate", { name: f.name, bytes: await readFileBytes(f) }, per);
      }}
      main={({ doc, pages }) => (
        <PageGrid count={pages} label="Click a page to rotate it 90°">
          {(p) => (
            <PageCard
              doc={doc}
              n={p}
              rotate={rot[p] ?? 0}
              selected={norm(rot[p] ?? 0) !== 0}
              onToggle={() => setRot((prev) => ({ ...prev, [p]: norm((prev[p] ?? 0) + 90) }))}
              badge={norm(rot[p] ?? 0) ? `${norm(rot[p] ?? 0)}°` : undefined}
            />
          )}
        </PageGrid>
      )}
      side={({ pages }) => (
        <>
          <p className={s.sideTitle}>Rotation</p>
          <p className={s.muted}>Click a page to turn it 90° clockwise, or rotate every page at once.</p>
          <div className={s.rowBtns}>
            <button type="button" className={s.ghostBtn} onClick={() => all(pages, -90)}>
              <RotateCcw size={16} aria-hidden="true" /> Left
            </button>
            <button type="button" className={s.ghostBtn} onClick={() => all(pages, 90)}>
              <RotateCw size={16} aria-hidden="true" /> Right
            </button>
          </div>
          <button type="button" className={s.linkBtn} onClick={() => setRot({})} disabled={!turned}>
            Reset all
          </button>
          <p className={s.count}>
            {turned} of {pages} page{pages === 1 ? "" : "s"} will be rotated
          </p>
        </>
      )}
      onRun={({ file, task }) => void task.run([file], async () => runPdfOp("rotate", { name: file.name, bytes: await readFileBytes(file) }, rot))}
    />
  );
}
