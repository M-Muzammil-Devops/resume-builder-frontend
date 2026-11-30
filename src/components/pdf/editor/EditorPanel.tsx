"use client";

import { ArrowDown, ArrowUp, BringToFront, Copy, SendToBack, Trash2 } from "lucide-react";
import type { EditObj, FontKey } from "@/lib/pdf/edit/types";
import type { EditorStore, Style } from "./store";
import e from "./Editor.module.css";

const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");
const COLORS = ["#111827", "#e5484d", "#2563eb", "#16a34a", "#f59e0b", "#7c3aed", "#ffffff"];
const MARKS = ["#facc15", "#4ade80", "#60a5fa", "#f472b6", "#fb923c"];

function Colors({ value, onChange, list = COLORS, label }: { value: string; onChange: (c: string) => void; list?: string[]; label: string }) {
  return (
    <div className={e.row} role="group" aria-label={label}>
      <div className={e.colors}>
        {list.map((c) => (
          <button key={c} type="button" className={cx(e.dot, value.toLowerCase() === c && e.dotOn)} style={{ background: c }} aria-label={`${label} ${c}`} onClick={() => onChange(c)} />
        ))}
      </div>
      <input className={e.swatch} type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} aria-label={`${label}: custom`} onChange={(ev) => onChange(ev.target.value)} />
    </div>
  );
}

const KIND_NAME: Record<EditObj["kind"], string> = {
  text: "Text",
  image: "Image",
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  arrow: "Arrow",
  pen: "Drawing",
  highlight: "Highlight",
  underline: "Underline",
  strike: "Strikethrough",
  whiteout: "Whiteout",
  note: "Comment",
  field: "Form field",
  textedit: "Edited text",
};

/** Properties of the selected item (or the defaults for new items). */
export function EditorPanel({ store, compact = false }: { store: EditorStore; compact?: boolean }) {
  const o = store.sel;
  const st = store.style;
  const set = (patch: Partial<Style> & Partial<EditObj>) => {
    if (o) store.update(o.id, patch as Partial<EditObj>);
    const sp: Partial<Style> = {};
    for (const k of ["color", "fill", "strokeWidth", "font", "size", "bold", "align", "opacity"] as const) if (k in patch) (sp as Record<string, unknown>)[k] = (patch as Record<string, unknown>)[k];
    if ("stroke" in patch) sp.color = (patch as { stroke: string }).stroke;
    if (Object.keys(sp).length) store.setStyle((s) => ({ ...s, ...sp }));
  };
  const kind = o?.kind;
  const tool = store.tool;
  const isText = kind === "text" || (!o && tool === "text");
  const isShape = kind === "rect" || kind === "ellipse" || (!o && (tool === "rect" || tool === "ellipse"));
  const isStroke = isShape || kind === "line" || kind === "arrow" || kind === "pen" || (!o && (tool === "line" || tool === "arrow" || tool === "pen"));
  const isMark = kind === "highlight" || kind === "underline" || kind === "strike" || (!o && (tool === "highlight" || tool === "underline" || tool === "strike"));
  const colorVal = o ? ("color" in o ? o.color : "stroke" in o ? o.stroke : st.color) : isMark && tool === "highlight" ? st.markColor : st.color;
  return (
    <div className={e.panel}>
      <p className={e.label}>{o ? KIND_NAME[o.kind] : "New items"}</p>
      {(isText || isStroke || isMark || kind === "note") && (
        <Colors
          label="Color"
          list={kind === "highlight" || (!o && tool === "highlight") ? MARKS : COLORS}
          value={colorVal}
          onChange={(c) => {
            if (o && "stroke" in o) set({ stroke: c } as Partial<EditObj>);
            else if (o) set({ color: c } as Partial<EditObj>);
            else if (tool === "highlight") store.setStyle((s) => ({ ...s, markColor: c }));
            else set({ color: c });
          }}
        />
      )}
      {isText && (
        <>
          <div className={e.row}>
            <select
              className={e.typed}
              style={{ height: 34, flex: 1, minWidth: 0 }}
              aria-label="Font"
              value={o?.kind === "text" ? o.font : st.font}
              onChange={(ev) => set({ font: ev.target.value as FontKey })}
            >
              <option value="sans">Sans (Noto, Urdu ✓)</option>
              <option value="serif">Serif (Times)</option>
              <option value="mono">Mono (Courier)</option>
            </select>
            <input
              className={cx(e.typed, e.small)}
              style={{ height: 34 }}
              type="number"
              min={6}
              max={96}
              aria-label="Font size"
              value={o?.kind === "text" ? o.size : st.size}
              onChange={(ev) => {
                const v = Math.max(6, Math.min(96, Number(ev.target.value) || 12));
                if (o?.kind === "text") store.update(o.id, { size: v, h: Math.max(o.h, v * 1.3) } as Partial<EditObj>);
                store.setStyle((s) => ({ ...s, size: v }));
              }}
            />
          </div>
          <div className={e.row}>
            <label>
              <input type="checkbox" checked={o?.kind === "text" ? o.bold : st.bold} onChange={(ev) => set({ bold: ev.target.checked })} /> Bold
            </label>
            {(["start", "left", "center", "right"] as const).map((a) => (
              <button
                key={a}
                type="button"
                className={cx(e.tool, (o?.kind === "text" ? o.align : st.align) === a && e.toolOn)}
                onClick={() => set({ align: a })}
                aria-label={a === "start" ? "Align automatically (by writing direction)" : `Align ${a}`}
                title={a === "start" ? "Left for English, right for Urdu / Arabic" : undefined}
              >
                {a === "start" ? "Auto" : a[0].toUpperCase() + a.slice(1)}
              </button>
            ))}
          </div>
          {o?.kind === "text" && (
            <label className={e.row}>
              <input type="checkbox" checked={Boolean(o.bg)} onChange={(ev) => store.update(o.id, { bg: ev.target.checked ? "#ffffff" : null } as Partial<EditObj>)} /> White background
            </label>
          )}
        </>
      )}
      {isStroke && (
        <div className={e.row}>
          <label style={{ flex: 1 }}>
            Width
            <input
              className={e.range}
              type="range"
              min={kind === "pen" || (!o && tool === "pen") ? 1 : 0}
              max={16}
              step={0.5}
              value={o && "strokeWidth" in o ? o.strokeWidth : st.strokeWidth}
              onChange={(ev) => set({ strokeWidth: Number(ev.target.value) })}
            />
          </label>
        </div>
      )}
      {isShape && (
        <div className={e.row}>
          <label>
            <input
              type="checkbox"
              checked={Boolean(o && "fill" in o ? o.fill : st.fill)}
              onChange={(ev) => set({ fill: ev.target.checked ? (o && "stroke" in o ? o.stroke : st.color) : null })}
            />{" "}
            Fill
          </label>
          {(o && "fill" in o ? o.fill : st.fill) && (
            <input className={e.swatch} type="color" aria-label="Fill color" value={(o && "fill" in o ? o.fill : st.fill) || "#000000"} onChange={(ev) => set({ fill: ev.target.value })} />
          )}
        </div>
      )}
      {o?.kind === "field" && (
        <>
          {o.ftype === "radio" && (
            <label className={e.row}>
              Group
              <input
                className={e.typed}
                style={{ height: 34, flex: 1, minWidth: 0 }}
                value={o.group ?? ""}
                maxLength={60}
                aria-label="Radio group"
                onChange={(ev) => store.update(o.id, { group: ev.target.value.replace(/[^\w-]/g, "_") } as Partial<EditObj>)}
              />
            </label>
          )}
          <label className={e.row}>
            {o.ftype === "radio" ? "Value" : "Name"}
            <input
              className={e.typed}
              style={{ height: 34, flex: 1, minWidth: 0 }}
              value={o.name}
              maxLength={60}
              aria-label="Field name"
              onChange={(ev) => store.update(o.id, { name: ev.target.value.replace(/[^\w-]/g, "_") } as Partial<EditObj>)}
            />
          </label>
          {o.ftype === "dropdown" && (
            <label className={e.row}>
              Choices
              <input
                className={e.typed}
                style={{ height: 34, flex: 1, minWidth: 0 }}
                value={(o.options ?? []).join(", ")}
                maxLength={400}
                aria-label="Dropdown choices"
                onChange={(ev) => store.update(o.id, { options: ev.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50) } as Partial<EditObj>)}
              />
            </label>
          )}
          {o.ftype !== "radio" && (
            <label className={e.row}>
              <input type="checkbox" checked={Boolean(o.required)} onChange={(ev) => store.update(o.id, { required: ev.target.checked } as Partial<EditObj>)} /> Required
            </label>
          )}
        </>
      )}
      {o && o.kind !== "whiteout" && o.kind !== "field" && o.kind !== "note" && (
        <div className={e.row}>
          <label style={{ flex: 1 }}>
            Opacity
            <input className={e.range} type="range" min={0.1} max={1} step={0.05} value={o.opacity ?? 1} onChange={(ev) => set({ opacity: Number(ev.target.value) })} />
          </label>
        </div>
      )}
      {o && !compact && (
        <>
          <p className={e.label}>Layer & actions</p>
          <div className={e.acts}>
            <button type="button" className={e.act} title="Bring to front" aria-label="Bring to front" onClick={() => store.reorder(o.id, 2)}>
              <BringToFront size={16} />
            </button>
            <button type="button" className={e.act} title="Bring forward" aria-label="Bring forward" onClick={() => store.reorder(o.id, 1)}>
              <ArrowUp size={16} />
            </button>
            <button type="button" className={e.act} title="Send backward" aria-label="Send backward" onClick={() => store.reorder(o.id, -1)}>
              <ArrowDown size={16} />
            </button>
            <button type="button" className={e.act} title="Send to back" aria-label="Send to back" onClick={() => store.reorder(o.id, -2)}>
              <SendToBack size={16} />
            </button>
          </div>
        </>
      )}
      {o && (
        <div className={e.acts}>
          <button type="button" className={e.act} title="Duplicate" aria-label="Duplicate" onClick={() => store.duplicate(o.id)}>
            <Copy size={16} />
          </button>
          <button type="button" className={cx(e.act, e.danger)} title="Delete" aria-label="Delete item" onClick={() => store.remove(o.id)}>
            <Trash2 size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
