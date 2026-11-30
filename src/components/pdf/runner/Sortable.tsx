"use client";

import type { CSSProperties, ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cx } from "./kit";
import s from "./Runner.module.css";

/** Drag-to-reorder grid (mouse, touch with a short press, keyboard: Space + arrows). */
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
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
      <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
        <ul className={cx(s.pages, wide && s.pagesWide)} role="list" aria-label={label}>
          {items.map((item, i) => (
            <SortableItem key={item.id} id={item.id}>
              {render(item, i)}
            </SortableItem>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SortableItem({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 5 : undefined };
  return (
    <li ref={setNodeRef} style={style} className={cx(s.sortItem, isDragging && s.dragging)} {...attributes} {...listeners}>
      {children}
    </li>
  );
}
