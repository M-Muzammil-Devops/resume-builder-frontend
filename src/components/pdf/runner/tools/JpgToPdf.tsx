"use client";

import { useState } from "react";
import { runPdfOp } from "@/lib/pdf/client";
import { prepareImage } from "@/lib/pdf/images";
import type { Orientation, PageSize } from "@/lib/pdf/ops";
import { MultiFileTool } from "../frame";
import { SortableGrid } from "../Sortable";
import { Field, Seg, runnerStyles as s } from "../kit";
import { FileCard, ImageFileThumb, newId } from "./common";

type Item = { id: string; file: File; rot?: number };

export default function JpgToPdfTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [size, setSize] = useState<PageSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("auto");
  const [margin, setMargin] = useState<"0" | "20" | "40">("0");
  const [merge, setMerge] = useState(true);
  const turn = (id: string) => setItems((prev) => prev.map((p) => (p.id === id ? { ...p, rot: ((p.rot ?? 0) + 90) % 360 } : p)));
  const files = items.map((i) => i.file);
  const setFiles = (f: File[] | ((prev: File[]) => File[])) => {
    const next = typeof f === "function" ? f(files) : f;
    setItems((prev) => next.map((file) => prev.find((p) => p.file === file) ?? { id: newId(), file }));
  };
  return (
    <MultiFileTool
      slug="jpg-to-pdf"
      accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp"
      pickLabel="Select images"
      hint={(mb, n) => (mb ? `JPG, PNG or WebP · up to ${n} images, ${mb} MB each` : "JPG, PNG or WebP")}
      files={files}
      setFiles={setFiles}
      minFiles={1}
      actionLabel="Convert to PDF"
      body={
        <SortableGrid
          items={items}
          onChange={setItems}
          label="Images (drag to reorder)"
          render={(it, i) => (
            <FileCard file={it.file} index={i} onRemove={() => setItems((prev) => prev.filter((p) => p.id !== it.id))} onRotate={() => turn(it.id)}>
              <ImageFileThumb file={it.file} rotate={it.rot} />
            </FileCard>
          )}
        />
      }
      side={
        <>
          <p className={s.sideTitle}>Image to PDF options</p>
          <Field label="Page size">
            <Seg label="Page size" value={size} options={[["a4", "A4"], ["letter", "Letter"], ["fit", "Fit image"]]} onChange={setSize} />
          </Field>
          {size !== "fit" && (
            <Field label="Orientation">
              <Seg label="Orientation" value={orientation} options={[["auto", "Auto"], ["portrait", "Portrait"], ["landscape", "Landscape"]]} onChange={setOrientation} />
            </Field>
          )}
          <Field label="Margin">
            <Seg label="Margin" value={margin} options={[["0", "None"], ["20", "Small"], ["40", "Big"]]} onChange={setMargin} />
          </Field>
          <label className={s.check}>
            <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} data-testid="jpg-merge" /> Merge all images in one PDF
          </label>
          <p className={s.count}>
            {items.length} image{items.length === 1 ? "" : "s"} · {merge || items.length < 2 ? "one per page" : `${items.length} PDFs in a ZIP`}
          </p>
        </>
      }
      onRun={(task) =>
        void task.run(files, async (progress) => {
          const images = [];
          for (let i = 0; i < files.length; i++) {
            progress(`Preparing image ${i + 1} of ${files.length}…`, i / files.length);
            const im = await prepareImage(files[i]);
            images.push({ name: files[i].name, ...im, rotate: items[i]?.rot ?? 0 });
          }
          progress("Building your PDF…");
          return runPdfOp("imagesToPdf", images, { size, orientation, margin: Number(margin), separate: !merge });
        })
      }
    />
  );
}
