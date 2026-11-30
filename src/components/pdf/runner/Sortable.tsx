"use client";

import { type CSSProperties, type KeyboardEvent, type ReactNode, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cx } from "./kit";
import s from "./Runner.module.css";

/** Drag-to-reorder grid (mouse, touch with a short press, keyboard: Space + arrows, Alt + arrows, Home / End). */
export function SortableGrid<T extends { id: string }>({
  items,
  onChange,
  label,
  render,
  wide,
}: {
  items: T[];
  onChange: (next: T[]) => void;
  label: string;
  render: (item: T, index: number) => ReactNode;
  wide?: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const onEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    onChange(arrayMove(items, from, to));
  };
  const [said, setSaid] = useState({ n: 0, text: "" });
  // BUG-1521: direct keyboard reorder (WCAG 2.1.1) with a spoken position.
  const move = (id: string, to: number) => {
    const from = items.findIndex((i) => i.id === id);
    const dest = Math.max(0, Math.min(items.length - 1, to));
    if (from < 0 || dest === from) return;
    onChange(arrayMove(items, from, dest));
    // a new string every time (the counter), so screen readers announce repeated moves too
    setSaid((prev) => ({ n: prev.n + 1, text: `Moved from position ${from + 1} to position ${dest + 1} of ${items.length}.` }));
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-sort-id="${cssEsc(id)}"]`)?.focus());
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
      <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
        <ul className={cx(s.pages, wide && s.pagesWide)} role="list" aria-label={label}>
          {items.map((item, i) => (
            <SortableItem key={item.id} id={item.id} index={i} onMove={move}>
              {render(item, i)}
            </SortableItem>
          ))}
        </ul>
      </SortableContext>
      <p className={s.srOnly} role="status" aria-live="assertive" aria-atomic="true" data-testid="sort-live">
        {said.text}
        {said.n % 2 ? "\u00a0" : ""}
      </p>
    </DndContext>
  );
}

const cssEsc = (v: string) => (typeof window !== "undefined" && window.CSS?.escape ? window.CSS.escape(v) : v);

function SortableItem({ id, index, onMove, children }: { id: string; index: number; onMove: (id: string, to: number) => void; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 5 : undefined };
  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>) => {
    // BUG-1521: Home / End work without Alt (dnd-kit does not use them); arrows need Alt (plain arrows
    // move focus / are used while dragging with Space)
    if (e.target === e.currentTarget && (e.altKey || e.key === "Home" || e.key === "End") && !e.ctrlKey && !e.metaKey) {
      const step = !e.altKey ? 0 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
      if (step || e.key === "Home" || e.key === "End") {
        e.preventDefault();
        onMove(id, step ? index + step : e.key === "Home" ? 0 : Number.MAX_SAFE_INTEGER);
        return;
      }
    }
    (listeners?.onKeyDown as ((ev: KeyboardEvent<HTMLLIElement>) => void) | undefined)?.(e);
  };
  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cx(s.sortItem, isDragging && s.dragging)}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      data-sort-id={id}
      aria-roledescription="sortable item. Alt + arrow keys move it, Home / End move it to the start / end"
    >
      {children}
    </li>
  );
}
