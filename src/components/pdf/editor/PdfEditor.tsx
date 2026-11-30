"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Circle,
  Eraser,
  Highlighter,
  ImagePlus,
  MessageSquare,
  Minus,
  MousePointer2,
  PenLine,
  Redo2,
  Square,
  SquareCheck,
  Strikethrough,
  TextCursorInput,
  Type,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
  CircleDot,
  ListChecks,
  Signature,
  Spline,
  Highlighter as Marker,
  Shapes,
  Link2,
} from "lucide-react";
import { SYMBOLS, squigglePath } from "@/lib/pdf/edit/symbols";
import { ROTATABLE, type EditObj, type FieldObj, type LineObj, type PenObj, type TextObj } from "@/lib/pdf/edit/types";
import { pageSize, renderPage, type PdfDoc } from "@/lib/pdf/pdfjs";
import { pageText } from "@/lib/pdf/text";
import { type EditorStore, type EditorTool, objId } from "./store";
import e from "./Editor.module.css";

const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");

export const FONT_CSS: Record<TextObj["font"], string> = {
  sans: '"RBNotoSans", "RBNaskh", Arial, sans-serif',
  serif: '"Times New Roman", "Liberation Serif", Times, "RBNaskh", serif',
  mono: '"Courier New", "Liberation Mono", Courier, "RBNaskh", monospace',
};

const TOOL_INFO: Record<Exclude<EditorTool, "place">, { label: string; icon: ReactNode; hint: string }> = {
  select: { label: "Select", icon: <MousePointer2 size={17} />, hint: "Click an item to move, resize or change it." },
  text: { label: "Text", icon: <Type size={17} />, hint: "Click on the page to add text." },
  image: { label: "Image", icon: <ImagePlus size={17} />, hint: "Pick an image, then click on the page." },
  rect: { label: "Rectangle", icon: <Square size={17} />, hint: "Drag on the page to draw a rectangle." },
  ellipse: { label: "Ellipse", icon: <Circle size={17} />, hint: "Drag on the page to draw an ellipse." },
  line: { label: "Line", icon: <Minus size={17} />, hint: "Drag to draw a line." },
  arrow: { label: "Arrow", icon: <ArrowUpRight size={17} />, hint: "Drag to draw an arrow." },
  pen: { label: "Draw", icon: <PenLine size={17} />, hint: "Draw freehand on the page." },
  highlight: { label: "Highlight", icon: <Highlighter size={17} />, hint: "Drag over text to highlight it." },
  underline: { label: "Underline", icon: <Underline size={17} />, hint: "Drag over text to underline it." },
  strike: { label: "Strikethrough", icon: <Strikethrough size={17} />, hint: "Drag over text to strike it out." },
  // BUG-1662
  squiggly: { label: "Squiggly", icon: <Spline size={17} />, hint: "Drag over text to add a squiggly underline." },
  marker: { label: "Highlighter pen", icon: <Marker size={17} />, hint: "Draw freehand with a see-through highlighter." },
  link: { label: "Link", icon: <Link2 size={17} />, hint: "Drag over the area that should be clickable, then enter a web address or a page." },
  symbol: { label: "Symbol", icon: <Shapes size={17} />, hint: "Pick a symbol on the right, then click on the page." },
  whiteout: { label: "Whiteout", icon: <Eraser size={17} />, hint: "Drag to cover content with a white box." },
  note: { label: "Comment", icon: <MessageSquare size={17} />, hint: "Click to add a comment (sticky note)." },
  "field-text": { label: "Text field", icon: <TextCursorInput size={17} />, hint: "Drag to add a fillable text field." },
  "field-check": { label: "Checkbox", icon: <SquareCheck size={17} />, hint: "Click to add a checkbox." },
  "field-radio": { label: "Radio", icon: <CircleDot size={17} />, hint: "Click to add a radio option (options with the same group: pick one)." },
  "field-dropdown": { label: "Dropdown", icon: <ListChecks size={17} />, hint: "Drag to add a dropdown list (set its choices on the right)." },
  "field-sign": { label: "Signature field", icon: <Signature size={17} />, hint: "Drag to add a box where the signer signs." },
};

/** Markup tools shown as icons (name in the tooltip / screen reader label) so the toolbar stays short (BUG-1662). */
const ICON_ONLY = new Set<EditorTool>(["highlight", "marker", "underline", "squiggly", "strike", "symbol", "link"]);

export function toolHint(t: EditorTool) {
  return t === "place" ? "Click on a page to place it." : TOOL_INFO[t].hint;
}

/** Reads an image file as a data URL (PNG / JPEG; other types are re-encoded to PNG). */
export async function imageFileToData(file: File, maxPx = 1600): Promise<{ src: string; mime: "image/png" | "image/jpeg"; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const mime = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
    const src = c.toDataURL(mime, 0.9);
    c.width = c.height = 0;
    return { src, mime, w: img.naturalWidth * k, h: img.naturalHeight * k };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------------------------------------------------------- page images (one render at a time)

let chain: Promise<unknown> = Promise.resolve();
function renderUrl(doc: PdfDoc, n: number, px: number): Promise<string> {
  const p = chain.then(async () => {
    const size = await pageSize(doc, n);
    const c = await renderPage(doc, n, px / size.w);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
    c.width = c.height = 0;
    if (!blob) throw new Error("render");
    return URL.createObjectURL(blob);
  });
  chain = p.catch(() => undefined);
  return p;
}

function usePageImage(doc: PdfDoc, n: number, width: number, visible: boolean) {
  const [url, setUrl] = useState<string | null>(null);
  const [drawnAt, setDrawnAt] = useState(0);
  useEffect(() => {
    if (!visible || !width) return;
    if (drawnAt && Math.abs(drawnAt - width) / drawnAt < 0.2) return;
    let alive = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const t = window.setTimeout(() => {
      renderUrl(doc, n, Math.round(width * dpr))
        .then((u) => {
          if (!alive) return URL.revokeObjectURL(u);
          setUrl((old) => {
            if (old) URL.revokeObjectURL(old);
            return u;
          });
          setDrawnAt(width);
        })
        .catch(() => undefined);
    }, 120);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [doc, n, width, visible, drawnAt]);
  useEffect(() => () => setUrl((old) => (old && URL.revokeObjectURL(old), null)), []);
  return url;
}

// ---------------------------------------------------------------- geometry helpers

type Pt = { x: number; y: number };
type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "p1" | "p2";

function boxOf(o: EditObj) {
  if (o.kind === "line" || o.kind === "arrow") return { x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) };
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}

const SNAP_MIN = 3;

/** 1-based page that fills most of the viewport (0 when none is shown). */
function pageInView(): number {
  let best = 0;
  let area = 0;
  document.querySelectorAll<HTMLElement>("[data-page]").forEach((el) => {
    const r = el.getBoundingClientRect();
    const h = Math.max(0, Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top));
    if (h > area) {
      area = h;
      best = Number(el.dataset.page) || 0;
    }
  });
  return best;
}

// ---------------------------------------------------------------- object views

function TextView({ o, k, store, editing }: { o: TextObj; k: number; store: EditorStore; editing: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const style = {
    fontFamily: FONT_CSS[o.font],
    fontSize: o.size * k,
    fontWeight: o.bold ? 700 : 400,
    fontStyle: o.italic ? "italic" : "normal",
    textDecoration: o.underline ? "underline" : "none",
    color: o.color,
    // BUG-1640 / 1703: "start" (Auto) follows each paragraph's direction; Left / Center / Right are physical, as in the saved PDF.
    textAlign: o.align,
    lineHeight: 1.3,
    background: o.bg || "transparent",
    opacity: o.opacity ?? 1,
  } as const;
  useEffect(() => {
    if (editing && ref.current) {
      ref.current.focus();
      const v = ref.current.value.length;
      ref.current.setSelectionRange(v, v);
    }
  }, [editing]);
  const fit = (el: HTMLTextAreaElement) => {
    el.style.height = "0px";
    const h = el.scrollHeight / k;
    el.style.height = "";
    return Math.max(o.size * 1.3, h);
  };
  if (editing)
    return (
      <textarea
        ref={ref}
        className={e.textEdit}
        style={style}
        dir="auto"
        value={o.text}
        aria-label="Text"
        spellCheck
        onFocus={() => store.begin()}
        onBlur={() => {
          store.end();
          store.setEditing(null);
          if (!o.text.trim()) store.remove(o.id);
        }}
        onPointerDown={(ev) => ev.stopPropagation()}
        onKeyDown={(ev) => {
          if (ev.key === "Escape") (ev.target as HTMLTextAreaElement).blur();
        }}
        onChange={(ev) => store.update(o.id, { text: ev.target.value, h: fit(ev.target) } as Partial<EditObj>, false)}
      />
    );
  return (
    <div className={e.textView} style={style} dir="auto">
      {o.text || " "}
    </div>
  );
}

function ShapeSvg({ o, k }: { o: EditObj; k: number }) {
  const op = o.opacity ?? 1;
  if (o.kind === "rect" || o.kind === "ellipse") {
    const sw = o.strokeWidth * k;
    const w = Math.max(1, o.w * k);
    const h = Math.max(1, o.h * k);
    return (
      <svg className={e.svg} width={w} height={h} style={{ opacity: op }} aria-hidden="true">
        {o.kind === "rect" ? (
          <rect x={sw / 2} y={sw / 2} width={Math.max(0, w - sw)} height={Math.max(0, h - sw)} fill={o.fill || "none"} stroke={o.strokeWidth ? o.stroke : "none"} strokeWidth={sw} />
        ) : (
          <ellipse cx={w / 2} cy={h / 2} rx={Math.max(0, w / 2 - sw / 2)} ry={Math.max(0, h / 2 - sw / 2)} fill={o.fill || "none"} stroke={o.strokeWidth ? o.stroke : "none"} strokeWidth={sw} />
        )}
      </svg>
    );
  }
  if (o.kind === "line" || o.kind === "arrow") {
    const b = boxOf(o);
    const pad = 12;
    const x1 = (o.x - b.x) * k + pad;
    const y1 = (o.y - b.y) * k + pad;
    const x2 = (o.x + o.w - b.x) * k + pad;
    const y2 = (o.y + o.h - b.y) * k + pad;
    const sw = o.strokeWidth * k;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const len = Math.max(8, o.strokeWidth * 4) * k;
    const head = [-1, 1].map((s) => {
      const a = ang + Math.PI + (s * Math.PI) / 7;
      return `M${x2} ${y2} L${x2 + Math.cos(a) * len} ${y2 + Math.sin(a) * len}`;
    });
    return (
      <svg className={e.svg} style={{ left: -pad, top: -pad, opacity: op }} width={b.w * k + pad * 2} height={b.h * k + pad * 2} aria-hidden="true">
        <path d={`M${x1} ${y1} L${x2} ${y2} ${o.kind === "arrow" ? head.join(" ") : ""}`} stroke={o.stroke} strokeWidth={sw} strokeLinecap="round" fill="none" />
      </svg>
    );
  }
  if (o.kind === "pen") {
    const sx = o.bw ? o.w / o.bw : 1;
    const sy = o.bh ? o.h / o.bh : 1;
    let d = "";
    for (let i = 0; i + 1 < o.points.length; i += 2) d += `${i ? "L" : "M"}${(o.points[i] * sx * k).toFixed(1)} ${(o.points[i + 1] * sy * k).toFixed(1)} `;
    const pad = o.strokeWidth * k;
    return (
      <svg className={e.svg} style={{ left: -pad, top: -pad, opacity: o.marker ? 0.4 * op : op, mixBlendMode: o.marker ? "multiply" : undefined }} width={o.w * k + pad * 2} height={o.h * k + pad * 2} aria-hidden="true">
        <path d={d} transform={`translate(${pad} ${pad})`} stroke={o.stroke} strokeWidth={o.strokeWidth * k} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </svg>
    );
  }
  return null;
}

function ObjBody({ o, k, store, editing }: { o: EditObj; k: number; store: EditorStore; editing: boolean }) {
  switch (o.kind) {
    case "text":
      return <TextView o={o} k={k} store={store} editing={editing} />;
    case "image":
      // eslint-disable-next-line @next/next/no-img-element
      return <img className={e.img} src={o.src} alt="" draggable={false} style={{ opacity: o.opacity ?? 1 }} />;
    case "highlight":
      return <span className={e.fill} style={{ background: o.color, opacity: 0.4, mixBlendMode: "multiply" }} />;
    case "underline":
      return <span className={e.under} style={{ background: o.color, height: Math.max(1, o.h * 0.07 * k) }} />;
    case "strike":
      return <span className={e.strike} style={{ background: o.color, height: Math.max(1, o.h * 0.07 * k) }} />;
    case "squiggly": {
      const a = Math.max(0.8, o.h * 0.07);
      return (
        <svg className={e.svg} width={Math.max(1, o.w * k)} height={Math.max(1, o.h * k)} viewBox={`0 0 ${o.w} ${o.h}`} preserveAspectRatio="none" aria-hidden="true" style={{ opacity: o.opacity ?? 1 }}>
          <path d={squigglePath(o.w, o.h - a, a)} stroke={o.color} strokeWidth={Math.max(0.6, o.h * 0.05)} fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
      );
    }
    case "link":
      return (
        <span className={e.fill} style={{ border: "1.5px dashed #2563eb", background: "rgba(37,99,235,0.08)", display: "flex", alignItems: "flex-start", justifyContent: "flex-end" }} title={o.url || (o.toPage ? `Page ${o.toPage}` : "Link: set where it goes")}>
          <Link2 size={Math.max(10, 12 * k)} color="#2563eb" aria-hidden="true" />
        </span>
      );
    case "symbol": {
      const sym = SYMBOLS[o.symbol] ?? SYMBOLS.check;
      return (
        <svg className={e.svg} width={Math.max(1, o.w * k)} height={Math.max(1, o.h * k)} viewBox="0 0 24 24" aria-hidden="true" style={{ opacity: o.opacity ?? 1 }}>
          <path d={sym.d} fill={sym.fill ? o.color : "none"} stroke={sym.fill ? "none" : o.color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    }
    case "whiteout":
      return <span className={e.fill} style={{ background: o.color || "#fff" }} />;
    case "note":
      return (
        <span className={e.note} style={{ background: o.color }}>
          <MessageSquare size={Math.max(10, 13 * k)} aria-hidden="true" />
        </span>
      );
    case "field":
      return (
        <span className={cx(e.field, (o.ftype === "checkbox" || o.ftype === "radio") && e.fieldCheck, o.ftype === "radio" && e.fieldRadio)}>
          {o.ftype === "text" || o.ftype === "signature" ? (
            <small>
              {o.ftype === "signature" ? "Sign here" : o.name}
              {o.required ? " *" : ""}
            </small>
          ) : o.ftype === "dropdown" ? (
            <small>{(o.options?.[0] ?? o.name) + " ▾"}</small>
          ) : null}
        </span>
      );
    default:
      return <ShapeSvg o={o} k={k} />;
  }
}

function ObjView({ o, k, store, onDown }: { o: EditObj; k: number; store: EditorStore; onDown: (ev: React.PointerEvent, o: EditObj, h: Handle) => void }) {
  const selected = store.selected === o.id;
  const editing = store.editing === o.id;
  const b = boxOf(o);
  const isLine = o.kind === "line" || o.kind === "arrow";
  const handles: Handle[] = isLine ? [] : o.kind === "text" ? ["w", "e"] : o.kind === "note" ? [] : ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const interactive = store.tool === "select";
  return (
    <div
      className={cx(e.obj, selected && e.sel, interactive && e.objHit, editing && e.editing)}
      style={{
        left: b.x * k,
        top: b.y * k,
        width: Math.max(isLine ? 0 : 6, b.w * k),
        height: Math.max(isLine ? 0 : 6, b.h * k),
        // BUG-1661: same centre rotation as the saved PDF
        ...(o.rotate && ROTATABLE.has(o.kind) ? { transform: `rotate(${o.rotate}deg)`, transformOrigin: "50% 50%" } : {}),
      }}
      data-obj={o.id}
      onPointerDown={interactive ? (ev) => onDown(ev, o, "move") : undefined}
      onDoubleClick={o.kind === "text" && interactive ? () => store.setEditing(o.id) : undefined}
    >
      <ObjBody o={o} k={k} store={store} editing={editing} />
      {isLine && interactive && (
        <svg className={e.lineHit} style={{ left: -10, top: -10 }} width={b.w * k + 20} height={b.h * k + 20} aria-hidden="true">
          <line
            x1={(o.x - b.x) * k + 10}
            y1={(o.y - b.y) * k + 10}
            x2={(o.x + o.w - b.x) * k + 10}
            y2={(o.y + o.h - b.y) * k + 10}
            strokeWidth={14}
            stroke="transparent"
            onPointerDown={(ev) => onDown(ev, o, "move")}
          />
        </svg>
      )}
      {selected && interactive && !editing && (
        <>
          {o.kind === "text" && (
            <span className={e.grip} data-h="move" onPointerDown={(ev) => onDown(ev, o, "move")} aria-hidden="true">
              ⠿
            </span>
          )}
          {handles.map((h) => (
            <span key={h} className={cx(e.handle, e[`h_${h}`])} onPointerDown={(ev) => onDown(ev, o, h)} aria-hidden="true" />
          ))}
          {isLine &&
            (["p1", "p2"] as const).map((h) => (
              <span
                key={h}
                className={e.handle}
                style={{ left: ((h === "p1" ? o.x : o.x + o.w) - b.x) * k, top: ((h === "p1" ? o.y : o.y + o.h) - b.y) * k }}
                onPointerDown={(ev) => onDown(ev, o, h)}
                aria-hidden="true"
              />
            ))}
        </>
      )}
      {selected && o.kind === "note" && (
        <div className={e.notePop} onPointerDown={(ev) => ev.stopPropagation()}>
          <textarea
            className={e.noteText}
            value={o.text}
            placeholder="Write a comment…"
            aria-label="Comment"
            dir="auto"
            data-note-text=""
            onChange={(ev) => store.update(o.id, { text: ev.target.value } as Partial<EditObj>)}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- one page

function PageView({ doc, n, width, store, extra }: { doc: PdfDoc; n: number; width: number; store: EditorStore; extra?: (n: number, k: number) => ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<EditObj | null>(null);
  const url = usePageImage(doc, n, width, visible);
  useEffect(() => {
    let alive = true;
    // the file can be replaced while this runs (its document is then closed): ignore that
    void pageSize(doc, n).then((s) => alive && setSize(s)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [doc, n]);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver((en) => setVisible(en.some((x) => x.isIntersecting)), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const k = size ? width / size.w : 1;
  const pt = (ev: { clientX: number; clientY: number }): Pt => {
    const r = host.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(size?.w ?? 0, (ev.clientX - r.left) / k)), y: Math.max(0, Math.min(size?.h ?? 0, (ev.clientY - r.top) / k)) };
  };

  /** Drag on an existing object (move / resize / endpoint). */
  const onObjDown = (ev: React.PointerEvent, o: EditObj, h: Handle) => {
    if (store.editing === o.id) return;
    ev.preventDefault();
    ev.stopPropagation();
    const wasSelected = store.selected === o.id;
    store.setSelected(o.id);
    store.begin();
    const start = pt(ev);
    const orig = o;
    let moved = false;
    const move = (m: PointerEvent) => {
      const p = pt(m);
      const dx = p.x - start.x;
      const dy = p.y - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 0.5) moved = true;
      let patch: Partial<EditObj> = {};
      if (h === "move") patch = { x: orig.x + dx, y: orig.y + dy };
      else if (h === "p1") patch = { x: orig.x + dx, y: orig.y + dy, w: orig.w - dx, h: orig.h - dy };
      else if (h === "p2") patch = { w: orig.w + dx, h: orig.h + dy };
      else {
        let { x, y, w, h: hh } = orig;
        if (h.includes("e")) w = Math.max(SNAP_MIN, orig.w + dx);
        if (h.includes("s")) hh = Math.max(SNAP_MIN, orig.h + dy);
        if (h.includes("w")) {
          w = Math.max(SNAP_MIN, orig.w - dx);
          x = orig.x + orig.w - w;
        }
        if (h.includes("n")) {
          hh = Math.max(SNAP_MIN, orig.h - dy);
          y = orig.y + orig.h - hh;
        }
        if ((orig.kind === "image" || orig.kind === "pen") && h.length === 2) {
          // Corners keep the aspect ratio of images, signatures and drawings.
          const ratio = orig.w / orig.h;
          if (w / hh > ratio) w = hh * ratio;
          else hh = w / ratio;
          if (h.includes("w")) x = orig.x + orig.w - w;
          if (h.includes("n")) y = orig.y + orig.h - hh;
        }
        patch = orig.kind === "text" ? { x, w } : { x, y, w, h: hh };
      }
      store.update(o.id, patch, false);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      store.end();
      if (!moved && wasSelected && o.kind === "text") store.setEditing(o.id);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  /** Click / drag on the empty page with a creation tool. */
  const onDown = (ev: React.PointerEvent) => {
    if (!size || ev.button > 0) return;
    const t = store.tool;
    const st = store.style;
    const p = pt(ev);
    if (t === "select") {
      store.setSelected(null);
      store.setEditing(null);
      return;
    }
    ev.preventDefault();
    if (t === "text") {
      const w = Math.min(240, size.w - p.x - 4);
      const o: TextObj = { id: objId(), page: n, kind: "text", x: p.x, y: Math.max(0, p.y - st.size * 0.65), w: Math.max(40, w), h: st.size * 1.3, text: "", font: st.font, size: st.size, color: st.color, bold: st.bold, italic: st.italic, underline: st.underline, align: st.align, opacity: st.opacity };
      store.add(o);
      store.setTool("select");
      store.setSelected(o.id);
      store.setEditing(o.id);
      return;
    }
    if (t === "note") {
      store.add({ id: objId(), page: n, kind: "note", x: p.x, y: p.y, w: 20, h: 20, text: "", color: "#facc15" });
      store.setTool("select");
      return;
    }
    if (t === "field-check") {
      store.add({ id: objId(), page: n, kind: "field", ftype: "checkbox", name: `checkbox_${n}`, x: p.x - 7, y: p.y - 7, w: 14, h: 14 } as FieldObj);
      store.setTool("select");
      return;
    }
    if (t === "field-radio") {
      const k = store.objs.filter((o) => o.kind === "field" && o.ftype === "radio").length + 1;
      store.add({ id: objId(), page: n, kind: "field", ftype: "radio", group: "choice", name: `option_${k}`, x: p.x - 7, y: p.y - 7, w: 14, h: 14 } as FieldObj);
      store.setTool("select");
      return;
    }
    if (t === "place") {
      const pend = store.pending;
      if (!pend) return;
      const w = Math.min(pend.w, size.w * 0.9);
      const h = (pend.h / pend.w) * w;
      store.add({ id: objId(), page: n, kind: "image", src: pend.src, mime: pend.mime, role: pend.role, x: Math.max(0, p.x - w / 2), y: Math.max(0, p.y - h / 2), w, h });
      store.setPending(null);
      store.setTool("select");
      return;
    }
    if (t === "symbol") {
      const sz = 22;
      store.add({ id: objId(), page: n, kind: "symbol", symbol: st.symbol ?? "check", color: st.color, x: p.x - sz / 2, y: p.y - sz / 2, w: sz, h: sz, opacity: st.opacity });
      store.setTool("select");
      return;
    }
    if (t === "image") return;
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    const base = { id: objId(), page: n, opacity: st.opacity };
    let d: EditObj;
    if (t === "pen") d = { ...base, kind: "pen", x: 0, y: 0, w: 0, h: 0, points: [p.x, p.y], bw: 0, bh: 0, stroke: st.color, strokeWidth: st.strokeWidth } as PenObj;
    else if (t === "marker") d = { ...base, kind: "pen", marker: true, x: 0, y: 0, w: 0, h: 0, points: [p.x, p.y], bw: 0, bh: 0, stroke: st.markColor, strokeWidth: Math.max(8, st.strokeWidth * 4) } as PenObj;
    else if (t === "line" || t === "arrow") d = { ...base, kind: t, x: p.x, y: p.y, w: 0, h: 0, stroke: st.color, strokeWidth: st.strokeWidth } as LineObj;
    else if (t === "rect" || t === "ellipse") d = { ...base, kind: t, x: p.x, y: p.y, w: 0, h: 0, stroke: st.color, fill: st.fill, strokeWidth: st.strokeWidth };
    else if (t === "whiteout") d = { ...base, kind: "whiteout", x: p.x, y: p.y, w: 0, h: 0, color: "#ffffff", opacity: 1 };
    else if (t === "link") d = { ...base, kind: "link", x: p.x, y: p.y, w: 0, h: 0, url: "" };
    else if (t === "field-text") d = { ...base, kind: "field", ftype: "text", name: `text_${n}`, x: p.x, y: p.y, w: 0, h: 0 } as FieldObj;
    else if (t === "field-dropdown") d = { ...base, kind: "field", ftype: "dropdown", name: `list_${n}`, options: ["Option 1", "Option 2"], x: p.x, y: p.y, w: 0, h: 0 } as FieldObj;
    else if (t === "field-sign") d = { ...base, kind: "field", ftype: "signature", name: `signature_${n}`, x: p.x, y: p.y, w: 0, h: 0 } as FieldObj;
    else d = { ...base, kind: t as "highlight", x: p.x, y: p.y, w: 0, h: 0, color: t === "highlight" ? st.markColor : st.color === "#111827" ? "#e5484d" : st.color };
    const origin = p;
    let cur = d;
    setDraft(cur);
    const move = (m: PointerEvent) => {
      const q = pt(m);
      if (cur.kind === "pen") cur = { ...cur, points: [...cur.points, q.x, q.y] };
      else if (cur.kind === "line" || cur.kind === "arrow") cur = { ...cur, w: q.x - origin.x, h: q.y - origin.y };
      else cur = { ...cur, x: Math.min(origin.x, q.x), y: Math.min(origin.y, q.y), w: Math.abs(q.x - origin.x), h: Math.abs(q.y - origin.y) };
      setDraft(cur);
    };
    const up = async () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDraft(null);
      let fin: EditObj | null = cur;
      if (cur.kind === "pen") {
        const xs = cur.points.filter((_, i) => i % 2 === 0);
        const ys = cur.points.filter((_, i) => i % 2 === 1);
        const x0 = Math.min(...xs);
        const y0 = Math.min(...ys);
        const w = Math.max(1, Math.max(...xs) - x0);
        const h = Math.max(1, Math.max(...ys) - y0);
        fin = { ...cur, x: x0, y: y0, w, h, bw: w, bh: h, points: cur.points.map((v, i) => (i % 2 === 0 ? v - x0 : v - y0)) };
        store.add(fin, false);
        return;
      }
      if (cur.kind === "line" || cur.kind === "arrow") {
        if (Math.hypot(cur.w, cur.h) < SNAP_MIN) fin = { ...cur, w: 80, h: 0 };
      } else if (cur.kind === "highlight" || cur.kind === "underline" || cur.kind === "strike" || cur.kind === "squiggly") {
        const items = await pageText(doc, n).catch(() => []);
        const r = cur;
        const hits = items
          .filter((it) => it.str.trim() && it.x < r.x + Math.max(r.w, 1) && it.x + it.w > r.x && it.y < r.y + Math.max(r.h, 1) && it.y + it.h > r.y)
          .map((it) => {
            const x0 = r.h < it.h * 1.5 ? Math.max(it.x, r.x) : it.x;
            const x1 = r.h < it.h * 1.5 ? Math.min(it.x + it.w, r.x + r.w) : it.x + it.w;
            return { ...r, id: objId(), x: x0, y: it.y, w: Math.max(2, x1 - x0), h: it.h } as EditObj;
          });
        if (hits.length) {
          store.addMany(hits);
          return;
        }
        if (r.w < SNAP_MIN || r.h < SNAP_MIN) return;
      } else if (cur.w < SNAP_MIN || cur.h < SNAP_MIN) {
        const dw = cur.kind === "field" ? (cur.ftype === "signature" ? 180 : 160) : 100;
        const dh = cur.kind === "field" ? (cur.ftype === "signature" ? 48 : 22) : 60;
        fin = { ...cur, w: dw, h: dh };
      }
      store.add(fin);
      if (cur.kind !== "whiteout") store.setTool("select");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const mine = store.objs.filter((o) => o.page === n);
  const drawing = store.tool !== "select";
  return (
    <div className={e.pageWrap}>
      <div
        ref={host}
        className={cx(e.page, drawing && e.drawing)}
        style={{ width, aspectRatio: size ? `${size.w} / ${size.h}` : "1 / 1.414" }}
        onPointerDown={onDown}
        data-page={n}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img className={e.pageImg} src={url} alt={`Page ${n}`} draggable={false} /> : <span className={e.skel} />}
        {size && extra?.(n, k)}
        {size && mine.map((o) => <ObjView key={o.id} o={o} k={k} store={store} onDown={onObjDown} />)}
        {size && draft && (
          <div className={e.draftLayer}>
            <ObjView o={draft} k={k} store={store} onDown={() => undefined} />
          </div>
        )}
      </div>
      <span className={e.pageNo}>{n}</span>
    </div>
  );
}

// ---------------------------------------------------------------- the editor

export function PdfEditor({
  doc,
  pages,
  store,
  tools,
  extra,
  toolbarExtra,
}: {
  doc: PdfDoc;
  pages: number;
  store: EditorStore;
  tools: EditorTool[];
  extra?: (n: number, k: number) => ReactNode;
  toolbarExtra?: ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const imgInput = useRef<HTMLInputElement>(null);
  const [base, setBase] = useState(0);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBase(Math.min(900, el.clientWidth - 24)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { undo, redo, remove, selected, editing, update, sel } = store;
  // BUG-1661: Ctrl+C / Ctrl+V copy the selected item (inside the editor; pasted on the page in view)
  const clip = useRef<{ obj: EditObj; n: number } | null>(null);
  const onKey = useCallback(
    (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      // sliders, checkboxes and buttons keep their focus after a click but take no typed text
      const textInput = t?.tagName === "INPUT" && !/^(range|checkbox|radio|button|color|submit)$/.test((t as HTMLInputElement).type);
      const typing = t && (textInput || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      const mod = ev.ctrlKey || ev.metaKey;
      const key = ev.key.toLowerCase();
      if (mod && key === "c" && sel && !editing && !typing && !window.getSelection()?.toString()) {
        ev.preventDefault();
        clip.current = { obj: sel, n: 0 };
        return;
      }
      if (mod && key === "v" && clip.current && !typing) {
        ev.preventDefault();
        const c = clip.current;
        c.n += 1;
        const page = pageInView() || c.obj.page;
        const d = page === c.obj.page ? 12 * c.n : 0;
        store.add({ ...c.obj, id: objId(), page, x: c.obj.x + d, y: c.obj.y + d } as EditObj);
        return;
      }
      if (mod && ev.key.toLowerCase() === "z" && !typing) {
        ev.preventDefault();
        if (ev.shiftKey) redo();
        else undo();
      } else if (mod && ev.key.toLowerCase() === "y" && !typing) {
        ev.preventDefault();
        redo();
      } else if ((ev.key === "Delete" || ev.key === "Backspace") && selected && !editing && !typing) {
        ev.preventDefault();
        remove(selected);
      } else if (ev.key.startsWith("Arrow") && sel && !editing && !typing) {
        ev.preventDefault();
        const step = ev.shiftKey ? 10 : 1;
        const dx = ev.key === "ArrowLeft" ? -step : ev.key === "ArrowRight" ? step : 0;
        const dy = ev.key === "ArrowUp" ? -step : ev.key === "ArrowDown" ? step : 0;
        update(sel.id, { x: sel.x + dx, y: sel.y + dy });
      } else if (ev.key === "Escape" && !typing) {
        store.setSelected(null);
        store.setTool("select");
      }
    },
    [undo, redo, remove, selected, editing, update, sel, store]
  );
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  const pickTool = (t: EditorTool) => {
    if (t === "image") {
      imgInput.current?.click();
      return;
    }
    store.setTool(t);
  };
  const width = Math.round(base * zoom);
  return (
    <div className={e.editor}>
      <div className={e.toolbar} role="toolbar" aria-label="Editing tools">
        <div className={e.tools}>
          {tools.map((t) =>
            t === "place" ? null : (
              <button
                key={t}
                type="button"
                className={cx(e.tool, store.tool === t && e.toolOn)}
                aria-pressed={store.tool === t}
                title={TOOL_INFO[t].label}
                aria-label={TOOL_INFO[t].label}
                onClick={() => pickTool(t)}
              >
                {TOOL_INFO[t].icon}
                {!ICON_ONLY.has(t) && <span>{TOOL_INFO[t].label}</span>}
              </button>
            )
          )}
          {toolbarExtra}
        </div>
        <div className={e.tools}>
          <button type="button" className={e.tool} onClick={undo} disabled={!store.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
            <Undo2 size={17} />
          </button>
          <button type="button" className={e.tool} onClick={redo} disabled={!store.canRedo} aria-label="Redo" title="Redo (Ctrl+Y)">
            <Redo2 size={17} />
          </button>
          <button type="button" className={e.tool} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} disabled={zoom <= 0.5} aria-label="Zoom out">
            <ZoomOut size={17} />
          </button>
          <span className={e.zoom}>{Math.round(zoom * 100)}%</span>
          <button type="button" className={e.tool} onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))} disabled={zoom >= 2.5} aria-label="Zoom in">
            <ZoomIn size={17} />
          </button>
        </div>
      </div>
      <p className={e.hint} aria-live="polite">
        {toolHint(store.tool)}
      </p>
      <input
        ref={imgInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (ev) => {
          const f = ev.target.files?.[0];
          ev.target.value = "";
          if (!f) return;
          const d = await imageFileToData(f).catch(() => null);
          if (!d) return;
          const w = Math.min(220, d.w * 0.75);
          store.setPending({ src: d.src, mime: d.mime, w, h: (d.h / d.w) * w, role: "image" });
          store.setTool("place");
        }}
      />
      <div ref={wrap} className={e.scroller}>
        {width > 0 && (
          <div className={e.pagesCol} style={{ width }}>
            {Array.from({ length: pages }, (_, i) => (
              <PageView key={i + 1} doc={doc} n={i + 1} width={width} store={store} extra={extra} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
