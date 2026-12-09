"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SiteLogo } from "@/components/brand/SiteLogo";
import { DEPT_NAMES, POSITIONS, type Lvl } from "@/components/landing/roleCatalog";
import { createStarterResume, friendlyError } from "@/components/dashboard/actions";
import { LEVEL_NOTE, createWizardResume, wizardTemplates, TOUR_PENDING_KEY } from "@/lib/firstRun";
import { getToken } from "@/lib/api";

const LEVELS: { id: Lvl; label: string }[] = [
  { id: "junior", label: "Junior" },
  { id: "mid", label: "Mid" },
  { id: "senior", label: "Senior" },
];

/** First-run wizard (mockup 01): field, role and level, template, then the editor opens prefilled. */
export default function NewResumeWizard() {
  const router = useRouter();
  const [dept, setDept] = useState<string | null>(null);
  const [roleTitle, setRoleTitle] = useState<string>("");
  const [level, setLevel] = useState<Lvl>("mid");
  const [tplId, setTplId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const templates = useMemo(() => wizardTemplates(), []);

  useEffect(() => {
    if (!getToken()) router.replace("/login?next=/user/new");
  }, [router]);

  const roles = useMemo(() => POSITIONS.filter((p) => p.group === dept), [dept]);
  const role = roles.find((r) => r.title === roleTitle) ?? null;
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const resumeName = nameDraft ?? (role ? `${role.title} Resume` : "");
  const step = !dept ? 1 : !role ? 2 : 3;

  function pickDept(name: string) {
    setDept(name);
    // BUG-1843: the user picks the role; nothing is chosen for them.
    setRoleTitle("");
    setLevel("mid");
    setTplId((cur) => cur ?? templates[0]?.id ?? null);
  }

  function pickRole(title: string) {
    setRoleTitle(title);
    const pos = roles.find((r) => r.title === title);
    if (pos?.lv) setLevel(pos.lv);
  }

  async function start() {
    if (!role || !tplId || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const id = await createWizardResume({ dept: role.dept, field: role.field, role: role.title, level, templateId: tplId, name: resumeName });
      router.push(`/user/editor/${id}`);
    } catch (err) {
      setError(friendlyError(err, "Could not create your resume. Please try again."));
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function skip() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const id = await createStarterResume();
      try {
        sessionStorage.setItem(TOUR_PENDING_KEY, "1");
      } catch {
        /* ignore */
      }
      router.push(`/user/editor/${id}`);
    } catch (err) {
      setError(friendlyError(err, "Could not create a resume. Please try again."));
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#e8eaed] px-4 py-8 max-[560px]:px-0 max-[560px]:py-0" data-testid="wizard">
      <div className="mx-auto w-full max-w-[860px] rounded-2xl bg-white p-8 shadow-xl max-[560px]:min-h-screen max-[560px]:rounded-none max-[560px]:p-5">
        <div className="flex items-center justify-between">
          <SiteLogo height={26} variant="color" />
          <button type="button" data-testid="wizard-skip" disabled={busy} onClick={skip} className="text-[13px] text-slate-500 hover:text-slate-800 disabled:opacity-50">
            Skip, start blank
          </button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2" aria-hidden>
          {[1, 2, 3].map((n) => (
            <div key={n} className={clsx("h-[3px] rounded-full", n <= step ? "bg-[#4d9d92]" : "bg-slate-200")} />
          ))}
        </div>

        <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[#4d9d92]" data-testid="wizard-step">
          Step {step} of 3 · {step === 1 ? "Your field" : step === 2 ? "Role and level" : "Template"}
        </div>
        <h1 className="mt-1 text-[34px] font-extrabold leading-tight text-slate-900 max-[560px]:text-[26px]">What do you do?</h1>
        <p className="mt-1 text-[14px] text-slate-500">We start you with real example content for your field. Replace it as you go.</p>

        <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Your field">
          {DEPT_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={dept === name}
              data-testid={`wizard-field-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
              onClick={() => pickDept(name)}
              className={clsx(
                "rounded-full border px-4 py-1.5 text-[13px] font-medium transition",
                dept === name ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-500"
              )}
            >
              {name}
            </button>
          ))}
        </div>

        {dept && (
          <section className="mt-6" aria-label="Role and level">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#4d9d92]">Step 2 · Role and level</div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <select
                aria-label="Role"
                data-testid="wizard-role"
                value={roleTitle}
                onChange={(e) => pickRole(e.target.value)}
                className="min-w-[240px] max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[14px] text-slate-800 outline-none focus:ring-2 focus:ring-[#4d9d92]"
              >
                <option value="" disabled>
                  Choose a role
                </option>
                {roles.map((r) => (
                  <option key={r.title} value={r.title}>
                    {r.title}
                  </option>
                ))}
              </select>
              <div className="inline-flex rounded-full bg-slate-100 p-0.5" role="radiogroup" aria-label="Level">
                {LEVELS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    role="radio"
                    aria-checked={level === l.id}
                    data-testid={`wizard-level-${l.id}`}
                    onClick={() => setLevel(l.id)}
                    className={clsx("rounded-full px-4 py-1.5 text-[13px] font-semibold", level === l.id ? "bg-slate-900 text-white" : "text-slate-600")}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-[12.5px] text-slate-500" data-testid="wizard-level-note">
              {LEVEL_NOTE[level]}
            </p>
          </section>
        )}

        {dept && role && (
          <section className="mt-6" aria-label="Template">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#4d9d92]">Step 3 · Template</div>
            <label htmlFor="wizard-name" className="mt-2 block text-[12px] font-semibold text-slate-700">
              Resume name
            </label>
            <input
              id="wizard-name"
              data-testid="wizard-name"
              value={resumeName}
              maxLength={80}
              onChange={(e) => setNameDraft(e.target.value)}
              className="mt-1 w-full max-w-[420px] rounded-lg border border-slate-300 px-3 py-2 text-[14px] text-slate-800 outline-none focus:ring-2 focus:ring-[#4d9d92]"
            />
            <div className="mt-2 grid grid-cols-3 gap-3 max-[560px]:grid-cols-2">
              {templates.map((t) => {
                const on = tplId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    data-testid={`wizard-template-${t.id}`}
                    onClick={() => setTplId(t.id)}
                    className={clsx("rounded-xl border p-2 text-left transition", on ? "border-[#4d9d92] ring-2 ring-[#4d9d92]/40" : "border-slate-200 hover:border-slate-400")}
                  >
                    <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-black/5 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover object-top" />
                      {on && <span className="absolute right-1.5 top-1.5 rounded-full bg-[#4d9d92] px-2 py-0.5 text-[10px] font-bold text-white">Selected</span>}
                    </div>
                    <div className="mt-1.5 text-[13px] font-semibold text-slate-900">{t.name}</div>
                    <div className="text-[11px] text-slate-500">Single column · ATS-safe</div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {error && (
          <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700" role="alert">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-between">
          <button type="button" onClick={() => router.push("/user/dashboard")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            <ArrowLeft size={14} /> Back
          </button>
          <button
            type="button"
            data-testid="wizard-start"
            disabled={!role || !tplId || busy}
            onClick={start}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#4d9d92] px-5 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-[#3f877d] disabled:opacity-50"
          >
            {busy ? "Creating…" : "Start editing"} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </main>
  );
}
