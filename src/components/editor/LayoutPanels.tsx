"use client";

import { useId, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import {
  MARGIN_IN_MAX,
  MARGIN_IN_MIN,
  MARGIN_IN_STEP,
  clampMarginIn,
  isLetterPage,
  pageMarginsIn,
  type ResumeDesign,
} from "@/shared";
import { useEditorStore } from "@/store/editorStore";

const GREEN = "#14532d";

/** Light-grey rounded panel with a dark-green collapsible header (Design tab). `bare`: body only (Plan A accordion). */
function Collapsible({
  title,
  testId,
  defaultOpen = true,
  bare = false,
  children,
}: {
  title: string;
  testId: string;
  defaultOpen?: boolean;
  bare?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  if (bare) {
    return (
      <div data-testid={testId} className="space-y-4">
        {children}
      </div>
    );
  }
  return (
    <section
      data-testid={testId}
      className="rounded-2xl border border-slate-200 bg-[#f2f4f5] dark:border-slate-700 dark:bg-slate-800/60"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left"
      >
        <span className="text-[15px] font-bold dark:text-emerald-300" style={{ color: GREEN }}>
          {title}
        </span>
        <ChevronDown
          size={18}
          aria-hidden
          className={clsx("shrink-0 transition-transform dark:text-emerald-300", open && "rotate-180")}
          style={{ color: GREEN }}
        />
      </button>
      {open && (
        <div id={bodyId} className="space-y-4 px-4 pb-4">
          {children}
        </div>
      )}
    </section>
  );
}

function FieldLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-bold text-slate-800 dark:text-slate-100">
      {children}
    </label>
  );
}

/** Small white inch box + slider (0.25–1.5 in, step 0.05). */
function InchControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (inches: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value.toFixed(2));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    // The value changed outside this box (slider, undo, template): show it.
    setShown(value);
    setDraft(value.toFixed(2));
  }
  const commit = (raw: string) => {
    const n = Number.parseFloat(raw);
    if (!Number.isFinite(n)) {
      setDraft(value.toFixed(2));
      return;
    }
    const next = clampMarginIn(n);
    setDraft(next.toFixed(2));
    if (next !== value) onChange(next);
  };
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-[88px] shrink-0 items-center rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-800 focus-within:border-emerald-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={MARGIN_IN_MIN}
            max={MARGIN_IN_MAX}
            step={MARGIN_IN_STEP}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
            }}
            className="w-full min-w-0 bg-transparent text-right outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="pl-1 text-slate-500 dark:text-slate-400">in</span>
        </div>
        <input
          type="range"
          aria-label={`${label} slider`}
          min={MARGIN_IN_MIN}
          max={MARGIN_IN_MAX}
          step={MARGIN_IN_STEP}
          value={value}
          onChange={(e) => onChange(clampMarginIn(Number(e.target.value)))}
          className="min-w-0 flex-1 accent-[#14532d] dark:accent-emerald-400"
        />
      </div>
    </div>
  );
}

export function PageSetupPanel({ bare = false }: { bare?: boolean } = {}) {
  const design = useEditorStore((s) => s.document?.design);
  const updateDesign = useEditorStore((s) => s.updateDesign);
  const paperId = useId();
  if (!design) return null;
  const margins = pageMarginsIn(design);
  const letter = isLetterPage(design.pageSize);
  return (
    <Collapsible title="Page Setup" testId="page-setup-panel" bare={bare}>
      <div>
        <FieldLabel htmlFor={paperId}>Paper Size</FieldLabel>
        <div className="relative">
          <select
            id={paperId}
            value={letter ? "US Letter" : "A4"}
            onChange={(e) => updateDesign({ pageSize: e.target.value as ResumeDesign["pageSize"] })}
            className="h-10 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-[13px] text-slate-800 outline-none focus:border-emerald-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="US Letter">Letter (8.5 × 11 Inches)</option>
            <option value="A4">A4 (8.27 × 11.69 Inches)</option>
          </select>
          <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
      </div>
      <InchControl
        label="Left & Right Margins"
        value={margins.x}
        onChange={(marginXIn) => updateDesign({ marginXIn, marginYIn: margins.y })}
      />
      <InchControl
        label="Top & Bottom Margins"
        value={margins.y}
        onChange={(marginYIn) => updateDesign({ marginYIn, marginXIn: margins.x })}
      />
    </Collapsible>
  );
}

/** Selectable mini-preview card: thick dark border + bold label when selected, greyed otherwise. */
function OptionCard({
  label,
  selected,
  onClick,
  children,
  group,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  group: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${group}: ${label}`}
      data-option={label}
      onClick={onClick}
      className={clsx(
        "flex min-w-0 flex-col overflow-hidden rounded-xl bg-white text-left transition dark:bg-slate-900",
        selected
          ? "border-[2.5px] border-slate-900 shadow-sm dark:border-white"
          : "border border-slate-200 opacity-60 hover:opacity-90 dark:border-slate-700"
      )}
    >
      <div className={clsx("min-h-[52px] flex-1 px-2 py-2 text-slate-700 dark:text-slate-200", !selected && "grayscale")}>
        {children}
      </div>
      <div
        className={clsx(
          "border-t px-2 py-1.5 text-center text-[11.5px]",
          selected
            ? "border-slate-900 font-bold text-slate-900 dark:border-white dark:text-white"
            : "border-slate-200 font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400"
        )}
      >
        {label}
      </div>
    </button>
  );
}

const tiny = "text-[8.5px] leading-tight";

function Group({ title, hint, cols, children }: { title: string; hint?: string; cols: 2 | 3; children: ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <div className={clsx("text-[13px] font-bold text-slate-800 dark:text-slate-100", hint ? "mb-0" : "mb-1.5")}>{title}</div>
      {hint && <div className="mb-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">{hint}</div>}
      <div className={clsx("grid gap-2", cols === 3 ? "grid-cols-3" : "grid-cols-2")}>{children}</div>
    </div>
  );
}

export function AlignmentsPanel({ bare = false }: { bare?: boolean } = {}) {
  const design = useEditorStore((s) => s.document?.design);
  const updateDesign = useEditorStore((s) => s.updateDesign);
  if (!design) return null;

  const header = design.headerAlign || (design.headerStyle === "centered" ? "center" : "left");
  const stacked = design.entryLayout === "stacked" || design.entryLayout === "date-left";
  const dateAlign = design.dateAlign || (stacked ? "left" : "right");
  const locAlign = design.locationAlign || (stacked ? "left" : "right");
  const skills = design.skillsArrangement;
  // Dates in a left column (date-left) can't be placed on the company line: switch to the one-row layout.
  const entryFix = design.entryLayout === "date-left" ? { entryLayout: "side-meta" as const } : {};
  const setMeta = (patch: Pick<ResumeDesign, "dateAlign" | "locationAlign">) =>
    updateDesign({ dateAlign: dateAlign, locationAlign: locAlign, ...patch, ...entryFix });

  return (
    <Collapsible title="Alignments & Layouts" testId="alignments-panel" bare={bare}>
      <Group title="Header Alignment" hint="Where your name and contact line sit" cols={3}>
        {(["left", "center", "right"] as const).map((a) => (
          <OptionCard
            key={a}
            group="Header Alignment"
            label={a[0].toUpperCase() + a.slice(1)}
            selected={header === a}
            onClick={() => updateDesign({ headerAlign: a })}
          >
            <div style={{ textAlign: a }}>
              <div className="text-[10px] font-bold leading-tight text-slate-900 dark:text-white">Full Name</div>
              <div className={clsx(tiny, "mt-0.5 text-slate-500")}>Information • Information</div>
            </div>
          </OptionCard>
        ))}
      </Group>

      <Group title="Date Alignment" hint="Right after the company, or far right" cols={2}>
        <OptionCard group="Date Alignment" label="Left" selected={dateAlign === "left"} onClick={() => setMeta({ dateAlign: "left" })}>
          <div className={tiny}>
            <span className="font-semibold text-slate-800 dark:text-slate-100">Company 01</span>
            <span className="text-slate-500"> • 01/2022 - Present</span>
          </div>
        </OptionCard>
        <OptionCard group="Date Alignment" label="Right" selected={dateAlign === "right"} onClick={() => setMeta({ dateAlign: "right" })}>
          {/* Narrow card: the date drops under the company, right-aligned, instead of being clipped. */}
          <div className={clsx(tiny, "flex flex-wrap items-baseline justify-between gap-x-1")} data-testid="date-align-right-sample">
            <span className="min-w-0 font-semibold text-slate-800 dark:text-slate-100">Company 01</span>
            <span className="ml-auto min-w-0 text-right text-slate-500">01/2022 - Present</span>
          </div>
        </OptionCard>
      </Group>

      <Group title="Location Alignment" hint="Right after the company, or far right" cols={2}>
        <OptionCard group="Location Alignment" label="Left" selected={locAlign === "left"} onClick={() => setMeta({ locationAlign: "left" })}>
          <div className={tiny}>
            <span className="font-semibold text-slate-800 dark:text-slate-100">Company 01</span>
            <span className="text-slate-500"> • Location</span>
          </div>
        </OptionCard>
        <OptionCard group="Location Alignment" label="Right" selected={locAlign === "right"} onClick={() => setMeta({ locationAlign: "right" })}>
          <div className={clsx(tiny, "flex items-baseline justify-between gap-1")}>
            <span className="font-semibold text-slate-800 dark:text-slate-100">Company 01</span>
            <span className="text-slate-500">Location</span>
          </div>
        </OptionCard>
      </Group>

      <Group title="Skills Layout" hint="How your skills are listed" cols={3}>
        <OptionCard group="Skills Layout" label="Comma Separated" selected={skills === "comma"} onClick={() => updateDesign({ skillsArrangement: "comma" })}>
          {[0, 1].map((i) => (
            <div key={i} className={clsx(tiny, i && "mt-1")}>
              <span className="font-semibold text-slate-800 dark:text-slate-100">Category:</span> Skill, Skill, Skill
            </div>
          ))}
        </OptionCard>
        <OptionCard group="Skills Layout" label="Comma Separated List" selected={skills === "comma-list"} onClick={() => updateDesign({ skillsArrangement: "comma-list" })}>
          {[0, 1].map((i) => (
            <div key={i} className={clsx(tiny, "flex gap-1", i && "mt-1")}>
              <span>•</span>
              <span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">Category:</span> Skill, Skill, Skill
              </span>
            </div>
          ))}
        </OptionCard>
        <OptionCard group="Skills Layout" label="Columns" selected={skills === "columns"} onClick={() => updateDesign({ skillsArrangement: "columns" })}>
          <div className={clsx(tiny, "grid grid-cols-2 gap-x-1.5 gap-y-0.5")} data-testid="skills-columns-sample">
            {[0, 1].map((i) => (
              <div key={i} className="min-w-0">
                <div className="truncate font-semibold text-slate-800 dark:text-slate-100">Group</div>
                <div className="truncate">Skill</div>
                <div className="truncate">Skill</div>
              </div>
            ))}
          </div>
        </OptionCard>
      </Group>
      {!skills && (
        <p className="-mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          Now: each skills section keeps its own style. Pick one to use it everywhere.
        </p>
      )}
    </Collapsible>
  );
}
