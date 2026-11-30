"use client";

/**
 * Edit Text mode of Edit PDF (BUG-1601, iLovePDF style): every existing line / block of text gets a
 * dashed box at its place; click to retype it in place with the closest font, size, colour and weight.
 * On save the worker removes or covers the original text and draws the new text (see edit/ops.ts).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { PdfDoc } from "@/lib/pdf/pdfjs";
import { editAlign, fitRight, type Align, type TextEditObj } from "@/lib/pdf/edit/types";
import { detectBlocks, type Block } from "@/lib/pdf/edit/textblocks";
import t from "./EditText.module.css";

export type TextEdits = Record<string, TextEditObj>;

const FACE: Record<TextEditObj["font"], string> = {
  sans: 'Arimo, Arial, "Liberation Sans", "RBNaskh", sans-serif',
  serif: 'Tinos, "Times New Roman", "Liberation Serif", "RBNaskh", serif',
  mono: '"Courier New", "Liberation Mono", Courier, "RBNaskh", monospace',
};

export function editFrom(b: Block, text: string, align: Align = b.align): TextEditObj {
  const { key, ...rest } = b;
  return { ...rest, id: key, text, align, origAlign: b.align };
}

function lineStyle(o: Pick<TextEditObj, "font" | "bold" | "italic" | "size" | "color" | "lineH" | "rtl">, k: number) {
  return {
    fontFamily: FACE[o.font],
    fontWeight: o.bold ? 700 : 400,
    fontStyle: o.italic ? "italic" : "normal",
    fontSize: o.size * k,
    lineHeight: `${(o.lineH || o.size * 1.2) * k}px`,
    color: o.color,
  } as const;
}

/** Top of a CSS line box whose baseline sits on `base` (Arimo / Tinos metrics, close for most faces). */
const topFor = (base: number, size: number, lineH: number) => base - lineH / 2 - 0.35 * size;

export function EditTextLayer({
  doc,
  n,
  k,
  edits,
  onChange,
  editing,
  setEditing,
}: {
  doc: PdfDoc;
  n: number;
  k: number;
  edits: TextEdits;
  onChange: (key: string, edit: TextEditObj | null) => void;
  editing: string | null;
  setEditing: (key: string | null) => void;
}) {
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    detectBlocks(doc, n)
      .then((b) => alive && setBlocks(b))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [doc, n]);
  if (failed) return <span className={t.empty}>The text on this page could not be read.</span>;
  if (!blocks) return <span className={t.busy}>Finding text…</span>;
  return (
    <div className={t.layer} data-edit-text-layer={n} onPointerDown={(ev) => ev.stopPropagation()}>
      {!blocks.length && n === 1 && <span className={t.empty}>No editable text on this page. Scanned pages are pictures: use Add text instead.</span>}
      {blocks.map((b) => {
        const e = edits[b.key];
        if (editing === b.key)
          return (
            <BoxEditor
              key={b.key}
              b={b}
              k={k}
              value={e?.text ?? b.orig}
              align={e?.align ?? b.align}
              onChange={(v, al) => onChange(b.key, v === b.orig && al === b.align ? null : editFrom(b, v, al))}
              onDone={() => setEditing(null)}
            />
          );
        return (
          <span key={b.key}>
            {e && <Preview o={e} k={k} />}
            <button
              type="button"
              className={`${t.box} ${e ? t.boxEdited : ""}`}
              style={{ left: (b.x - 1) * k, top: (b.y - 1) * k, width: (b.w + 2) * k, height: (b.h + 2) * k }}
              aria-label={`Edit text: ${(e?.text ?? b.orig).slice(0, 80)}`}
              data-orig={b.orig}
              onClick={() => setEditing(b.key)}
            />
          </span>
        );
      })}
    </div>
  );
}

/** CSS justify-content for a physical side in a line box with the given direction. */
const justifyFor = (side: "left" | "center" | "right", rtl: boolean) => (side === "center" ? "center" : (side === "right") !== rtl ? "flex-end" : "flex-start");

/**
 * Where the text box goes, as the save does (edit/ops.ts): right-aligned text keeps the original
 * right edge; a wider line moves the box right just enough not to start left of the text margin (BUG-1726).
 */
function placeBox(o: Pick<TextEditObj, "x" | "w" | "minX" | "maxX" | "pageW" | "align" | "rtl">, k: number, widestPx: number) {
  const side = editAlign(o);
  if (side === "right") {
    // BUG-1726 / 1746: same rule as the save (fitRight): right edge kept, inside both margins, smaller if needed
    const fit = fitRight(o, widestPx / k);
    const w = Math.max(o.w * k, widestPx * fit.scale);
    return { side, w, left: (o.x + o.w) * k - w + fit.shift * k, scale: fit.scale };
  }
  const w = Math.max(o.w * k, widestPx);
  if (side === "center") return { side, w, left: (o.x + o.w / 2) * k - w / 2, scale: 1 };
  return { side, w, left: o.x * k, scale: 1 };
}

function widest(o: Pick<TextEditObj, "font" | "bold" | "italic" | "size" | "color" | "lineH" | "rtl">, k: number, text: string) {
  const c = measureCtx();
  if (!c) return 0;
  const st = lineStyle(o, k);
  c.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize}px ${st.fontFamily}`;
  return Math.max(0, ...text.split("\n").map((l) => c.measureText(l).width));
}

/** What the saved page will show: the original box covered, the new text on the original baselines. */
function Preview({ o, k }: { o: TextEditObj; k: number }) {
  const lh = o.lineH || o.size * 1.2;
  const lines = o.text.split("\n");
  const pad = Math.max(0.6, o.size * 0.06);
  const box = placeBox(o, k, widest(o, k, o.text));
  return (
    <>
      <span className={t.cover} style={{ left: (o.x - pad) * k, top: (o.y - pad) * k, width: (o.w + pad * 2) * k, height: (o.h + pad * 2) * k, background: o.bg }} />
      <span className={t.preview} style={{ ...lineStyle(o, k), fontSize: o.size * k * box.scale, left: box.left, width: box.w, top: topFor(o.lines[0] ?? o.y + o.size, o.size, lh) * k }} dir={o.rtl ? "rtl" : "ltr"}>
        {lines.map((l, i) => (
          <span key={i} className={t.previewLine} style={{ justifyContent: justifyFor(box.side, o.rtl) }}>
            {l || " "}
          </span>
        ))}
      </span>
    </>
  );
}

const ALIGNS: Array<{ v: Align; label: string; title: string }> = [
  { v: "start", label: "Start", title: "Start of the line (right for Urdu, left for English)" },
  { v: "left", label: "Left", title: "Align left" },
  { v: "center", label: "Center", title: "Align center" },
  { v: "right", label: "Right", title: "Align right" },
];

let ctx2d: CanvasRenderingContext2D | null = null;
function measureCtx() {
  if (!ctx2d && typeof document !== "undefined") ctx2d = document.createElement("canvas").getContext("2d");
  return ctx2d;
}

function BoxEditor({ b, k, value, align, onChange, onDone }: { b: Block; k: number; value: string; align: Align; onChange: (v: string, align: Align) => void; onDone: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const start = useRef({ value, align });
  const lh = b.lineH || b.size * 1.2;
  const lines = value.split("\n");
  // width: the original box, or the new text if it is longer (measured with the same font)
  const box = useMemo(() => placeBox({ ...b, align }, k, widest(b, k, value) + 4), [value, b, k, align]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const top = topFor(b.lines[0], b.size, lh) * k;
  return (
    <span
      ref={wrap}
      onBlur={(ev) => {
        // BUG-1703: moving to the alignment buttons keeps the box open
        if (!wrap.current?.contains(ev.relatedTarget as Node | null)) onDone();
      }}
    >
      <span className={t.cover} style={{ left: (b.x - 1) * k, top: (b.y - 1) * k, width: (b.w + 2) * k, height: (b.h + 2) * k, background: b.bg }} />
      <span className={t.alignBar} role="group" aria-label="Text alignment" style={{ left: box.left, top: Math.max(0, top - 30) }}>
        {ALIGNS.map((a) => (
          <button
            key={a.v}
            type="button"
            className={t.alignBtn}
            aria-pressed={align === a.v}
            title={a.title}
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => {
              onChange(value, a.v);
              ref.current?.focus();
            }}
          >
            {a.label}
          </button>
        ))}
      </span>
      <textarea
        ref={ref}
        className={t.editor}
        style={{ ...lineStyle(b, k), left: box.left, top, width: box.w, height: lines.length * lh * k, textAlign: box.side, background: b.bg }}
        value={value}
        dir={b.rtl ? "rtl" : "auto"}
        aria-label="Edit text"
        spellCheck
        data-testid="edit-text-input"
        onChange={(ev) => onChange(ev.target.value, align)}
        onKeyDown={(ev) => {
          if (ev.key === "Escape") {
            onChange(start.current.value, start.current.align);
            ev.currentTarget.blur();
          }
        }}
      />
    </span>
  );
}
