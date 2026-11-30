"use client";

import { useRef, useState } from "react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { formatPages, pagesOf, parseRanges } from "@/lib/pdf/ranges";
import { SinglePdfTool } from "../frame";
import { PageCard, PageGrid } from "../pages";
import { Field, cx, runnerStyles as s } from "../kit";

/** Remove pages / Extract pages: click thumbnails or type ranges; both stay in sync. */
export function PickPagesTool({ mode }: { mode: "remove" | "extract" }) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [text, setText] = useState("");
  const [textError, setTextError] = useState<string | null>(null);
  const [separate, setSeparate] = useState(false);
  const remove = mode === "remove";

  // BUG-1694: Shift+click selects (or clears) every page from the last clicked one to this one
  const anchor = useRef<number | null>(null);
  const toggle = (p: number, shift = false) => {
    const a = anchor.current;
    anchor.current = p;
    setPicked((prev) => {
      const next = new Set(prev);
      if (shift && a !== null && a !== p) {
        const on = prev.has(a);
        for (let k = Math.min(a, p); k <= Math.max(a, p); k++) {
          if (on) next.add(k);
          else next.delete(k);
        }
      } else if (next.has(p)) next.delete(p);
      else next.add(p);
      setText(formatPages([...next]));
      setTextError(null);
      return next;
    });
  };

  const onText = (value: string, pages: number) => {
    setText(value);
    if (!value.trim()) {
      setPicked(new Set());
      setTextError(null);
      return;
    }
    try {
      setPicked(new Set(pagesOf(parseRanges(value, pages))));
      setTextError(null);
    } catch (err) {
      setTextError(err instanceof Error ? err.message : "Check the pages.");
    }
  };

  return (
    <SinglePdfTool
      slug={remove ? "remove-pages" : "extract-pages"}
      actionLabel={remove ? "Remove pages" : "Extract pages"}
      onFile={() => {
        setPicked(new Set());
        setText("");
      }}
      canRun={(pages) => picked.size > 0 && !textError && (!remove || picked.size < pages)}
      main={({ doc, pages }) => (
        <PageGrid count={pages} label={remove ? "Click the pages to remove" : "Click the pages to extract"}>
          {(p) => <PageCard doc={doc} n={p} selected={picked.has(p)} tone={remove ? "red" : "blue"} onToggle={(e) => toggle(p, e.shiftKey)} badge={picked.has(p) ? (remove ? "Remove" : "✓") : undefined} />}
        </PageGrid>
      )}
      side={({ pages }) => (
        <>
          <p className={s.sideTitle}>{remove ? "Remove pages" : "Extract pages"}</p>
          <p className={s.muted}>{remove ? "Click the pages you want to delete (Shift+click for a range), or type them below." : "Click the pages you want to keep in the new file (Shift+click for a range), or type them below."}</p>
          <Field label={remove ? "Pages to remove" : "Pages to extract"} hint={`Example: 1, 3-5 (of ${pages})`}>
            <input className={cx(s.input, textError && s.inputBad)} value={text} placeholder="e.g. 2, 4-6" onChange={(e) => onText(e.target.value, pages)} aria-invalid={Boolean(textError)} />
          </Field>
          {textError && <p className={s.bad}>{textError}</p>}
          {!remove && (
            <label className={s.check}>
              <input type="checkbox" checked={separate} onChange={(e) => setSeparate(e.target.checked)} /> Save each page as a separate PDF
            </label>
          )}
          <div className={s.rowBtns}>
            {!remove && (
              <button type="button" className={s.linkBtn} onClick={() => onText(`1-${pages}`, pages)}>
                Select all
              </button>
            )}
            <button type="button" className={s.linkBtn} onClick={() => onText("", pages)} disabled={!picked.size}>
              Clear
            </button>
          </div>
          {remove && picked.size >= pages && <p className={s.bad}>Keep at least one page.</p>}
          <p className={s.count}>
            {picked.size} of {pages} page{pages === 1 ? "" : "s"} selected
            {remove && picked.size ? ` · ${pages - picked.size} will remain` : ""}
          </p>
        </>
      )}
      onRun={({ file, task }) => {
        const list = [...picked].sort((a, b) => a - b);
        void task.run([file], async () => {
          const input = { name: file.name, bytes: await readFileBytes(file) };
          return remove ? runPdfOp("removePages", input, list) : runPdfOp("extract", input, list, separate);
        });
      }}
    />
  );
}
