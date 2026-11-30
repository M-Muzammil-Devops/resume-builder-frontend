"use client";

import { useState } from "react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import type { NumberFormat, NumberPos } from "@/lib/pdf/ops";
import { SinglePdfTool } from "../frame";
import { PagePreview } from "../pages";
import { Field, cx, runnerStyles as s } from "../kit";

const POS: Array<[NumberPos, string]> = [
  ["tl", "Top left"],
  ["tc", "Top center"],
  ["tr", "Top right"],
  ["bl", "Bottom left"],
  ["bc", "Bottom center"],
  ["br", "Bottom right"],
];
const FORMATS: Array<[NumberFormat, string]> = [
  ["n", "1"],
  ["page-n", "Page 1"],
  ["n-of-total", "1 / 9"],
  ["page-n-of-total", "Page 1 of 9"],
];

export default function PageNumbersTool() {
  const [position, setPosition] = useState<NumberPos>("bc");
  const [format, setFormat] = useState<NumberFormat>("n");
  const [start, setStart] = useState(1);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(0);
  const [last, setLast] = useState(0); // page count of the previewed file ("to the last page" in a batch)
  const [size, setSize] = useState(11);
  const [margin, setMargin] = useState(28);
  const [color, setColor] = useState("#111111");

  const label = (n: number, last: number) =>
    format === "page-n" ? `Page ${n}` : format === "n-of-total" ? `${n} / ${last}` : format === "page-n-of-total" ? `Page ${n} of ${last}` : String(n);

  return (
    <SinglePdfTool
      slug="page-numbers"
      actionLabel="Add page numbers"
      onPages={(pages) => {
        setFrom(1);
        setTo(pages);
        setLast(pages);
      }}
      main={({ doc, pages }) => {
        const end = Math.min(pages, to || pages);
        const last = start + (end - Math.max(1, from));
        return (
          <div className={s.previewWrap}>
            <PagePreview
              doc={doc}
              n={Math.max(1, Math.min(pages, from))}
              overlay={(k) => (
                <span
                  className={s.numMark}
                  style={{
                    fontSize: size * k,
                    color,
                    [position.startsWith("t") ? "top" : "bottom"]: margin * k,
                    ...(position.endsWith("l") ? { left: margin * k } : position.endsWith("r") ? { right: margin * k } : { left: "50%", transform: "translateX(-50%)" }),
                  }}
                >
                  {label(start, last)}
                </span>
              )}
            />
            <p className={s.muted}>Preview of page {Math.max(1, from)}</p>
          </div>
        );
      }}
      side={({ pages }) => (
        <>
          <p className={s.sideTitle}>Page number options</p>
          <div className={s.field}>
            <span>Position</span>
            <div className={s.posGrid} role="radiogroup" aria-label="Position">
              {POS.map(([v, t]) => (
                <button key={v} type="button" role="radio" aria-checked={position === v} aria-label={t} title={t} className={cx(s.posCell, position === v && s.posOn)} onClick={() => setPosition(v)} />
              ))}
            </div>
          </div>
          <Field label="Format">
            <select className={s.input} value={format} onChange={(e) => setFormat(e.target.value as NumberFormat)}>
              {FORMATS.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          <div className={s.two}>
            <Field label="From page">
              <input className={s.input} type="number" min={1} max={pages} value={from} onChange={(e) => setFrom(Math.max(1, Math.min(pages, Number(e.target.value) || 1)))} />
            </Field>
            <Field label="To page">
              <input className={s.input} type="number" min={from} max={pages} value={to || pages} onChange={(e) => setTo(Math.max(from, Math.min(pages, Number(e.target.value) || pages)))} />
            </Field>
          </div>
          <div className={s.two}>
            <Field label="First number">
              <input className={s.input} type="number" min={0} max={99999} value={start} onChange={(e) => setStart(Math.max(0, Math.min(99999, Number(e.target.value) || 0)))} />
            </Field>
            <Field label="Font size">
              <input className={s.input} type="number" min={6} max={48} value={size} onChange={(e) => setSize(Math.max(6, Math.min(48, Number(e.target.value) || 11)))} />
            </Field>
          </div>
          <div className={s.two}>
            <Field label="Margin (pt)">
              <input className={s.input} type="number" min={6} max={120} value={margin} onChange={(e) => setMargin(Math.max(6, Math.min(120, Number(e.target.value) || 28)))} />
            </Field>
            <Field label="Color">
              <input className={cx(s.input, s.color)} type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </Field>
          </div>
        </>
      )}
      batch={async (f) =>
        runPdfOp("pageNumbers", { name: f.name, bytes: await readFileBytes(f) }, { position, start, from, to: !to || to >= last ? 100000 : to, format, size, margin, color })
      }
      onRun={({ file, pages, task }) =>
        void task.run([file], async () =>
          runPdfOp("pageNumbers", { name: file.name, bytes: await readFileBytes(file) }, { position, start, from, to: to || pages, format, size, margin, color })
        )
      }
    />
  );
}
