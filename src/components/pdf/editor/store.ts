"use client";

import type { SymbolKey } from "@/lib/pdf/edit/symbols";
import { useCallback, useMemo, useRef, useState } from "react";
import type { EditObj, FontKey, Align } from "@/lib/pdf/edit/types";

export type EditorTool =
  | "select"
  | "text"
  | "image"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "pen"
  | "highlight"
  | "underline"
  | "strike"
  | "squiggly"
  | "marker"
  | "symbol"
  | "link"
  | "whiteout"
  | "note"
  | "field-text"
  | "field-check"
  | "field-radio"
  | "field-dropdown"
  | "field-sign"
  | "place";

export type Style = {
  color: string;
  fill: string | null;
  strokeWidth: number;
  font: FontKey;
  size: number;
  bold: boolean;
  italic?: boolean;
  underline?: boolean;
  symbol?: SymbolKey;
  align: Align;
  markColor: string;
  opacity: number;
};

export const DEFAULT_STYLE: Style = { color: "#111827", fill: null, strokeWidth: 2, font: "sans", size: 14, bold: false, align: "start", markColor: "#facc15", opacity: 1 };

let uid = 0;
export const objId = () => `o${++uid}${Date.now().toString(36)}`;

/** What "place" mode drops on the page (a signature / image waiting for a click). */
export type Pending = { src: string; mime: "image/png" | "image/jpeg"; w: number; h: number; role?: "signature" | "image" } | null;

/** Editor state with undo / redo. Drags call begin() once, update(..., false) while moving, end() on release. */
export function useEditor(initialTool: EditorTool = "select") {
  const [objs, setObjs] = useState<EditObj[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [tool, setToolState] = useState<EditorTool>(initialTool);
  const [style, setStyle] = useState<Style>(DEFAULT_STYLE);
  const [pending, setPending] = useState<Pending>(null);
  const [hist, setHist] = useState({ u: 0, r: 0 });
  const past = useRef<EditObj[][]>([]);
  const future = useRef<EditObj[][]>([]);
  const snap = useRef<EditObj[] | null>(null);
  // Latest objects for callbacks (kept in sync by every setter below).
  const cur = useRef<EditObj[]>([]);

  // BUG-1644: id of the object the newest history entry created (its first text joins that entry)
  const fresh = useRef<string | null>(null);
  const push = useCallback((prev: EditObj[]) => {
    fresh.current = null;
    past.current.push(prev);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
    setHist({ u: past.current.length, r: 0 });
  }, []);

  const commit = useCallback(
    (next: EditObj[]) => {
      push(cur.current);
      cur.current = next;
      setObjs(next);
    },
    [push]
  );

  const add = useCallback(
    (o: EditObj, select = true) => {
      // a comment box still focused would take the next Ctrl+Z as its own (native) undo
      const el = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
      if (el?.dataset?.noteText !== undefined) el.blur();
      commit([...cur.current, o]);
      fresh.current = o.id;
      if (select) setSelected(o.id);
    },
    [commit]
  );

  const addMany = useCallback(
    (list: EditObj[]) => {
      if (list.length) commit([...cur.current, ...list]);
    },
    [commit]
  );

  const last = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const update = useCallback(
    (id: string, patch: Partial<EditObj>, record = true) => {
      const next = cur.current.map((o) => (o.id === id ? ({ ...o, ...patch } as EditObj) : o));
      // Quick repeats of the same change (color picker, sliders, typing) become one undo step.
      const key = `${id}:${Object.keys(patch).sort().join(",")}`;
      const now = Date.now();
      // BUG-1644: a comment's text typed right after it was placed belongs to the "add comment" step,
      // so Undo stays last-in-first-out (removes the newest object, not an older note's text)
      const intoAdd = record && fresh.current === id && Object.keys(patch).every((k) => k === "text");
      const merge = intoAdd || (record && last.current.key === key && now - last.current.at < 800);
      last.current = { key, at: now };
      if (record && !merge) commit(next);
      else {
        cur.current = next;
        setObjs(next);
      }
    },
    [commit]
  );

  const begin = useCallback(() => {
    snap.current = cur.current;
  }, []);
  const end = useCallback(() => {
    if (snap.current && snap.current !== cur.current) push(snap.current);
    snap.current = null;
  }, [push]);

  const remove = useCallback(
    (id: string | null) => {
      if (!id) return;
      commit(cur.current.filter((o) => o.id !== id));
      setSelected(null);
      setEditing(null);
    },
    [commit]
  );

  const duplicate = useCallback(
    (id: string | null) => {
      const o = cur.current.find((x) => x.id === id);
      if (!o) return;
      const copy = { ...o, id: objId(), x: o.x + 12, y: o.y + 12 } as EditObj;
      add(copy);
    },
    [add]
  );

  /** Layer order: +1 = forward, -1 = backward, 2 = to front, -2 = to back. */
  const reorder = useCallback(
    (id: string | null, dir: 1 | -1 | 2 | -2) => {
      const list = [...cur.current];
      const i = list.findIndex((o) => o.id === id);
      if (i < 0) return;
      const [o] = list.splice(i, 1);
      const j = dir === 2 ? list.length : dir === -2 ? 0 : Math.max(0, Math.min(list.length, i + dir));
      list.splice(j, 0, o);
      commit(list);
    },
    [commit]
  );

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    fresh.current = null;
    future.current.push(cur.current);
    setHist({ u: past.current.length, r: future.current.length });
    cur.current = prev;
    setObjs(prev);
    setEditing(null);
    if (selected && !prev.some((o) => o.id === selected)) setSelected(null);
  }, [selected]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    fresh.current = null;
    if (!next) return;
    past.current.push(cur.current);
    setHist({ u: past.current.length, r: future.current.length });
    cur.current = next;
    setObjs(next);
    setEditing(null);
  }, []);

  const setTool = useCallback((t: EditorTool) => {
    setToolState(t);
    if (t !== "select") {
      setSelected(null);
      setEditing(null);
    }
  }, []);

  const reset = useCallback(() => {
    past.current = [];
    future.current = [];
    cur.current = [];
    setHist({ u: 0, r: 0 });
    setObjs([]);
    setSelected(null);
    setEditing(null);
  }, []);

  return useMemo(
    () => ({
      objs,
      selected,
      setSelected,
      editing,
      setEditing,
      tool,
      setTool,
      style,
      setStyle,
      pending,
      setPending,
      add,
      addMany,
      update,
      begin,
      end,
      remove,
      duplicate,
      reorder,
      undo,
      redo,
      reset,
      canUndo: hist.u > 0,
      canRedo: hist.r > 0,
      sel: objs.find((o) => o.id === selected) ?? null,
    }),
    [objs, selected, editing, tool, style, pending, hist, add, addMany, update, begin, end, remove, duplicate, reorder, undo, redo, reset, setTool]
  );
}

export type EditorStore = ReturnType<typeof useEditor>;
