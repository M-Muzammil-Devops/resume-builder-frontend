"use client";

import { useState } from "react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { MultiFileTool } from "../frame";
import { SortableGrid } from "../Sortable";
import { Seg, runnerStyles as s } from "../kit";
import { FileCard, PdfFileThumb, newId } from "./common";

type Item = { id: string; file: File };

export default function MergeTool() {
  const [items, setItems] = useState<Item[]>([]);
  const files = items.map((i) => i.file);
  const setFiles = (f: File[] | ((prev: File[]) => File[])) => {
    const next = typeof f === "function" ? f(files) : f;
    setItems((prev) => next.map((file) => prev.find((p) => p.file === file) ?? { id: newId(), file }));
  };
  const sortBy = (mode: "az" | "za") =>
    setItems((prev) => [...prev].sort((a, b) => (mode === "az" ? 1 : -1) * a.file.name.localeCompare(b.file.name, undefined, { numeric: true })));
  return (
    <MultiFileTool
      slug="merge"
      accept="application/pdf,.pdf"
      pickLabel="Select PDF files"
      hint={(mb, n) => (mb ? `Up to ${n} PDFs, ${mb} MB each` : "")}
      files={files}
      setFiles={setFiles}
      minFiles={2}
      actionLabel="Merge PDF"
      body={
        <SortableGrid
          items={items}
          onChange={setItems}
          label="Files to merge (drag to reorder)"
          render={(it, i) => (
            <FileCard file={it.file} index={i} onRemove={() => setItems((prev) => prev.filter((p) => p.id !== it.id))}>
              <PdfFileThumb file={it.file} />
            </FileCard>
          )}
        />
      }
      side={
        <>
          <p className={s.sideTitle}>Merge options</p>
          <p className={s.muted}>Drag the files into the order you want. Pages are kept exactly as they are.</p>
          <div className={s.field}>
            <span>Sort by name</span>
            <Seg label="Sort by name" value={"" as "az" | "za" | ""} options={[["az", "A → Z"], ["za", "Z → A"]]} onChange={(v) => v && sortBy(v)} />
          </div>
          <p className={s.count}>{items.length} file{items.length === 1 ? "" : "s"}</p>
        </>
      }
      onRun={(task) =>
        void task.run(files, async (progress) => {
          progress("Reading files…");
          const inputs = [];
          for (const f of files) inputs.push({ name: f.name, bytes: await readFileBytes(f) });
          progress("Merging…");
          return runPdfOp("merge", inputs);
        })
      }
    />
  );
}
