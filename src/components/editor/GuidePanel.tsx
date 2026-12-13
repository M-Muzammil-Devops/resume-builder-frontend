"use client";

/**
 * Editor rebuild, slice 1: guided form editing beside the live page.
 * Step rail (sections in page order, done ticks, resume strength) + a plain form for the
 * selected section + Back/Next. Every change goes through the same store as on-page editing,
 * so the canvas (live preview), autosave, undo, sample marks and exports all stay in sync.
 */

import { EscClose, FocusGuard } from "@/components/a11y/FocusGuard";
import { uniqueSkills } from "@/lib/skillDedupe";
import { useId, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Plus, Trash2, X } from "lucide-react";
import {
  resolveColumns,
  type ResumeDocument,
  type ResumeSection,
} from "@/shared";
import { isPlaceholder, sectionIsEmpty } from "@/lib/placeholders";
import { useEditorStore } from "@/store/editorStore";

type Section = ResumeSection;
type Exp = Extract<Section, { type: "experience" }>;
type Edu = Extract<Section, { type: "education" }>;
type Skills = Extract<Section, { type: "skills" }>;
type Proj = Extract<Section, { type: "projects" }>;
type Header = Extract<Section, { type: "header" }>;

const FORM_TYPES = new Set(["header", "summary", "experience", "skills", "education", "projects"]);

/* ---------- text helpers (the page stores light HTML; the form edits plain text) ---------- */

export function plainText(value: unknown): string {
  return String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Keep the stored value (and its bold/links) unless the text really changed. */
export function storedFromText(text: string, original: string): string {
  if (plainText(original) === text.trim()) return original;
  return escapeHtml(text.trim()).replace(/\n/g, "<br>");
}

const hasFormatting = (v: string) => /<(b|strong|i|em|u|a)\b/i.test(v);

/** A bullet with no number and few words reads vague to recruiters. */
export function vagueBullet(text: string): boolean {
  const t = plainText(text);
  if (!t) return false;
  return !/\d/.test(t) && t.split(/\s+/).length < 9;
}

/* ---------- steps + strength ---------- */

function stepOrder(doc: ResumeDocument): Section[] {
  const byId = new Map(doc.content.sections.map((s) => [s.id, s]));
  const header = doc.content.sections.find((s) => s.type === "header");
  const cols = resolveColumns(doc.content, doc.design.columnLayout);
  const rest = [...cols.left, ...cols.right].map((id) => byId.get(id)).filter((s): s is Section => Boolean(s) && s!.type !== "header");
  return header ? [header, ...rest] : rest;
}

function sectionTitle(s: Section): string {
  if (s.type === "header") return "Contact";
  const t = "title" in s && typeof s.title === "string" ? plainText(s.title) : "";
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : s.type[0].toUpperCase() + s.type.slice(1);
}

function hasSampleUnder(doc: ResumeDocument, id: string): boolean {
  const marks = doc.content.sampleFields;
  if (!marks) return false;
  return Object.keys(marks).some((p) => p === id || p.startsWith(`${id}/`));
}

const real = (v: unknown) => {
  const t = plainText(v);
  return Boolean(t) && !isPlaceholder(v) && !isPlaceholder(t);
};

export function sectionDone(doc: ResumeDocument, s: Section): boolean {
  if (hasSampleUnder(doc, s.id)) return false;
  switch (s.type) {
    case "header":
      return real(s.fullName) && real(s.contact?.email);
    case "summary":
      return real(s.content) && plainText(s.content).length >= 40;
    case "experience":
      return s.items.some((i) => real(i.title) && real(i.company));
    case "skills":
      return s.categories.reduce((n, c) => n + c.skills.filter(real).length, 0) >= 3;
    case "education":
      return s.items.some((i) => real(i.degree) || real(i.school));
    case "projects":
      return s.items.some((i) => real(i.name));
    default:
      return !sectionIsEmpty(s);
  }
}

/** 0–100: finished sections plus how many bullets carry a number or result. */
export function resumeStrength(doc: ResumeDocument): number {
  const steps = stepOrder(doc);
  if (!steps.length) return 0;
  const done = steps.filter((s) => sectionDone(doc, s)).length;
  const bullets = doc.content.sections.flatMap((s) => (s.type === "experience" ? s.items.flatMap((i) => i.bullets ?? []) : [])).filter(real);
  const quantified = bullets.length ? bullets.filter((b) => !vagueBullet(b)).length / bullets.length : 0;
  return Math.round((100 * (done + quantified)) / (steps.length + 1));
}

/** Plain word next to the strength %. */
export function strengthLabel(n: number): string {
  return n < 40 ? "Needs work" : n < 70 ? "Getting there" : n < 90 ? "Good" : "Strong";
}

/* ---------- inputs ---------- */

function useDraft(value: string, commit: (v: string) => void, delay = 400) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (shown !== value) {
    // Changed outside this box (undo, on-page edit): show the new value.
    setShown(value);
    setDraft(value);
  }
  const flush = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (v !== value) commit(v);
  };
  const change = (v: string) => {
    setDraft(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(v), delay);
  };
  return { draft, change, flush };
}

function Field({
  label,
  value,
  onCommit,
  placeholder,
  multiline = false,
  hint,
  sample = false,
  className,
  testId,
}: {
  label: string;
  /** Stored value (may be light HTML). */
  value: string;
  onCommit: (stored: string) => void;
  placeholder?: string;
  multiline?: boolean;
  hint?: ReactNode;
  sample?: boolean;
  className?: string;
  testId?: string;
}) {
  const id = useId();
  // Sample / placeholder text shows as the grey hint, never as text the user must delete.
  const hidden = sample || isPlaceholder(value);
  const shownText = hidden ? "" : plainText(value);
  const ph = hidden && plainText(value) ? plainText(value) : placeholder;
  const { draft, change, flush } = useDraft(shownText, (t) => onCommit(storedFromText(t, hidden ? "" : value)));
  const common = {
    id,
    value: draft,
    placeholder: ph,
    "data-testid": testId,
    onChange: (e: { target: { value: string } }) => change(e.target.value),
    onBlur: () => flush(draft),
    className:
      "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-800 outline-none placeholder:text-slate-500 focus:border-[#0f5f59] focus:ring-2 focus:ring-[#0f5f59]/15 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100",
  };
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-slate-700 dark:text-slate-200">
        {label}
        {sample && <span className="rounded bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800">Sample</span>}
      </label>
      {multiline ? <textarea rows={3} {...common} className={clsx(common.className, "resize-y leading-snug")} /> : <input type="text" {...common} />}
      {hint}
      {!hidden && hasFormatting(value) && (
        <p className="mt-1 text-[10.5px] text-slate-600">Bold and links stay until you change this text here.</p>
      )}
    </div>
  );
}

const MONTH = /^\d{4}-\d{2}$/;

function DateField({ label, value, onCommit, allowPresent = false, testId }: { label: string; value: string; onCommit: (v: string) => void; allowPresent?: boolean; testId?: string }) {
  const id = useId();
  const present = allowPresent && value.trim().toLowerCase() === "present";
  const freeText = !present && value.trim() !== "" && !MONTH.test(value.trim()) && !isPlaceholder(value);
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold text-slate-700 dark:text-slate-200">
        {label}
      </label>
      {present ? (
        <div className="flex h-[38px] items-center rounded-lg border border-slate-300 bg-slate-50 px-3 text-[13px] text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">Present</div>
      ) : (
        <input
          id={id}
          data-testid={testId}
          type={freeText ? "text" : "month"}
          value={isPlaceholder(value) ? "" : value}
          onChange={(e) => onCommit(e.target.value)}
          className="h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-800 outline-none focus:border-[#0f5f59] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        />
      )}
      {allowPresent && (
        <label className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            data-testid={testId ? `${testId}-present` : undefined}
            checked={present}
            onChange={(e) => onCommit(e.target.checked ? "Present" : "")}
            className="h-3.5 w-3.5 accent-[#0f5f59]"
          />
          I work here now
        </label>
      )}
    </div>
  );
}

function Card({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 truncate text-[13px] font-bold text-slate-800 dark:text-slate-100">{title}</div>
        <div className="flex shrink-0 items-center gap-0.5">{actions}</div>
      </div>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-md p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 dark:hover:bg-slate-800"
    >
      {children}
    </button>
  );
}

function AddBtn({ onClick, children, testId }: { onClick: () => void; children: ReactNode; testId?: string }) {
  return (
    <button type="button" data-testid={testId} onClick={onClick} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0f5f59] hover:underline dark:text-emerald-300">
      <Plus size={14} /> {children}
    </button>
  );
}

const newId = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ---------- section forms ---------- */

function useSample() {
  const marks = useEditorStore((s) => s.document?.content.sampleFields);
  return (path: string) => Boolean(marks && path in marks);
}

function HeaderForm({ s }: { s: Header }) {
  const updateSection = useEditorStore((st) => st.updateSection);
  const isSample = useSample();
  const set = (patch: Partial<Header>) => updateSection(s.id, (x) => (x.type === "header" ? { ...x, ...patch } : x));
  const setContact = (key: keyof Header["contact"], v: string) =>
    updateSection(s.id, (x) => {
      if (x.type !== "header") return x;
      const contact = { ...x.contact, [key]: v };
      // A link label and its hyperlink move together when the link was the label itself.
      if (key === "linkedin") {
        const old = x.contact.linkedin || "";
        const href = x.contact.linkedinHref || "";
        if (!href || href === old || href.replace(/^https?:\/\//, "") === old.replace(/^https?:\/\//, "")) {
          contact.linkedinHref = v ? (/^https?:\/\//i.test(v) ? v : `https://${v}`) : "";
        }
      }
      return { ...x, contact };
    });
  const c = s.contact || {};
  const p = (k: string) => isSample(`${s.id}/contact/${k}`);
  return (
    <Card title="Your contact details">
      <Field label="Full name" testId="g-fullName" value={s.fullName} sample={isSample(`${s.id}/fullName`)} onCommit={(fullName) => set({ fullName })} placeholder="Your name" />
      <Field label="Job title" testId="g-title" value={s.title} sample={isSample(`${s.id}/title`)} onCommit={(title) => set({ title })} placeholder="e.g. DevOps Engineer" />
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Email" testId="g-email" value={c.email || ""} sample={p("email")} onCommit={(v) => setContact("email", v)} placeholder="you@email.com" />
        <Field label="Phone" testId="g-phone" value={c.phone || ""} sample={p("phone")} onCommit={(v) => setContact("phone", v)} placeholder="+92 300 1234567" />
        <Field label="Location" value={c.location || ""} sample={p("location")} onCommit={(v) => setContact("location", v)} placeholder="City, Country" />
        <Field label="LinkedIn" value={c.linkedin || ""} sample={p("linkedin")} onCommit={(v) => setContact("linkedin", v)} placeholder="linkedin.com/in/you" />
      </div>
      <Field label="Website or portfolio" value={c.website || ""} sample={p("website")} onCommit={(v) => setContact("website", v)} placeholder="yoursite.com" />
    </Card>
  );
}

function SummaryForm({ s }: { s: Extract<Section, { type: "summary" }> }) {
  const updateSection = useEditorStore((st) => st.updateSection);
  const isSample = useSample();
  const len = plainText(s.content).length;
  return (
    <Card title="Professional summary">
      <Field
        label="2–4 lines about you"
        testId="g-summary"
        multiline
        value={s.content}
        sample={isSample(`${s.id}/content`)}
        onCommit={(content) => updateSection(s.id, (x) => (x.type === "summary" ? { ...x, content } : x))}
        placeholder="Who you are, years of experience, your strongest result."
        hint={<p className="mt-1 text-right text-[10.5px] text-slate-500">{len}/2000</p>}
      />
    </Card>
  );
}

function ExperienceForm({ s }: { s: Exp }) {
  const updateSection = useEditorStore((st) => st.updateSection);
  const addItem = useEditorStore((st) => st.addItem);
  const removeItem = useEditorStore((st) => st.removeItem);
  const moveItem = useEditorStore((st) => st.moveItem);
  const isSample = useSample();
  const patch = (itemId: string, partial: Partial<Exp["items"][number]>) =>
    updateSection(s.id, (x) => (x.type === "experience" ? { ...x, items: x.items.map((it) => (it.id === itemId ? { ...it, ...partial } : it)) } : x));
  const setBullets = (itemId: string, fn: (b: string[]) => string[]) =>
    updateSection(s.id, (x) => (x.type === "experience" ? { ...x, items: x.items.map((it) => (it.id === itemId ? { ...it, bullets: fn([...(it.bullets ?? [])]) } : it)) } : x));
  return (
    <div className="space-y-3">
      {s.items.map((it, idx) => {
        const base = `${s.id}/items/${it.id}`;
        const title = real(it.title) && !isSample(`${base}/title`) ? plainText(it.title) : "New role";
        return (
          <Card
            key={it.id}
            title={`Role ${idx + 1} · ${title}`}
            actions={
              <>
                <IconBtn label="Move role up" disabled={idx === 0} onClick={() => moveItem(s.id, it.id, -1)}><ArrowUp size={14} /></IconBtn>
                <IconBtn label="Move role down" disabled={idx === s.items.length - 1} onClick={() => moveItem(s.id, it.id, 1)}><ArrowDown size={14} /></IconBtn>
                <IconBtn label="Remove role" onClick={() => removeItem(s.id, it.id)}><Trash2 size={14} /></IconBtn>
              </>
            }
          >
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Job title" testId={`g-exp-title-${idx}`} value={it.title} sample={isSample(`${base}/title`)} onCommit={(v) => patch(it.id, { title: v })} placeholder="Role title" />
              <Field label="Company" testId={`g-exp-company-${idx}`} value={it.company} sample={isSample(`${base}/company`)} onCommit={(v) => patch(it.id, { company: v })} placeholder="Company name" />
            </div>
            <div className="grid grid-cols-3 gap-2.5 max-[560px]:grid-cols-2 [&>*:nth-child(3)]:max-[560px]:col-span-2">
              <DateField label="Start" testId={`g-exp-start-${idx}`} value={it.startDate} onCommit={(v) => patch(it.id, { startDate: v })} />
              <DateField label="End" testId={`g-exp-end-${idx}`} value={it.endDate} allowPresent onCommit={(v) => patch(it.id, { endDate: v })} />
              <Field label="Location" value={it.location} sample={isSample(`${base}/location`)} onCommit={(v) => patch(it.id, { location: v })} placeholder="City or Remote" />
            </div>
            <div>
              <div className="mb-1 text-[12px] font-semibold text-slate-700 dark:text-slate-200">What did you achieve?</div>
              <div className="space-y-2">
                {(it.bullets ?? []).map((b, bi) => {
                  const sample = isSample(`${base}/bullets/${bi}`);
                  return (
                    <div key={`${it.id}-${bi}`} className="flex items-start gap-1.5">
                      <Field
                        className="min-w-0 flex-1"
                        label={`Bullet ${bi + 1}`}
                        testId={`g-exp-bullet-${idx}-${bi}`}
                        multiline
                        value={b}
                        sample={sample}
                        onCommit={(v) => setBullets(it.id, (list) => list.map((x, i) => (i === bi ? v : x)))}
                        placeholder="Action + what you did + the result, with a number."
                        hint={!sample && vagueBullet(b) ? <p data-testid="guide-tip" className="mt-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800">💡 Add a number or result to make it stronger.</p> : null}
                      />
                      <div className="pt-6">
                        <IconBtn label={`Remove bullet ${bi + 1}`} onClick={() => setBullets(it.id, (list) => list.filter((_, i) => i !== bi))}><X size={14} /></IconBtn>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2"><AddBtn testId={`g-exp-addbullet-${idx}`} onClick={() => setBullets(it.id, (list) => [...list, ""])}>Add bullet</AddBtn></div>
            </div>
          </Card>
        );
      })}
      <AddBtn testId="g-exp-addrole" onClick={() => addItem(s.id)}>Add another role</AddBtn>
      <p className="rounded-lg bg-slate-50 p-2.5 text-[11.5px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <b>Example:</b> “Cut monthly cloud spend by $18k by rightsizing servers.” Three to five bullets per role is enough.
      </p>
    </div>
  );
}

function SkillsForm({ s }: { s: Skills }) {
  const updateSection = useEditorStore((st) => st.updateSection);
  const removeItem = useEditorStore((st) => st.removeItem);
  const isSample = useSample();
  const patch = (catId: string, partial: Partial<Skills["categories"][number]>) =>
    updateSection(s.id, (x) => (x.type === "skills" ? { ...x, categories: x.categories.map((c) => (c.id === catId ? { ...c, ...partial } : c)) } : x));
  return (
    <div className="space-y-3">
      {s.categories.map((cat, idx) => {
        const base = `${s.id}/categories/${cat.id}`;
        const sampleSkills = cat.skills.some((_, i) => isSample(`${base}/skills/${i}`));
        return (
          <Card
            key={cat.id}
            title={`Group ${idx + 1}`}
            actions={s.categories.length > 1 ? <IconBtn label="Remove group" onClick={() => removeItem(s.id, cat.id)}><Trash2 size={14} /></IconBtn> : null}
          >
            <Field label="Group name" testId={`g-skill-name-${idx}`} value={cat.name} sample={isSample(`${base}/name`)} onCommit={(name) => patch(cat.id, { name })} placeholder="e.g. Cloud" />
            <Field
              label="Skills (comma separated)"
              testId={`g-skill-list-${idx}`}
              value={cat.skills.filter((x) => plainText(x)).join(", ")}
              sample={sampleSkills}
              onCommit={(v) => patch(cat.id, { skills: uniqueSkills(v.split(",").map((x) => x.trim()).filter(Boolean)) })}
              placeholder="AWS, Terraform, Docker"
            />
          </Card>
        );
      })}
      <AddBtn
        testId="g-skill-addgroup"
        onClick={() => updateSection(s.id, (x) => (x.type === "skills" ? { ...x, categories: [...x.categories, { id: newId("sk"), name: "", skills: [] }] } : x))}
      >
        Add skill group
      </AddBtn>
    </div>
  );
}

function EducationForm({ s }: { s: Edu }) {
  const updateSection = useEditorStore((st) => st.updateSection);
  const addItem = useEditorStore((st) => st.addItem);
  const removeItem = useEditorStore((st) => st.removeItem);
  const isSample = useSample();
  const patch = (itemId: string, partial: Partial<Edu["items"][number]>) =>
    updateSection(s.id, (x) => (x.type === "education" ? { ...x, items: x.items.map((it) => (it.id === itemId ? { ...it, ...partial } : it)) } : x));
  return (
    <div className="space-y-3">
      {s.items.map((it, idx) => {
        const base = `${s.id}/items/${it.id}`;
        return (
          <Card key={it.id} title={`School ${idx + 1}`} actions={<IconBtn label="Remove school" onClick={() => removeItem(s.id, it.id)}><Trash2 size={14} /></IconBtn>}>
            <Field label="Degree" testId={`g-edu-degree-${idx}`} value={it.degree} sample={isSample(`${base}/degree`)} onCommit={(v) => patch(it.id, { degree: v })} placeholder="e.g. BS Computer Science" />
            <Field label="School" value={it.school} sample={isSample(`${base}/school`)} onCommit={(v) => patch(it.id, { school: v })} placeholder="University name" />
            <div className="grid grid-cols-3 gap-2.5 max-[560px]:grid-cols-2 [&>*:nth-child(3)]:max-[560px]:col-span-2">
              <DateField label="Start" value={it.startDate} onCommit={(v) => patch(it.id, { startDate: v })} />
              <DateField label="End" value={it.endDate} allowPresent onCommit={(v) => patch(it.id, { endDate: v })} />
              <Field label="Location" value={it.location} sample={isSample(`${base}/location`)} onCommit={(v) => patch(it.id, { location: v })} placeholder="City" />
            </div>
          </Card>
        );
      })}
      <AddBtn onClick={() => addItem(s.id)}>Add school</AddBtn>
    </div>
  );
}

function ProjectsForm({ s }: { s: Proj }) {
  const updateSection = useEditorStore((st) => st.updateSection);
  const addItem = useEditorStore((st) => st.addItem);
  const removeItem = useEditorStore((st) => st.removeItem);
  const isSample = useSample();
  const patch = (itemId: string, partial: Partial<Proj["items"][number]>) =>
    updateSection(s.id, (x) => (x.type === "projects" ? { ...x, items: x.items.map((it) => (it.id === itemId ? { ...it, ...partial } : it)) } : x));
  return (
    <div className="space-y-3">
      {s.items.map((it, idx) => {
        const base = `${s.id}/items/${it.id}`;
        return (
          <Card key={it.id} title={`Project ${idx + 1}`} actions={<IconBtn label="Remove project" onClick={() => removeItem(s.id, it.id)}><Trash2 size={14} /></IconBtn>}>
            <Field label="Project name" value={it.name} sample={isSample(`${base}/name`)} onCommit={(v) => patch(it.id, { name: v })} placeholder="Project name" />
            <Field label="What it does and your result" multiline value={it.description} sample={isSample(`${base}/description`)} onCommit={(v) => patch(it.id, { description: v })} placeholder="One or two lines, with a number." />
            <Field label="Link" value={it.link || ""} sample={isSample(`${base}/link`)} onCommit={(v) => patch(it.id, { link: v })} placeholder="github.com/you/project" />
          </Card>
        );
      })}
      <AddBtn onClick={() => addItem(s.id)}>Add project</AddBtn>
    </div>
  );
}

const STEP_COPY: Record<string, [string, string]> = {
  header: ["How can employers reach you?", "Use a professional email. A city is enough; no full address."],
  summary: ["Sum yourself up", "Two to four lines: who you are, your years of experience and one strong result."],
  experience: ["Where have you worked?", "Start with your latest job. Three to five bullets per role is enough."],
  skills: ["What are you good at?", "Group related skills. Use the words from the job post."],
  education: ["Where did you study?", "Latest degree first. Add GPA only if it helps."],
  projects: ["Show what you built", "Pick projects that match the job you want."],
};

/* ---------- panel ---------- */

export function GuidePanel({ onClose }: { onClose?: () => void } = {}) {
  const doc = useEditorStore((s) => s.document);
  const selectedSectionId = useEditorStore((s) => s.selectedSectionId);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const [lastStep, setLastStep] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  if (!doc) return null;

  const steps = stepOrder(doc);
  const ids = steps.map((s) => s.id);
  if (selectedSectionId && ids.includes(selectedSectionId) && selectedSectionId !== lastStep) {
    // A section picked on the page becomes the current step.
    setLastStep(selectedSectionId);
  }
  const currentId = selectedSectionId && ids.includes(selectedSectionId) ? selectedSectionId : lastStep && ids.includes(lastStep) ? lastStep : ids[0];
  const index = Math.max(0, ids.indexOf(currentId));
  const current = steps[index];
  const strength = resumeStrength(doc);

  const go = (id: string) => {
    setLastStep(id);
    useEditorStore.setState({ selectedSectionId: id, selectedItemId: null });
    window.setTimeout(() => {
      window.document.querySelector(`[data-guide-step="${id}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
      formRef.current?.scrollTo({ top: 0 });
      window.document.querySelector(`[data-section-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
  };

  const copy = current ? STEP_COPY[current.type] : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f7f8f9] dark:bg-slate-950" data-testid="guide-panel">
      <div className="flex items-center gap-3 border-b border-[#eceef1] bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-500">
            <span>Resume strength</span>
            <span data-testid="guide-strength" className="text-slate-800 dark:text-slate-100">
              {strength}% · <span data-testid="guide-strength-label" className={strength < 40 ? "text-amber-700" : strength < 70 ? "text-slate-700" : "text-emerald-700"}>{strengthLabel(strength)}</span>
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-label="Resume strength" aria-valuenow={strength} aria-valuemin={0} aria-valuemax={100}>
            <div className={clsx("h-full rounded-full transition-all", strength < 40 ? "bg-amber-500" : "bg-[#0f5f59] dark:bg-emerald-400")} style={{ width: `${strength}%` }} />
          </div>
        </div>
        <button type="button" aria-label="Close guided editing" onClick={() => (onClose ? onClose() : setActivePanel(null))} className="rounded-md p-1 text-[#626b76] hover:bg-[#f1f3f5] hover:text-[#4b5563]">
          <X size={18} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 max-[560px]:flex-col">
        <nav aria-label="Resume sections" className="rb-scroll w-[150px] shrink-0 overflow-y-auto border-r border-[#eceef1] bg-white px-2 py-3 max-[560px]:w-full max-[560px]:overflow-x-auto max-[560px]:overflow-y-hidden max-[560px]:border-b max-[560px]:border-r-0 max-[560px]:py-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 max-[560px]:hidden">Sections</div>
          <ol className="space-y-0.5 max-[560px]:flex max-[560px]:gap-1 max-[560px]:space-y-0">
            {steps.map((s, i) => {
              const done = sectionDone(doc, s);
              const on = s.id === currentId;
              return (
                <li key={s.id} className="max-[560px]:shrink-0">
                  <button
                    type="button"
                    data-testid={`guide-step-${s.type}`}
                    data-guide-step={s.id}
                    aria-current={on ? "step" : undefined}
                    onClick={() => go(s.id)}
                    className={clsx(
                      "flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-[12.5px]",
                      on ? "bg-slate-100 font-bold text-slate-900 dark:bg-slate-800 dark:text-white" : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
                    )}
                  >
                    <span
                      className={clsx(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                        done ? "bg-[#2f7f74] text-white" : on ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200"
                      )}
                      aria-label={done ? "Done" : undefined}
                    >
                      {done ? <Check size={11} strokeWidth={3} /> : i + 1}
                    </span>
                    <span className="min-w-0 truncate max-[560px]:overflow-visible max-[560px]:whitespace-nowrap">{sectionTitle(s)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div ref={formRef} className="rb-scroll min-w-0 flex-1 overflow-y-auto px-4 py-4">
          {current && (
            <>
              <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#0f5f59] dark:text-emerald-300">
                Step {index + 1} of {steps.length} · {sectionTitle(current)}
              </div>
              <h2 className="mt-0.5 text-[19px] font-bold leading-tight text-slate-900 dark:text-white" data-testid="guide-heading">
                {copy ? copy[0] : sectionTitle(current)}
              </h2>
              <p className="mb-3 mt-0.5 text-[12.5px] text-slate-600 dark:text-slate-500">
                {copy ? copy[1] : "Edit this section right on the page: click any text to change it."}
              </p>
              <div key={current.id}>
                {current.type === "header" && <HeaderForm s={current} />}
                {current.type === "summary" && <SummaryForm s={current} />}
                {current.type === "experience" && <ExperienceForm s={current} />}
                {current.type === "skills" && <SkillsForm s={current} />}
                {current.type === "education" && <EducationForm s={current} />}
                {current.type === "projects" && <ProjectsForm s={current} />}
                {!FORM_TYPES.has(current.type) && (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-[12.5px] text-slate-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300" data-testid="guide-onpage">
                    This section is edited on the page. It is highlighted on the right: click its text to type.
                  </div>
                )}
              </div>
              {current.type !== "header" && <ResetSectionButton sectionId={current.id} name={sectionTitle(current)} />}
              <div className="mt-5 flex items-center justify-between gap-2 pb-6">
                <button
                  type="button"
                  data-testid="guide-back"
                  disabled={index === 0}
                  onClick={() => go(ids[index - 1])}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[12.5px] font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ChevronLeft size={14} /> Back
                </button>
                {index < steps.length - 1 ? (
                  <button
                    type="button"
                    data-testid="guide-next"
                    onClick={() => go(ids[index + 1])}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0f5f59] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#0b4a45]"
                  >
                    Next: {sectionTitle(steps[index + 1])} <ChevronRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="guide-finish"
                    onClick={() => useEditorStore.getState().setModal("download")}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0f5f59] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#0b4a45]"
                  >
                    Done: download <ChevronRight size={14} />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** "Reset this section": back to starter text for this one section only, after a confirm. Undo (↶) restores it. */
function ResetSectionButton({ sectionId, name }: { sectionId: string; name: string }) {
  const [ask, setAsk] = useState(false);
  const askRef = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const resetSection = useEditorStore((s) => s.resetSection);
  if (!ask) {
    return (
      <div className="mt-4">
        <button type="button" data-testid="guide-reset-section" onClick={() => setAsk(true)} className="text-[12px] font-semibold text-red-700 hover:underline">
          ↺ Reset this section
        </button>
        {done && (
          <p data-testid="guide-reset-done" role="status" className="mt-1.5 text-[11.5px] text-slate-600">
            Starter text is back on your resume. Here it shows as a grey hint until you type your own.
          </p>
        )}
      </div>
    );
  }
  return (
    <div ref={askRef} role="alertdialog" aria-modal="true" aria-label={`Reset ${name}`} className="mt-4 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[12px] text-red-800">
      <FocusGuard boxRef={askRef} initial="[data-cancel]" returnTo="[data-testid=guide-reset-section]" />
      <EscClose onClose={() => setAsk(false)} />
      <p>Put the starter sample text back in {name}? Only this section changes. You can undo with ↶ right after.</p>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" data-cancel onClick={() => setAsk(false)} className="rounded-md px-2.5 py-1 font-semibold text-slate-600 hover:bg-white">
          Cancel
        </button>
        <button
          type="button"
          data-testid="guide-reset-section-yes"
          onClick={() => {
            resetSection(sectionId);
            setAsk(false);
            setDone(true);
          }}
          className="rounded-md bg-red-600 px-2.5 py-1 font-semibold text-white"
        >
          Reset section
        </button>
      </div>
    </div>
  );
}
