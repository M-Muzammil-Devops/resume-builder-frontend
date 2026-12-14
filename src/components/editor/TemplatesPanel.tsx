"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FocusGuard } from "@/components/a11y/FocusGuard";
import { buildTemplateDesign, resolveLandingPreset, type TemplateMeta } from "@/shared";
import { LANDING_TEMPLATES, type LandingTemplate } from "@/lib/landingTemplates";
import { X } from "lucide-react";
import clsx from "clsx";
import { apiFetch } from "@/lib/api";
import { useEditorStore } from "@/store/editorStore";

import { fontStack } from "@/lib/fontStack";
import { ColourSwatches, FontList, SpacingSelect } from "@/components/editor/ColourDock";
/** Real rendered preview for a catalog template: the landing design that shares its layout. */
function thumbnailFor(template: TemplateMeta): string | null {
  const preset = resolveLandingPreset(template.id) || resolveLandingPreset(template.layoutKey);
  if (!preset) return null;
  return LANDING_TEMPLATES.find((t) => t.id === preset.id)?.image ?? null;
}

/** A Templates-page design as catalog metadata, so applyTemplate re-flows the resume into its layout. */
function designMeta(t: LandingTemplate): TemplateMeta {
  return {
    id: t.id,
    name: t.name,
    department: t.department || "Design",
    layoutKey: t.layoutKey,
    accentColor: t.accentColor,
    fontFamily: t.fontFamily,
    isPremium: false,
    previewLabel: (t.columns ?? (buildTemplateDesign(t.id).columnLayout === "single" ? "single" : "double")) === "single" ? "Single column" : "Two columns",
  };
}

export function TemplatesPanel() {
  const document = useEditorStore((s) => s.document);
  const applyTemplate = useEditorStore((s) => s.applyTemplate);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const [department, setDepartment] = useState("All");
  const [query, setQuery] = useState("");
  const [templates, setTemplates] = useState<TemplateMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<TemplateMeta | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const [role, setRole] = useState("user");
  const [upgrade, setUpgrade] = useState<string | null>(null);
  const [tab, setTab] = useState<"templates" | "colour" | "font">("templates");

  // BUG-1835: Pro is the billing plan (role stays "user" for Pro subscribers), not only the role.
  const [planPro, setPlanPro] = useState(false);
  useEffect(() => {
    apiFetch<{ user: { role?: string } | null }>("/auth/me")
      .then((res) => setRole(res.user?.role || "user"))
      .catch(() => setRole("user"));
    apiFetch<{ user?: { plan?: string }; usage?: { plan?: string } }>("/user/dashboard-summary", { cache: "no-store" })
      .then((res) => setPlanPro([res.user?.plan, res.usage?.plan].some((p) => p === "PRO" || p === "ADMIN")))
      .catch(() => setPlanPro(false));
  }, []);
  const canUsePro = role === "admin" || role === "pro" || planPro;
  // The resume's current template can always be applied again (it is already saved on this resume).
  const locked = (t: TemplateMeta) => Boolean(t.isPremium) && !canUsePro && t.id !== document?.templateId;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const qs =
          department !== "All" ? `?department=${encodeURIComponent(department)}` : "";
        const res = await apiFetch<{ templates: TemplateMeta[] }>(`/templates${qs}`);
        if (!cancelled) setTemplates(res.templates);
      } catch {
        if (!cancelled) setTemplates([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [department]);

  // Item 1 (QA Batch 3): a department template in use is shown at the top, not only deep in the list.
  const currentDept =
    document?.templateId && !LANDING_TEMPLATES.some((t) => t.id === document.templateId)
      ? templates.find((t) => t.id === document.templateId) ?? null
      : null;

  const departments = useMemo(
    () => ["All", ...Array.from(new Set(templates.map((t) => t.department)))],
    [templates]
  );

  const filtered = useMemo(() => {
    return templates.filter((t) => {
      if (!query) return true;
      const q = query.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        t.layoutKey.includes(q)
      );
    });
  }, [templates, query]);

  return (
    <aside className="relative flex h-full w-full shrink-0 flex-col bg-white">
      <div className="relative flex items-center justify-center border-b border-[#eceef1] px-4 py-3.5">
        <div className="text-center">
          <div className="text-[15px] font-semibold text-[#3a414a]">Design</div>
          <div className="text-[11px] text-[#8b939e]">Template, colour, font and spacing</div>
        </div>
        <button
          type="button"
          aria-label="Close templates"
          onClick={() => setActivePanel(null)}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#9aa3ad] hover:bg-[#f1f3f5] hover:text-[#4b5563]"
        >
          <X size={18} />
        </button>
      </div>
      <div className="px-3 pt-3">
        <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-1 text-[12.5px] font-semibold" role="tablist" aria-label="Design">
          {(
            [
              ["templates", "Templates"],
              ["colour", "Colour"],
              ["font", "Font & spacing"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`design-tab-${id}`}
              onClick={() => setTab(id)}
              className={clsx("rounded-md px-2 py-1.5", tab === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "colour" && (
        <div className="rb-scroll flex-1 space-y-3 overflow-y-auto p-4" data-testid="design-colour">
          <p className="text-[12px] text-slate-500">Pick a colour. It changes live on the page and in your downloads.</p>
          <ColourSwatches size={34} />
        </div>
      )}
      {tab === "font" && (
        <div className="rb-scroll flex-1 space-y-4 overflow-y-auto p-4" data-testid="design-font">
          <FontList />
          <SpacingSelect testId="design-spacing" />
          <p className="text-[11.5px] text-slate-400">Fine-tune size, line height and margins in the Design panel.</p>
        </div>
      )}
      {tab === "templates" && (
      <>
      <div className="space-y-2 border-b border-slate-100 p-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search templates…"
          aria-label="Search templates"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-teal-500 focus:ring-2"
        />
        <div className="rb-scroll flex gap-1 overflow-x-auto pb-1">
          {departments.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDepartment(d)}
              className={clsx(
                "shrink-0 rounded-full px-3 py-1 text-xs font-semibold",
                department === d
                  ? "bg-teal-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              )}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <div className="rb-scroll grid flex-1 grid-cols-2 content-start gap-3 overflow-y-auto p-3">
        {currentDept && (
          <div className="col-span-2 flex items-center gap-2 rounded-xl border border-teal-500 bg-[#f3faf8] p-2 ring-2 ring-teal-200" data-testid="template-current-top">
            {thumbnailFor(currentDept) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbnailFor(currentDept) as string} alt="" className="h-14 w-11 shrink-0 rounded border border-black/5 object-cover object-top" />
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#0f5f59]">Current template</div>
              <div className="truncate text-[13px] font-semibold text-slate-900">{currentDept.name}</div>
              <div className="truncate text-[11px] text-slate-500">{currentDept.department}</div>
            </div>
          </div>
        )}
        {department === "All" && (
          <>
            <div className="col-span-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Designs</div>
            {LANDING_TEMPLATES.filter((t) => !query || `${t.name} ${t.blurb}`.toLowerCase().includes(query.toLowerCase())).map((t) => {
              const active = document?.templateId === t.id;
              return (
                <button
                  key={`design-${t.id}`}
                  type="button"
                  data-testid={`design-card-${t.id}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setPending(designMeta(t))}
                  className={clsx(
                    "rounded-xl border p-3 text-left transition hover:border-teal-300 hover:shadow-sm",
                    active ? "border-teal-500 ring-2 ring-teal-200" : "border-slate-200"
                  )}
                >
                  <div className="relative mb-2 aspect-[3/4] overflow-hidden rounded-lg border border-black/5 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={t.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover object-top" />
                    {active && (
                      <span className="absolute right-1.5 top-1.5 rounded-full bg-[#0f5f59] px-2 py-0.5 text-[10px] font-bold text-white" data-testid="template-current">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs font-semibold text-slate-900">{t.name}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{designMeta(t).previewLabel}</div>
                </button>
              );
            })}
            <div className="col-span-2 mt-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">By department</div>
          </>
        )}
        {loading ? (
          <p className="col-span-2 p-4 text-sm text-slate-500">Loading templates…</p>
        ) : filtered.length === 0 ? (
          <p className="col-span-2 p-4 text-sm text-slate-500">No templates match your filters.</p>
        ) : (
          filtered.map((template) => {
            const active = document?.templateId === template.id;
            return (
              <button
                key={template.id}
                type="button"
                onClick={() => {
                  if (locked(template)) {
                    setUpgrade(template.name);
                    return;
                  }
                  setPending(template);
                }}
                aria-current={active ? "true" : undefined}
                className={clsx(
                  "rounded-xl border p-3 text-left transition hover:border-teal-300 hover:shadow-sm",
                  active ? "border-teal-500 ring-2 ring-teal-200" : "border-slate-200"
                )}
              >
                {thumbnailFor(template) ? (
                  <div className="relative mb-2 aspect-[3/4] overflow-hidden rounded-lg border border-black/5 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumbnailFor(template)!}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-top"
                    />
                    <span
                      className="absolute bottom-1.5 right-1.5 h-3 w-3 rounded-full ring-2 ring-white"
                      style={{ background: template.accentColor }}
                      aria-hidden
                    />
                    {active && (
                      <span className="absolute right-1.5 top-1.5 rounded-full bg-[#0f5f59] px-2 py-0.5 text-[10px] font-bold text-white" data-testid="template-current">
                        Current
                      </span>
                    )}
                  </div>
                ) : (
                  <div
                    className="mb-2 aspect-[3/4] rounded-lg border border-black/5 p-2"
                    style={{ background: `${template.accentColor}14` }}
                  >
                    <div className="h-2 w-2/3 rounded" style={{ background: template.accentColor }} />
                    <div className="mt-2 space-y-1">
                      <div className="h-1.5 rounded bg-slate-300/80" />
                      <div className="h-1.5 w-4/5 rounded bg-slate-200" />
                      <div className="h-1.5 w-3/5 rounded bg-slate-200" />
                    </div>
                  </div>
                )}
                <div className="truncate text-xs font-semibold text-slate-900">{template.name}</div>
                <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500">
                  <span>{template.previewLabel}</span>
                  {template.isPremium && <span className="text-amber-600">PRO</span>}
                </div>
              </button>
            );
          })
        )}
      </div>
      <p className="border-t border-slate-100 px-4 py-2.5 text-[11.5px] text-slate-500">
        Switching keeps your content. Only the design changes and the page re-flows.
      </p>
      </>
      )}
      {upgrade && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/95 p-6 text-center">
          <div>
            <p className="text-sm font-semibold text-slate-800">{upgrade} is a Pro template</p>
            <p className="mt-1 text-xs text-slate-500">Upgrade to apply it. Free accounts keep the standard templates.</p>
            <button type="button" className="mt-3 text-sm font-semibold text-teal-700" onClick={() => setUpgrade(null)}>
              Close
            </button>
          </div>
        </div>
      )}
      {pending && (
        <div
          ref={confirmRef}
          className="absolute inset-0 z-20 flex flex-col bg-white"
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-confirm-title"
        >
          <FocusGuard boxRef={confirmRef} />
          <div className="border-b border-[#eceef1] px-4 py-3 text-center">
            <div id="template-confirm-title" className="text-[15px] font-semibold text-[#3a414a]">
              Preview template
            </div>
            <div className="text-[11px] text-[#8b939e]">Apply only after you confirm</div>
          </div>
          <div className="rb-scroll flex-1 overflow-y-auto p-4">
            {thumbnailFor(pending) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbnailFor(pending)!}
                alt={`${pending.name} preview`}
                className="mx-auto w-full max-w-[280px] rounded-xl border border-slate-200 shadow-sm"
              />
            ) : (
            <div
              className="mx-auto max-w-[240px] rounded-xl border border-slate-200 p-3 shadow-sm"
              style={{ fontFamily: fontStack(pending.fontFamily) }}
            >
              <div className="h-2 w-16 rounded-full" style={{ background: pending.accentColor }} />
              <div className="mt-2 h-3 w-2/3 rounded" style={{ background: pending.accentColor }} />
              <div className="mt-3 space-y-1.5">
                <div className="h-1.5 w-full rounded bg-slate-200" />
                <div className="h-1.5 w-5/6 rounded bg-slate-200" />
                <div className="h-1.5 w-4/6 rounded bg-slate-100" />
              </div>
              <div className="mt-3 h-px w-full" style={{ background: pending.accentColor }} />
              <div className="mt-2 space-y-1">
                <div className="h-1.5 w-full rounded bg-slate-200" />
                <div className="h-1.5 w-3/4 rounded bg-slate-100" />
              </div>
            </div>
            )}
            <div className="mt-4 text-center">
              <div className="text-sm font-semibold text-slate-900">{pending.name}</div>
              <div className="mt-1 text-[12px] text-slate-500">
                {pending.department} · {pending.previewLabel}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">{pending.fontFamily}</div>
            </div>
          </div>
          {/* BUG-1950: keep Cancel / Apply above the cookie banner while it is shown (--rb-consent-bottom is 0 otherwise). */}
          <div className="flex gap-2 border-t border-[#eceef1] p-3" style={{ paddingBottom: "calc(0.75rem + var(--rb-consent-bottom, 0px))" }}>
            <button
              type="button"
              onClick={() => setPending(null)}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (locked(pending)) {
                  setUpgrade(pending.name);
                  setPending(null);
                  return;
                }
                applyTemplate(pending);
                setPending(null);
              }}
              className="flex-1 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              Apply template
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
