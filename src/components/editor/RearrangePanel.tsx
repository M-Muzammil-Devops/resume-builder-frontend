"use client";

import { EscClose, FocusGuard } from "@/components/a11y/FocusGuard";
import clsx from "clsx";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, LayoutGrid, Lock, RotateCcw, X } from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { isSingleColumnLayout, resolveColumns, type ResumeDocument, type ResumeSection } from "@/shared";
import { templateSectionOrder } from "@/lib/designLooks";

const plain = (v: unknown) => String(v ?? "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();

function titleOf(s: ResumeSection): string {
  const t = "title" in s ? plain(s.title) : "";
  const raw = t || s.type;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

type Col = "left" | "right";

/**
 * Plan A2 · Rearrange as a side panel: drag ⋮⋮ or use ↑ ↓ to change the order, 👁 hides a section
 * (kept, but left off the page and every export), and "Reset section order" puts sections back the way the
 * template had them. Moving sections between columns stays in the visual layout dialog.
 */
export function RearrangePanel() {
  const document = useEditorStore((s) => s.document);
  const commitDocument = useEditorStore((s) => s.commitDocument);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const setModal = useEditorStore((s) => s.setModal);
  const [drag, setDrag] = useState<{ id: string; col: Col } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);
  if (!document) return null;

  const content = document.content;
  const hidden = new Set(content.hiddenSectionIds ?? []);
  const byId = new Map(content.sections.map((s) => [s.id, s]));
  const visibleCols = resolveColumns(content, document.design.columnLayout);
  const single = isSingleColumnLayout(document.layoutKey, document.design.columnLayout, visibleCols.right.length);
  // Hidden sections keep their slot in the stored order so un-hiding puts them back where they were.
  const allCols = resolveColumns({ ...content, hiddenSectionIds: [] }, document.design.columnLayout);
  const cols: Record<Col, string[]> = { left: allCols.left, right: allCols.right };
  const groups: Array<{ col: Col; label: string; ids: string[] }> = single
    ? [{ col: "left", label: "", ids: [...cols.left, ...cols.right] }]
    : [
        { col: "left", label: "Left column", ids: cols.left },
        { col: "right", label: "Right column", ids: cols.right },
      ];

  const write = (next: Partial<ResumeDocument["content"]>) => commitDocument({ ...document, content: { ...content, ...next } });

  const reorder = (col: Col, ids: string[]) => {
    if (single) {
      // One column reads left list then right list: keep that split, just in the new order.
      const nLeft = cols.left.length;
      write({ leftColumnIds: ids.slice(0, nLeft), rightColumnIds: ids.slice(nLeft) });
    } else {
      write(col === "left" ? { leftColumnIds: ids, rightColumnIds: cols.right } : { leftColumnIds: cols.left, rightColumnIds: ids });
    }
  };

  const move = (col: Col, ids: string[], id: string, delta: -1 | 1) => {
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[i], next[j]] = [next[j], next[i]];
    reorder(col, next);
  };

  const dropOn = (col: Col, ids: string[], targetId: string) => {
    if (!drag || drag.col !== col || drag.id === targetId) return;
    const next = ids.filter((x) => x !== drag.id);
    next.splice(next.indexOf(targetId), 0, drag.id);
    reorder(col, next);
  };

  const toggleHidden = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    write({ hiddenSectionIds: [...next] });
  };

  const template = templateSectionOrder(document);
  const orderChanged =
    JSON.stringify(template.leftColumnIds) !== JSON.stringify(cols.left) || JSON.stringify(template.rightColumnIds) !== JSON.stringify(cols.right);

  return (
    <aside className="rb-studio relative flex h-full w-full flex-col bg-white" data-testid="rearrange-panel" aria-label="Rearrange sections">
      <div className="flex items-start gap-2 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-bold text-slate-900">Rearrange</h2>
          <p className="mt-0.5 text-[12px] leading-snug text-slate-600">Drag ⋮⋮ or use ↑ ↓ to change the order. 👁 hides a section.</p>
        </div>
        <button type="button" aria-label="Close rearrange" onClick={() => setActivePanel(null)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700">
          <X size={18} />
        </button>
      </div>

      <div className="rb-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] font-semibold text-slate-700" data-testid="rearrange-contact">
          <Lock size={13} className="text-slate-500" aria-hidden />
          <span className="flex-1">Contact</span>
          <span className="text-[11px] font-normal text-slate-500">fixed at the top</span>
        </div>

        {groups.map((g) => (
          <div key={g.col} className="mb-3">
            {g.label && <div className="mb-1.5 mt-2 px-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-500">{g.label}</div>}
            <ol className="space-y-1.5" aria-label={g.label || "Sections"}>
              {g.ids.map((id, i) => {
                const s = byId.get(id);
                if (!s) return null;
                const off = hidden.has(id);
                const name = titleOf(s);
                return (
                  <li
                    key={id}
                    data-testid={`rearrange-row-${s.type}`}
                    data-section-id={id}
                    draggable
                    onDragStart={(e) => {
                      setDrag({ id, col: g.col });
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", id);
                    }}
                    onDragEnd={() => {
                      setDrag(null);
                      setOver(null);
                    }}
                    onDragOver={(e) => {
                      if (drag && drag.col === g.col) {
                        e.preventDefault();
                        if (over !== id) setOver(id);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      dropOn(g.col, g.ids, id);
                      setDrag(null);
                      setOver(null);
                    }}
                    className={clsx(
                      "flex items-center gap-1.5 rounded-xl border bg-white px-2 py-2 text-[13px] transition",
                      over === id && drag?.id !== id ? "border-[#4338ca] ring-1 ring-[#4338ca]" : "border-slate-200",
                      drag?.id === id && "opacity-50",
                      off && "bg-slate-50"
                    )}
                  >
                    <GripVertical size={14} className="shrink-0 cursor-grab text-slate-500" aria-hidden />
                    <span className={clsx("min-w-0 flex-1 truncate font-semibold", off ? "text-slate-500" : "text-slate-800")}>
                      {name}
                      {off && <span className="ml-1.5 text-[11px] font-normal italic text-slate-500">· hidden</span>}
                    </span>
                    <button
                      type="button"
                      data-testid={`rearrange-up-${s.type}`}
                      aria-label={`Move ${name} up`}
                      disabled={i === 0}
                      onClick={() => move(g.col, g.ids, id, -1)}
                      className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      data-testid={`rearrange-down-${s.type}`}
                      aria-label={`Move ${name} down`}
                      disabled={i === g.ids.length - 1}
                      onClick={() => move(g.col, g.ids, id, 1)}
                      className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      data-testid={`rearrange-hide-${s.type}`}
                      aria-label={off ? `Show ${name}` : `Hide ${name}`}
                      aria-pressed={off}
                      onClick={() => toggleHidden(id)}
                      className={clsx("rounded-md border p-1.5", off ? "border-amber-200 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-600 hover:bg-slate-100")}
                    >
                      {off ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}

        {hidden.size > 0 && (
          <p className="rounded-xl bg-indigo-50 px-3 py-2.5 text-[12px] leading-snug text-indigo-900" data-testid="rearrange-hidden-note">
            Hidden sections stay saved. They just don&apos;t show on your resume or PDF.
          </p>
        )}

        {!single && (
          <button
            type="button"
            onClick={() => setModal("rearrange")}
            className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#4338ca] hover:underline"
            data-testid="rearrange-visual"
          >
            <LayoutGrid size={14} aria-hidden /> Move sections between columns
          </button>
        )}
      </div>

      <div className="border-t border-slate-100 px-3 py-3">
        {confirm ? (
          <div ref={confirmRef} role="alertdialog" aria-modal="true" aria-label="Reset section order" className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12.5px] text-red-800">
            <FocusGuard boxRef={confirmRef} initial="[data-cancel]" returnTo={["[data-testid=rearrange-reset]:not([disabled])", "[data-testid=rearrange-visual]"]} />
            <EscClose onClose={() => setConfirm(false)} />
            <p>Put sections back in the template&apos;s order? Hidden sections stay hidden (use 👁 to show them). You can undo with ↶ right after.</p>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" data-cancel onClick={() => setConfirm(false)} className="rounded-lg px-3 py-1.5 text-[12.5px] font-semibold text-slate-600 hover:bg-white">
                Cancel
              </button>
              <button
                type="button"
                data-testid="rearrange-reset-yes"
                onClick={() => {
                  write(template);
                  setConfirm(false);
                }}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-[12.5px] font-semibold text-white"
              >
                Reset order
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            data-testid="rearrange-reset"
            disabled={!orderChanged}
            onClick={() => setConfirm(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700 hover:bg-red-100 disabled:cursor-default disabled:opacity-50"
          >
            <RotateCcw size={13} aria-hidden /> Reset section order
          </button>
        )}
      </div>
    </aside>
  );
}
