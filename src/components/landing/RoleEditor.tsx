"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { LIB_LEVEL_LABEL, LIB_TEMPLATES, libDept, type LibTemplate } from "@/lib/resumeLibrary";
import s from "./RoleEditor.module.css";

type Sec = [label: string, top: number, height: number, left: number, width: number];
const PREVIEW_BASE = "/templates/library/previews";
const PAGE_W = 794;
const SHOWN_H = 953; // the preview crops page 1 to this height (A4 width x 1.2)
const key = (t: LibTemplate) => `${t.dept}--${t.field}--${t.level}`;
const deptName = (t: LibTemplate) => libDept(t.dept)?.name ?? t.dept;

/** Pills pick real library roles (dept / field / level). */
const POPULAR: Array<{ label: string; k: string }> = [
  { label: "DevOps Engineer", k: "devops-cloud-infrastructure--devops--mid" },
  { label: "SOC Analyst", k: "cybersecurity--soc-blue-team--mid" },
  { label: "Data Scientist", k: "data-ai--data-science--mid" },
  { label: "QA Automation", k: "qa-testing--test-automation--mid" },
  { label: "UI/UX Designer", k: "product-design--ui-ux-design--mid" },
  { label: "Marketing Manager", k: "marketing--digital-marketing--senior" },
  { label: "Accountant", k: "finance-accounting--accounting--mid" },
  { label: "Project Manager", k: "project-business-analysis--project-management--mid" },
];

const BY_KEY = new Map(LIB_TEMPLATES.map((t) => [key(t), t] as const));
const DEFAULT_ROLE = BY_KEY.get("software-engineering--full-stack--junior") ?? LIB_TEMPLATES[0];
const SEARCH = LIB_TEMPLATES.map((t) => ({
  t,
  title: t.title.toLowerCase(),
  hay: `${t.title} ${t.fieldName} ${deptName(t)} ${LIB_LEVEL_LABEL[t.level]}`.toLowerCase(),
}));

export function searchRoles(query: string, limit = 7): LibTemplate[] {
  const words = query.toLowerCase().split(/[\s,/]+/).filter(Boolean);
  if (!words.length) {
    return POPULAR.map((p) => BY_KEY.get(p.k)).filter((x): x is LibTemplate => !!x).slice(0, limit);
  }
  const scored: Array<{ t: LibTemplate; score: number }> = [];
  for (const e of SEARCH) {
    if (!words.every((w) => e.hay.includes(w))) continue;
    let score = 10;
    const q = words.join(" ");
    if (e.title === q) score = 0;
    else if (e.title.startsWith(q)) score = 1;
    else if (words.every((w) => e.title.includes(w))) score = 2;
    else if (e.title.split(/\s+/).some((w) => w.startsWith(words[0]))) score = 3;
    scored.push({ t: e.t, score });
  }
  scored.sort((a, b) => a.score - b.score || a.t.title.length - b.t.title.length);
  return scored.slice(0, limit).map((x) => x.t);
}

function useReduced() {
  const [r, setR] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
}

export default function RoleEditor() {
  const uid = useId();
  const listId = `${uid}-list`;
  const reduced = useReduced();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [role, setRole] = useState<LibTemplate>(DEFAULT_ROLE);
  const [query, setQuery] = useState<string | null>(null); // null = show the selected role
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [sections, setSections] = useState<Record<string, Sec[]> | null>(null);
  const [secIdx, setSecIdx] = useState(1);
  const [manual, setManual] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");

  const results = useMemo(() => searchRoles(query ?? ""), [query]);
  const secs = useMemo(() => (sections?.[key(role)] ?? []).slice(0, 8), [sections, role]);

  useEffect(() => {
    let off = false;
    fetch(`${PREVIEW_BASE}/sections.json?v=20261204`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!off && j) setSections(j as Record<string, Sec[]>); })
      .catch(() => {});
    return () => { off = true; };
  }, []);

  // Gentle auto-walk through the sections until the visitor picks one.
  useEffect(() => {
    if (reduced || manual || secs.length < 2) return;
    const id = window.setInterval(() => setSecIdx((i) => (i + 1) % secs.length), 2600);
    return () => window.clearInterval(id);
  }, [reduced, manual, secs.length]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) { setOpen(false); setQuery(null); } };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const choose = useCallback((t: LibTemplate) => {
    setRole(t);
    setSecIdx(1);
    setManual(false);
    setQuery(null);
    setOpen(false);
    setHi(0);
  }, []);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setHi((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Home" && open) { e.preventDefault(); setHi(0); }
    else if (e.key === "End" && open) { e.preventDefault(); setHi(results.length - 1); }
    else if (e.key === "Enter") { if (open && results[hi]) { e.preventDefault(); choose(results[hi]); } }
    else if (e.key === "Escape") { setOpen(false); setQuery(null); }
  };

  const sec = secs[Math.min(secIdx, secs.length - 1)];
  const ring = sec && sec[1] < SHOWN_H - 20
    ? {
        top: `${(sec[1] / SHOWN_H) * 100}%`,
        height: `${(Math.min(sec[2], SHOWN_H - sec[1]) / SHOWN_H) * 100}%`,
        left: `${(sec[3] / PAGE_W) * 100}%`,
        width: `${(sec[4] / PAGE_W) * 100}%`,
      }
    : null;
  const value = query ?? role.title;
  const activeId = open && results[hi] ? `${uid}-opt-${hi}` : undefined;

  return (
    <section id="find-your-role" className={`rbx-section ${s.sec}`} aria-labelledby={`${uid}-h`}>
      <div className="rbx-container">
        <div className={s.split}>
          <div className={s.left}>
            <p className="rbx-kicker">Templates</p>
            <h2 id={`${uid}-h`} className={`rbx-h2 ${s.h}`}>
              Type your role. <span className="rbx-gradient-text">Watch</span> the resume change.
            </h2>
            <p className="rbx-lead">The preview is a live mini-editor. Pick a role and the template fills in, then open it and make it yours.</p>

            <div className={s.prompt}>
              <label className={s.im} htmlFor={`${uid}-in`}>I’m a</label>
              <div className={s.box} ref={boxRef}>
                <div className={`${s.line} ${open ? s.lineOn : ""}`}>
                  <input
                    id={`${uid}-in`}
                    ref={inputRef}
                    className={s.input}
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={activeId}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Search 263 roles"
                    value={value}
                    onFocus={(e) => { setOpen(true); e.currentTarget.select(); }}
                    onChange={(e) => { setQuery(e.target.value); setOpen(true); setHi(0); }}
                    onKeyDown={onKey}
                  />
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.2" stroke="currentColor" strokeWidth="1.5" /><path d="M10.4 10.4L13.2 13.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                </div>
                {open && (
                  <ul id={listId} role="listbox" aria-label="Matching roles" className={s.suggest}>
                    {results.length === 0 && <li className={s.none} role="presentation">No role matches. Try “engineer” or “manager”.</li>}
                    {results.map((t, i) => (
                      <li
                        key={key(t)}
                        id={`${uid}-opt-${i}`}
                        role="option"
                        aria-selected={i === hi}
                        className={`${s.opt} ${i === hi ? s.optOn : ""}`}
                        onMouseEnter={() => setHi(i)}
                        onMouseDown={(e) => { e.preventDefault(); choose(t); }}
                      >
                        <span>{t.title}</span>
                        <small>{deptName(t)} · {LIB_LEVEL_LABEL[t.level]}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className={s.popular}>
              <p className={s.plabel} id={`${uid}-pop`}>Popular roles</p>
              <div className={s.pills} role="group" aria-labelledby={`${uid}-pop`}>
                {POPULAR.map((p) => {
                  const t = BY_KEY.get(p.k);
                  if (!t) return null;
                  return (
                    <button key={p.k} type="button" className={`${s.pill} ${role === t ? s.pillOn : ""}`} aria-pressed={role === t} onClick={() => choose(t)}>
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className={s.editor} aria-label={`Live preview of the ${role.title} template`}>
            <div className={s.top}>
              <div className={s.dots} aria-hidden="true"><i /><i /><i /></div>
              <div className={s.etitle} aria-live="polite"><em>{role.title}</em></div>
              <a className={s.use} href={role.href}>Use template</a>
            </div>
            <div className={s.body}>
              <nav className={s.rail} aria-label="Resume sections">
                <p>Sections</p>
                {secs.map((x, i) => (
                  <button key={x[0] + i} type="button" className={i === secIdx ? s.railOn : ""} aria-current={i === secIdx ? "true" : undefined} onClick={() => { setSecIdx(i); setManual(true); }}>
                    {x[0]}
                  </button>
                ))}
              </nav>
              <div className={s.canvas}>
                <div className={s.paper}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={key(role)}
                    className={`${s.img} ${loadedKey === key(role) ? s.imgOn : ""}`}
                    src={`${PREVIEW_BASE}/${key(role)}.webp`}
                    alt={`${role.title} resume template, ${deptName(role)}`}
                    width={720}
                    height={864}
                    loading="lazy"
                    decoding="async"
                    onLoad={() => setLoadedKey(key(role))}
                  />
                  {ring && <i className={s.ring} style={ring} aria-hidden="true"><b>{sec?.[0]}</b></i>}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
