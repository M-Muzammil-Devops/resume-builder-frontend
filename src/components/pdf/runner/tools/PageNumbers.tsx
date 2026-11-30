"use client";

import { useState } from "react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { numberLabel, type FontFamily, type NumberFormat, type NumberPos } from "@/lib/pdf/ops";
import { SinglePdfTool } from "../frame";
import { PagePreview } from "../pages";
import { Field, Seg, cx, runnerStyles as s } from "../kit";
import { StyleButtons, cssFamily } from "./common";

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
  ["custom", "Custom text…"],
];
const MARGINS: Array<["16" | "28" | "48", string]> = [
  ["16", "Small"],
  ["28", "Recommended"],
  ["48", "Big"],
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
  // BUG-1669 / 1667 / 1668
  const [family, setFamily] = useState<FontFamily>("helvetica");
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [underline, setUnderline] = useState(false);
  const [template, setTemplate] = useState("Page {n} of {p}");
  const [facing, setFacing] = useState(false);
  const [cover, setCover] = useState(false);
  const opts = (toVal: number) => ({ position, start, from, to: toVal, format, size, margin, color, family, bold, italic, underline, template, facing, skipFirst: cover });

  // BUG-1737: the preview passes the same count and document total as the output
  const label = (n: number, last: number, count: number, total: number) => numberLabel(format, n, last, template, count, total);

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
        const first = cover && end > from ? from + 1 : Math.max(1, from);
        const last = start + (end - first);
        const shown = Math.max(1, Math.min(pages, first));
        const mirror = facing && shown % 2 === 0;
        const side = position.endsWith("l") ? (mirror ? "r" : "l") : position.endsWith("r") ? (mirror ? "l" : "r") : "c";
        return (
          <div className={s.previewWrap}>
            <PagePreview
              doc={doc}
              n={shown}
              overlay={(k) => (
                <span
                  className={s.numMark}
                  style={{
                    fontSize: size * k,
                    color,
                    fontFamily: cssFamily(family),
                    fontWeight: bold ? 700 : 400,
                    fontStyle: italic ? "italic" : "normal",
                    textDecoration: underline ? "underline" : "none",
                    [position.startsWith("t") ? "top" : "bottom"]: margin * k,
                    ...(side === "l" ? { left: margin * k } : side === "r" ? { right: margin * k } : { left: "50%", transform: "translateX(-50%)" }),
                  }}
                >
                  {label(start, last, end - first + 1, pages)}
                </span>
              )}
            />
            <p className={s.muted}>Preview of page {shown}</p>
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
          {format === "custom" && (
            <Field label="Text" hint="{n} = page number, {p} = total pages in the document, {r} = pages numbered, {rf} = last number printed. Example: Page {n} of {p}">
              <input className={s.input} value={template} maxLength={80} onChange={(e) => setTemplate(e.target.value)} data-testid="pn-template" />
            </Field>
          )}
          <Field label="Page mode">
            <Seg label="Page mode" value={facing ? "facing" : "single"} options={[["single", "Single page"], ["facing", "Facing pages"]]} onChange={(v) => setFacing(v === "facing")} />
          </Field>
          <label className={s.check}>
            <input type="checkbox" checked={cover} onChange={(e) => setCover(e.target.checked)} data-testid="pn-cover" /> First page is a cover page (no number)
          </label>
          <Field label="Font">
            <Seg label="Font" value={family} options={[["helvetica", "Arial"], ["times", "Times"], ["courier", "Courier"]]} onChange={setFamily} />
          </Field>
          <StyleButtons bold={bold} italic={italic} underline={underline} onBold={setBold} onItalic={setItalic} onUnderline={setUnderline} />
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
              <input className={s.input} type="number" min={6} max={120} value={margin} onChange={(e) => setMargin(Math.max(6, Math.min(120, Number(e.target.value) || 28)))} data-testid="pn-margin" />
            </Field>
            <Field label="Color">
              <input className={cx(s.input, s.color)} type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </Field>
          </div>
          <Field label="Margin">
            <Seg label="Margin" value={(MARGINS.find(([v]) => Number(v) === margin)?.[0] ?? "") as "16" | "28" | "48"} options={MARGINS} onChange={(v) => setMargin(Number(v))} />
          </Field>
        </>
      )}
      batch={async (f) =>
        runPdfOp("pageNumbers", { name: f.name, bytes: await readFileBytes(f) }, opts(!to || to >= last ? 100000 : to))
      }
      onRun={({ file, pages, task }) =>
        void task.run([file], async () =>
          runPdfOp("pageNumbers", { name: file.name, bytes: await readFileBytes(file) }, opts(to || pages))
        )
      }
    />
  );
}
