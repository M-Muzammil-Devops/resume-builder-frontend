"use client";

import { useState } from "react";
import { FilePlus2, RotateCw, Trash2 } from "lucide-react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { SinglePdfTool } from "../frame";
import { PageThumb } from "../pages";
import { SortableGrid } from "../Sortable";
import { runnerStyles as s } from "../kit";
import { newId } from "./common";

type Item = { id: string; src: number; rotate: number };
const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() };

export default function OrganizeTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [pagesNow, setPagesNow] = useState(0);
  const fresh = (pages: number) => {
    setPagesNow(pages);
    setItems(Array.from({ length: pages }, (_, i) => ({ id: newId(), src: i + 1, rotate: 0 })));
  };
  const update = (id: string, f: (it: Item) => Item | null) =>
    setItems((prev) => prev.flatMap((it) => (it.id === id ? ((x) => (x ? [x] : []))(f(it)) : [it])));
  const insertBlank = (afterId: string | null) =>
    setItems((prev) => {
      const blank = { id: newId(), src: 0, rotate: 0 };
      if (!afterId) return [...prev, blank];
      const i = prev.findIndex((p) => p.id === afterId);
      return [...prev.slice(0, i + 1), blank, ...prev.slice(i + 1)];
    });
  return (
    <SinglePdfTool
      slug="organize"
      actionLabel="Organize PDF"
      onFile={() => setItems([])}
      onPages={fresh}
      canRun={() => items.length > 0}
      main={({ doc }) => {
        return (
          <SortableGrid
            items={items}
            onChange={setItems}
            label="Pages (drag to reorder)"
            render={(it, i) => (
              <div className={s.page}>
                <PageThumb doc={doc} n={it.src} rotate={it.rotate} />
                <span className={s.pageNo}>{it.src ? `${i + 1} · p${it.src}` : `${i + 1} · blank`}</span>
                <div className={s.pageTools}>
                  <button type="button" aria-label={`Rotate page ${i + 1}`} {...stop} onClick={() => update(it.id, (x) => ({ ...x, rotate: (x.rotate + 90) % 360 }))}>
                    <RotateCw size={14} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Add a blank page after page ${i + 1}`} {...stop} onClick={() => insertBlank(it.id)}>
                    <FilePlus2 size={14} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Delete page ${i + 1}`} {...stop} onClick={() => update(it.id, () => null)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          />
        );
      }}
      side={({ pages }) => {
        const removed = pages - items.filter((i) => i.src > 0).length;
        const blanks = items.filter((i) => i.src === 0).length;
        return (
          <>
            <p className={s.sideTitle}>Organize pages</p>
            <p className={s.muted}>Drag pages to sort them. Use the buttons on a page to rotate it, add a blank page after it, or delete it.</p>
            <div className={s.rowBtns}>
              <button type="button" className={s.ghostBtn} onClick={() => insertBlank(null)}>
                <FilePlus2 size={16} aria-hidden="true" /> Blank page
              </button>
              <button type="button" className={s.ghostBtn} onClick={() => fresh(pagesNow)}>
                Reset
              </button>
            </div>
            {!items.length && <p className={s.bad}>Keep at least one page.</p>}
            <p className={s.count}>
              {items.length} page{items.length === 1 ? "" : "s"}
              {removed > 0 ? ` · ${removed} deleted` : ""}
              {blanks > 0 ? ` · ${blanks} blank` : ""}
            </p>
          </>
        );
      }}
      onRun={({ file, task }) =>
        void task.run([file], async () => runPdfOp("organize", { name: file.name, bytes: await readFileBytes(file) }, items.map(({ src, rotate }) => ({ src, rotate }))))
      }
    />
  );
}
