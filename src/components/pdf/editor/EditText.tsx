"use client";

/**
 * Edit Text mode of Edit PDF (BUG-1601, iLovePDF style): every existing line / block of text gets a
 * dashed box at its place; click to retype it in place with the closest font, size, colour and weight.
 * On save the worker removes or covers the original text and draws the new text (see edit/ops.ts).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { PdfDoc } from "@/lib/pdf/pdfjs";
import type { TextEditObj } from "@/lib/pdf/edit/types";
import { detectBlocks, type Block } from "@/lib/pdf/edit/textblocks";
import t from "./EditText.module.css";

export type TextEdits = Record<string, TextEditObj>;

const FACE: Record<TextEditObj["font"], string> = {
  sans: 'Arimo, Arial, "Liberation Sans", "RBNaskh", sans-serif',
  serif: 'Tinos, "Times New Roman", "Liberation Serif", "RBNaskh", serif',
  mono: '"Courier New", "Liberation Mono", Courier, "RBNaskh", monospace',
};

export function editFrom(b: Block, text: string): TextEditObj {
  const { key, ...rest } = b;
  return { ...rest, id: key, text };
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
        if (editing === b.key) return <BoxEditor key={b.key} b={b} k={k} value={e?.text ?? b.orig} onChange={(v) => onChange(b.key, v === b.orig ? null : editFrom(b, v))} onDone={() => setEditing(null)} />;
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

/** What the saved page will show: the original box covered, the new text on the original baselines. */
function Preview({ o, k }: { o: TextEditObj; k: number }) {
  const lh = o.lineH || o.size * 1.2;
  const lines = o.text.split("\n");
  const justify = o.align === "right" ? "flex-end" : o.align === "center" ? "center" : "flex-start";
  const pad = Math.max(0.6, o.size * 0.06);
  return (
    <>
      <span className={t.cover} style={{ left: (o.x - pad) * k, top: (o.y - pad) * k, width: (o.w + pad * 2) * k, height: (o.h + pad * 2) * k, background: o.bg }} />
      <span className={t.preview} style={{ ...lineStyle(o, k), left: o.x * k, width: o.w * k, top: topFor(o.lines[0] ?? o.y + o.size, o.size, lh) * k }} dir={o.rtl ? "rtl" : "ltr"}>
        {lines.map((l, i) => (
          <span key={i} className={t.previewLine} style={{ justifyContent: o.rtl ? (o.align === "left" ? "flex-end" : o.align === "right" ? "flex-start" : "center") : justify }}>
            {l || " "}
          </span>
        ))}
      </span>
    </>
  );
}

let ctx2d: CanvasRenderingContext2D | null = null;
function measureCtx() {
  if (!ctx2d && typeof document !== "undefined") ctx2d = document.createElement("canvas").getContext("2d");
  return ctx2d;
}

function BoxEditor({ b, k, value, onChange, onDone }: { b: Block; k: number; value: string; onChange: (v: string) => void; onDone: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const start = useRef(value);
  const lh = b.lineH || b.size * 1.2;
  const lines = value.split("\n");
  // width: the original box, or the new text if it is longer (measured with the same font)
  const w = useMemo(() => {
    const c = measureCtx();
    if (!c) return b.w * k;
    const st = lineStyle(b, k);
    c.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize}px ${st.fontFamily}`;
    return Math.max(b.w * k, Math.max(...value.split("\n").map((l) => c.measureText(l).width)) + 4);
  }, [value, b, k]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const left = b.align === "right" ? (b.x + b.w) * k - w : b.align === "center" ? (b.x + b.w / 2) * k - w / 2 : b.x * k;
  return (
    <>
      <span className={t.cover} style={{ left: (b.x - 1) * k, top: (b.y - 1) * k, width: (b.w + 2) * k, height: (b.h + 2) * k, background: b.bg }} />
      <textarea
        ref={ref}
        className={t.editor}
        style={{ ...lineStyle(b, k), left, top: topFor(b.lines[0], b.size, lh) * k, width: w, height: lines.length * lh * k, textAlign: b.align, background: b.bg }}
        value={value}
        dir={b.rtl ? "rtl" : "auto"}
        aria-label="Edit text"
        spellCheck
        data-testid="edit-text-input"
        onChange={(ev) => onChange(ev.target.value)}
        onBlur={onDone}
        onKeyDown={(ev) => {
          if (ev.key === "Escape") {
            onChange(start.current);
            ev.currentTarget.blur();
          }
        }}
      />
    </>
  );
}
