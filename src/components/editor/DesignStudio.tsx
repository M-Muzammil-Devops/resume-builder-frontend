"use client";

/**
 * Plan A · Presets Studio (Design & Font). Six one-tap Looks first, then one-open-at-a-time sections
 * (Template & colour, Font & spacing, Page setup, Alignments & layouts), each with its own Reset, and
 * "Reset all design to template default" in the footer. Text is never changed by anything here.
 */
import { EscClose, FocusGuard } from "@/components/a11y/FocusGuard";
import { useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import clsx from "clsx";
import { ArrowLeft, Check, ChevronDown, FileText, LayoutGrid, Palette, RotateCcw, Sparkles, Type, X } from "lucide-react";
import { COLOR_PAIRS, FONT_OPTIONS, TEMPLATES, pageMarginsIn, isLetterPage, type LookId } from "@/shared";
import { useEditorStore } from "@/store/editorStore";
import { fontStack } from "@/lib/fontStack";
import { designSliderReadout } from "@/lib/phase4Logic";
import { LANDING_TEMPLATES } from "@/lib/landingTemplates";
import {
  LOOKS,
  SECTION_LABEL,
  applyLook,
  designSummary,
  editedCount,
  editedSections,
  lookById,
  resetLook,
  resetSectionDesign,
  templateDefaultDesign,
  type DesignSectionId,
} from "@/lib/designLooks";
import { BACKGROUNDS, ColorUsageGuide, CustomColorPicker, LAYOUTS } from "./DesignPanel";
import { AlignmentsPanel, PageSetupPanel } from "./LayoutPanels";

const TemplatesPanel = dynamic(() => import("./TemplatesPanel").then((m) => m.TemplatesPanel), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-slate-600">Loading templates…</p>,
});

const INDIGO = "#4338ca";

const SPACING = [
  { id: "tight", label: "Tight", lineHeight: 0, sectionSpacing: 1 },
  { id: "normal", label: "Normal", lineHeight: 1, sectionSpacing: 2 },
  { id: "roomy", label: "Roomy", lineHeight: 3, sectionSpacing: 4 },
] as const;

/** Mini page drawn with CSS for each look (no images to load). */
function LookThumb({ id }: { id: LookId }) {
  const line = (w: string, dark = false, center = false) => (
    <div className={clsx("h-[3px] rounded-full", dark ? "bg-slate-700" : "bg-slate-300", center && "mx-auto")} style={{ width: w }} />
  );
  if (id === "modern") {
    return (
      <div className="flex h-full gap-1 p-1.5">
        <div className="w-1/3 space-y-1 rounded-sm bg-indigo-50 p-1">{line("90%", true)}{line("70%")}{line("80%")}</div>
        <div className="flex-1 space-y-1">{line("70%", true)}{line("95%")}{line("85%")}{line("90%")}</div>
      </div>
    );
  }
  const center = id === "classic";
  const gap = id === "compact" ? "space-y-[2px]" : id === "spacious" ? "space-y-[5px]" : "space-y-1";
  return (
    <div className={clsx("h-full p-1.5", gap)}>
      {line("55%", true, center)}
      {line("35%", false, center)}
      {id === "skills-first" && (
        <div className="flex gap-0.5 pt-0.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[5px] w-[22%] rounded-sm bg-indigo-200" />
          ))}
        </div>
      )}
      {line("40%", true)}
      {line("95%")}
      {line("88%")}
      {id !== "compact" && line("70%")}
      {line("40%", true)}
      {line("90%")}
    </div>
  );
}

function Section({
  id,
  open,
  onToggle,
  icon,
  title,
  summary,
  question,
  canReset,
  onReset,
  children,
}: {
  id: DesignSectionId;
  open: boolean;
  onToggle: () => void;
  icon: ReactNode;
  title: string;
  summary: string;
  question: string;
  canReset: boolean;
  onReset: () => void;
  children: ReactNode;
}) {
  const bodyId = `design-sec-${id}`;
  return (
    <section
      data-testid={`studio-section-${id}`}
      className={clsx("rounded-xl border bg-white transition-colors", open ? "border-indigo-200 bg-indigo-50/30" : "border-slate-200")}
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          data-testid={`studio-toggle-${id}`}
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">{icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold text-slate-900">{title}</span>
            <span className="block truncate text-[11.5px] text-slate-600" data-testid={`studio-summary-${id}`}>
              {summary}
            </span>
          </span>
        </button>
        {open && (
          <button
            type="button"
            onClick={onReset}
            disabled={!canReset}
            data-testid={`studio-reset-${id}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 hover:border-slate-400 disabled:cursor-default disabled:opacity-40"
          >
            <RotateCcw size={12} aria-hidden /> Reset
          </button>
        )}
        <button type="button" onClick={onToggle} aria-label={open ? `Close ${title}` : `Open ${title}`} tabIndex={-1} className="shrink-0 p-0.5 text-slate-600">
          <ChevronDown size={16} aria-hidden className={clsx("transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div id={bodyId} className="space-y-4 px-3 pb-4">
          <p className="-mt-1 text-[12px] text-slate-600">{question}</p>
          {children}
        </div>
      )}
    </section>
  );
}

export function DesignStudio({ startOn }: { startOn?: "templates" | "design" }) {
  const document = useEditorStore((s) => s.document);
  const updateDesign = useEditorStore((s) => s.updateDesign);
  const commitDocument = useEditorStore((s) => s.commitDocument);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const [open, setOpen] = useState<DesignSectionId | null>(startOn === "templates" ? "template" : null);
  const [browse, setBrowse] = useState(startOn === "templates");
  const [confirmAll, setConfirmAll] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmBoxRef = useRef<HTMLDivElement>(null);
  const resetAllRef = useRef<HTMLButtonElement>(null);
  // Applying a template (or the phone "Template" button) opens the template list.
  const [seenStart, setSeenStart] = useState(startOn);
  if (seenStart !== startOn) {
    setSeenStart(startOn);
    if (startOn === "templates") setBrowse(true);
  }

  const state = useMemo(() => {
    if (!document) return null;
    return {
      edited: editedSections(document),
      changes: editedCount(document),
      summary: designSummary(document),
      differsFromTemplate: JSON.stringify(document.design) !== JSON.stringify(templateDefaultDesign(document)),
      templateColours: (() => {
        const base = templateDefaultDesign(document);
        const same = (a?: string, b?: string) => (a || "").toLowerCase() === (b || "").toLowerCase();
        return same(document.design.accentColor, base.accentColor) && same(document.design.inkColor || "#343334", base.inkColor || "#343334");
      })(),
    };
  }, [document]);

  if (!document || !state) return null;
  const d = document.design;
  const ink = d.inkColor || "#343334";
  const look = lookById(d.lookId);
  const pair = COLOR_PAIRS.find((p) => p.accent.toLowerCase() === d.accentColor.toLowerCase() && p.ink.toLowerCase() === ink.toLowerCase());
  const templateName =
    TEMPLATES.find((t) => t.id === document.templateId)?.name ??
    LANDING_TEMPLATES.find((t) => t.templateId === document.templateId || t.id === document.templateId)?.name ??
    "Your template";
  const spacing = SPACING.find((s) => s.lineHeight === d.lineHeight && s.sectionSpacing === d.sectionSpacing);
  const lookSpacing =
    look && look.patch.lineHeight === d.lineHeight && look.patch.sectionSpacing === d.sectionSpacing ? `${look.name} spacing` : null;
  const spacingLabel = spacing?.label ?? lookSpacing ?? (d.lineHeight > 2 ? "Roomy · custom" : d.lineHeight < 1 ? "Tight · custom" : "Normal · custom");
  const margins = pageMarginsIn(d);
  const headerAlign = d.headerAlign || (d.headerStyle === "centered" ? "center" : "left");
  const stacked = d.entryLayout === "stacked" || d.entryLayout === "date-left";
  const dateAlign = d.dateAlign || (stacked ? "left" : "right");
  const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
  const toggle = (id: DesignSectionId) => setOpen((cur) => (cur === id ? null : id));
  const isEdited = (id: Exclude<DesignSectionId, "looks">) => state.edited.includes(id);

  if (browse) {
    return (
      <aside className="rb-studio flex h-full w-full flex-col bg-white" data-testid="design-studio-browse">
        <button
          type="button"
          onClick={() => {
            setBrowse(false);
            setOpen("template");
            setActivePanel("design");
          }}
          className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-2.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50"
          data-testid="studio-browse-back"
        >
          <ArrowLeft size={15} aria-hidden /> Design & Font
        </button>
        <div className="min-h-0 flex-1">
          <TemplatesPanel />
        </div>
      </aside>
    );
  }

  return (
    <aside className="rb-studio relative flex h-full w-full flex-col bg-white" data-testid="design-studio">
      <div className="flex items-start justify-between gap-2 border-b border-[#eceef1] px-4 py-3">
        <div className="min-w-0">
          <div className="text-[15px] font-bold text-slate-900">Design & Font</div>
          <div className="text-[12px] text-slate-600">Pick a look first. Fine-tune only if you want.</div>
        </div>
        <button
          type="button"
          aria-label="Close design panel"
          onClick={() => setActivePanel(null)}
          className="rounded-md p-1 text-[#626b76] hover:bg-[#f1f3f5] hover:text-[#4b5563]"
        >
          <X size={18} />
        </button>
      </div>

      <div className="rb-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3 text-sm">
        <Section
          id="looks"
          open={open === "looks"}
          onToggle={() => toggle("looks")}
          icon={<Sparkles size={15} aria-hidden />}
          title="Looks"
          summary={`${look?.name ?? "Template look"}${state.changes ? ` · edited (${state.changes} ${state.changes === 1 ? "change" : "changes"})` : ""}`}
          question="Tap one. Your text never changes."
          canReset={Boolean(look) || state.changes > 0}
          onReset={() => updateDesign(resetLook(document))}
        >
          <div className="grid grid-cols-3 gap-2 max-[360px]:grid-cols-2" role="radiogroup" aria-label="Looks">
            {LOOKS.map((l) => {
              const on = d.lookId === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  data-testid={`look-${l.id}`}
                  onClick={() => commitDocument(applyLook(document, l.id))}
                  className={clsx(
                    "relative flex min-w-0 flex-col rounded-xl border bg-white p-1.5 text-left transition",
                    on ? "border-2 shadow-sm" : "border-slate-200 hover:border-slate-400"
                  )}
                  style={on ? { borderColor: INDIGO } : undefined}
                >
                  {on && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white">
                      <Check size={11} strokeWidth={3} aria-hidden />
                    </span>
                  )}
                  <span className="relative block aspect-[4/3] overflow-hidden rounded-md border border-slate-100 bg-white">
                    <LookThumb id={l.id} />
                    {on && (
                      <span data-testid="look-in-use" className="absolute bottom-1 left-1 rounded bg-emerald-50 px-1 text-[8.5px] font-bold uppercase leading-[14px] text-emerald-700 ring-1 ring-emerald-200">
                        In use
                      </span>
                    )}
                  </span>
                  <span className="mt-1 truncate text-[12px] font-bold text-slate-900">{l.name}</span>
                  <span className="line-clamp-2 text-[10.5px] leading-tight text-slate-600">{l.note}</span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section
          id="template"
          open={open === "template"}
          onToggle={() => toggle("template")}
          icon={<Palette size={15} aria-hidden />}
          title="Template & colour"
          summary={`${templateName} · ${pair?.label ?? (state.templateColours ? "Template colours" : "Custom colour")}`}
          question="Which design and which colours?"
          canReset={isEdited("template")}
          onReset={() => updateDesign(resetSectionDesign(document, "template"))}
        >
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-slate-500">Template</div>
              <div className="truncate text-[13px] font-semibold text-slate-900" data-testid="studio-template-name">
                {templateName}
              </div>
            </div>
            <button
              type="button"
              data-testid="studio-browse-templates"
              onClick={() => {
                setBrowse(true);
                setActivePanel("templates");
              }}
              className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-[12px] font-semibold text-slate-800 hover:bg-slate-50"
            >
              Change template
            </button>
          </div>
          <div>
            <div className="mb-1 text-[12.5px] font-bold text-slate-800">Colour</div>
            <div className="grid grid-cols-5 gap-2.5">
              {COLOR_PAIRS.map((p) => {
                const selected = p === pair;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.label}
                    aria-label={p.label}
                    aria-pressed={selected}
                    onClick={() => updateDesign({ accentColor: p.accent, inkColor: p.ink })}
                    className={clsx(
                      "relative mx-auto flex h-9 w-9 items-center justify-center rounded-full transition",
                      selected ? "ring-2 ring-slate-900 ring-offset-2" : "hover:scale-105"
                    )}
                  >
                    <span className="absolute inset-0 overflow-hidden rounded-full" style={{ background: `linear-gradient(135deg, ${p.ink} 50%, ${p.accent} 50%)` }} />
                    {selected && <Check size={13} strokeWidth={3} className="relative z-[1] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,.65)]" />}
                  </button>
                );
              })}
            </div>
            <ColorUsageGuide ink={ink} accent={d.accentColor} />
            <CustomColorPicker
              ink={ink}
              accent={d.accentColor}
              onInk={(inkColor) => updateDesign({ inkColor })}
              onAccent={(accentColor) => updateDesign({ accentColor })}
            />
          </div>
          <div>
            <div className="mb-1.5 text-[12.5px] font-bold text-slate-800">Page colour</div>
            <div className="grid grid-cols-4 gap-1.5">
              {BACKGROUNDS.map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  aria-pressed={d.background === bg.id}
                  onClick={() => updateDesign({ background: bg.id })}
                  className={clsx(
                    "rounded-lg border px-1 py-1.5 text-[11px] font-semibold",
                    d.background === bg.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"
                  )}
                >
                  {bg.label}
                </button>
              ))}
            </div>
          </div>
        </Section>

        <Section
          id="font"
          open={open === "font"}
          onToggle={() => toggle("font")}
          icon={<Type size={15} aria-hidden />}
          title="Font & spacing"
          summary={`${d.fontFamily} · ${spacingLabel}`}
          question="Which font, and how tight should it be?"
          canReset={isEdited("font")}
          onReset={() => updateDesign(resetSectionDesign(document, "font"))}
        >
          <div className="grid grid-cols-3 gap-1.5">
            {FONT_OPTIONS.map((font) => (
              <button
                key={font.id}
                type="button"
                aria-pressed={d.fontFamily === font.id}
                onClick={() => updateDesign({ fontFamily: font.id })}
                className={clsx(
                  "min-w-0 rounded-lg border px-1.5 py-2 text-center",
                  d.fontFamily === font.id ? "border-2 bg-indigo-50/60" : "border-slate-200 hover:border-slate-400"
                )}
                style={{ fontFamily: fontStack(font.id), ...(d.fontFamily === font.id ? { borderColor: INDIGO } : {}) }}
              >
                <div className="text-[17px] font-semibold leading-none text-slate-900">Aa</div>
                <div className="mt-1 truncate text-[10.5px] text-slate-600">{font.label}</div>
              </button>
            ))}
          </div>
          <div>
            <div className="mb-1.5 text-[12.5px] font-bold text-slate-800">Spacing</div>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Spacing">
              {SPACING.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={spacing?.id === s.id}
                  data-testid={`spacing-${s.id}`}
                  onClick={() => updateDesign({ lineHeight: s.lineHeight, sectionSpacing: s.sectionSpacing })}
                  className={clsx(
                    "rounded-lg border px-2 py-1.5 text-[12px] font-semibold",
                    spacing?.id === s.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700"
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <details className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <summary className="cursor-pointer text-[12px] font-semibold text-slate-700">Fine-tune sizes</summary>
            <div className="mt-2 space-y-3">
              {(
                [
                  ["fontSize", "Font size", d.fontSize],
                  ["lineHeight", "Line height", d.lineHeight],
                  ["sectionSpacing", "Section spacing", d.sectionSpacing],
                ] as const
              ).map(([key, label, value]) => (
                <label key={key} className="block">
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>{label}</span>
                    <span>{designSliderReadout(key, value)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    value={value}
                    aria-label={label}
                    onChange={(e) => updateDesign({ [key]: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </label>
              ))}
            </div>
          </details>
        </Section>

        <Section
          id="page"
          open={open === "page"}
          onToggle={() => toggle("page")}
          icon={<FileText size={15} aria-hidden />}
          title="Page setup"
          summary={`${isLetterPage(d.pageSize) ? "Letter" : "A4"} · ${margins.x.toFixed(2)} in margins`}
          question="Which paper size, and how much white space around the edge?"
          canReset={isEdited("page")}
          onReset={() => updateDesign(resetSectionDesign(document, "page"))}
        >
          <PageSetupPanel bare />
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
            <span>
              <span className="block text-[12.5px] font-semibold text-slate-800">Show branding</span>
              <span className="block text-[11px] text-slate-600">“Made with CVotter” footer</span>
            </span>
            <input
              type="checkbox"
              checked={d.showBranding}
              onChange={(e) => updateDesign({ showBranding: e.target.checked })}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>
        </Section>

        <Section
          id="align"
          open={open === "align"}
          onToggle={() => toggle("align")}
          icon={<LayoutGrid size={15} aria-hidden />}
          title="Alignments & layouts"
          summary={`${cap(headerAlign)} · ${dateAlign === "right" ? "Far right" : "After company"} · ${d.skillsArrangement ? cap(d.skillsArrangement.replace("-", " ")) : "Mixed skills"}`}
          question="Where should each thing sit on the page?"
          canReset={isEdited("align")}
          onReset={() => updateDesign(resetSectionDesign(document, "align"))}
        >
          <AlignmentsPanel bare />
          <div role="group" aria-label="Columns">
            <div className="text-[13px] font-bold text-slate-800">Columns</div>
            <div className="mb-1.5 text-[11.5px] text-slate-600">One column reads best for job portals</div>
            <div className="grid grid-cols-4 gap-1.5">
              {LAYOUTS.map((layout) => (
                <button
                  key={layout.id}
                  type="button"
                  aria-pressed={d.columnLayout === layout.id}
                  onClick={() => updateDesign({ columnLayout: layout.id })}
                  className={clsx(
                    "rounded-lg border px-1 py-1.5 text-[11px] font-semibold",
                    d.columnLayout === layout.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"
                  )}
                >
                  {layout.label}
                </button>
              ))}
            </div>
          </div>
        </Section>
      </div>

      <div className="border-t border-[#eceef1] px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11.5px] text-slate-600">
          <span className="min-w-0 truncate" data-testid="studio-footer-summary">
            {state.edited.length ? `Edited: ${state.edited.map((id) => SECTION_LABEL[id]).join(", ")} changed` : state.summary}
          </span>
          {(state.edited.length > 0 || Boolean(look)) && (
            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800" data-testid="studio-edited-tag">
              Edited
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid="studio-reset-all"
          ref={resetAllRef}
          disabled={!state.differsFromTemplate}
          onClick={() => setConfirmAll(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700 hover:bg-red-100 disabled:cursor-default disabled:opacity-50"
        >
          <RotateCcw size={13} aria-hidden /> Reset all design to template default
        </button>
      </div>

      {confirmAll && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="studio-reset-title"
          aria-describedby="studio-reset-body"
          data-testid="studio-reset-confirm"
          ref={confirmBoxRef}
          className="absolute inset-x-3 bottom-24 z-10 rounded-xl border border-red-200 bg-white p-4 shadow-xl"
        >
          <FocusGuard boxRef={confirmBoxRef} initial="[data-cancel]" opener={resetAllRef} returnTo="[data-testid=studio-reset-all]" />
          <EscClose onClose={() => setConfirmAll(false)} />
          <div id="studio-reset-title" className="flex items-center gap-1.5 text-[13.5px] font-bold text-red-700">
            <RotateCcw size={14} aria-hidden /> Reset all design?
          </div>
          <p id="studio-reset-body" className="mt-1 text-[12.5px] text-slate-600">
            Reset design to the template default? Your text stays the same.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button ref={cancelRef} data-cancel type="button" onClick={() => setConfirmAll(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="button"
              data-testid="studio-reset-confirm-yes"
              onClick={() => {
                commitDocument({ ...document, design: templateDefaultDesign(document) });
                setConfirmAll(false);
              }}
              className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700 hover:bg-red-100"
            >
              Reset design
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-600">You can undo with ↶ right after.</p>
        </div>
      )}
    </aside>
  );
}
