"use client";

/**
 * Editor rebuild slice 2: quick design controls (mockup 03). A floating "Colour · changes live" dock over
 * the page while the template switcher is open, plus the same controls for the switcher's Colour and
 * Font & spacing tabs. Every change goes through updateDesign, so canvas, PDF and DOCX stay in sync.
 */
import clsx from "clsx";
import { Check } from "lucide-react";
import { COLOR_PAIRS, DEFAULT_DESIGN, FONT_OPTIONS, type ResumeDesign } from "@/shared";
import { fontStack } from "@/lib/fontStack";
import { useEditorStore } from "@/store/editorStore";

export const SPACING_PRESETS = [
  { id: "compact", label: "Compact", patch: { sectionSpacing: 1, lineHeight: 0 } },
  { id: "normal", label: "Normal", patch: { sectionSpacing: DEFAULT_DESIGN.sectionSpacing, lineHeight: DEFAULT_DESIGN.lineHeight } },
  { id: "roomy", label: "Roomy", patch: { sectionSpacing: 4, lineHeight: 3 } },
] as const;

export function spacingPresetId(d: Pick<ResumeDesign, "sectionSpacing" | "lineHeight">): string {
  return SPACING_PRESETS.find((p) => p.patch.sectionSpacing === d.sectionSpacing && p.patch.lineHeight === d.lineHeight)?.id ?? "custom";
}

export function ColourSwatches({ size = 30, limit }: { size?: number; limit?: number }) {
  const design = useEditorStore((s) => s.document?.design);
  const updateDesign = useEditorStore((s) => s.updateDesign);
  if (!design) return null;
  const pairs = typeof limit === "number" ? COLOR_PAIRS.slice(0, limit) : COLOR_PAIRS;
  return (
    <div className="flex flex-wrap gap-2.5" role="group" aria-label="Colour">
      {pairs.map((pair) => {
        const on = design.accentColor.toLowerCase() === pair.accent.toLowerCase() && (design.inkColor || "").toLowerCase() === pair.ink.toLowerCase();
        return (
          <button
            key={pair.id}
            type="button"
            data-testid={`swatch-${pair.id}`}
            title={pair.label}
            aria-label={pair.label}
            aria-pressed={on}
            onClick={() => updateDesign({ accentColor: pair.accent, inkColor: pair.ink })}
            className={clsx("relative flex items-center justify-center rounded-full transition", on ? "ring-2 ring-slate-900 ring-offset-2" : "hover:scale-105")}
            style={{ width: size, height: size, background: pair.accent }}
          >
            {on && <Check size={13} strokeWidth={3} className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,.6)]" />}
          </button>
        );
      })}
    </div>
  );
}

const selectCls =
  "h-8 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold text-slate-700 outline-none focus:border-[#0f5f59] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200";

export function FontSelect({ testId }: { testId?: string }) {
  const design = useEditorStore((s) => s.document?.design);
  const updateDesign = useEditorStore((s) => s.updateDesign);
  if (!design) return null;
  return (
    <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
      Font
      <select data-testid={testId} aria-label="Font" value={design.fontFamily} onChange={(e) => updateDesign({ fontFamily: e.target.value })} className={selectCls}>
        {FONT_OPTIONS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SpacingSelect({ testId }: { testId?: string }) {
  const design = useEditorStore((s) => s.document?.design);
  const updateDesign = useEditorStore((s) => s.updateDesign);
  if (!design) return null;
  const current = spacingPresetId(design);
  return (
    <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
      Spacing
      <select
        data-testid={testId}
        aria-label="Spacing"
        value={current}
        onChange={(e) => {
          const p = SPACING_PRESETS.find((x) => x.id === e.target.value);
          if (p) updateDesign({ ...p.patch });
        }}
        className={selectCls}
      >
        {current === "custom" && <option value="custom">Custom</option>}
        {SPACING_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FontList() {
  const design = useEditorStore((s) => s.document?.design);
  const updateDesign = useEditorStore((s) => s.updateDesign);
  if (!design) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      {FONT_OPTIONS.map((font) => (
        <button
          key={font.id}
          type="button"
          aria-pressed={design.fontFamily === font.id}
          onClick={() => updateDesign({ fontFamily: font.id })}
          className={clsx(
            "rounded-lg border px-2.5 py-2 text-left text-[13px]",
            design.fontFamily === font.id ? "border-[#0f5f59] bg-[#0f5f59]/5" : "border-slate-200 hover:border-slate-300"
          )}
          style={{ fontFamily: fontStack(font.id) }}
        >
          {font.label}
        </button>
      ))}
    </div>
  );
}

/** Floating dock over the page while the template switcher is open. */
export function ColourDock() {
  return (
    <div
      data-testid="colour-dock"
      className="pointer-events-auto rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-[0_12px_40px_rgba(15,23,42,0.18)] dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">Colour · changes live</div>
      <ColourSwatches size={28} limit={8} />
      <div className="mt-2.5 flex flex-wrap gap-2">
        <FontSelect testId="dock-font" />
        <SpacingSelect testId="dock-spacing" />
      </div>
    </div>
  );
}
