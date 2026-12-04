"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { getToken } from "@/lib/api";
import { PENDING_TEMPLATE_KEY } from "@/lib/landingTemplates";
import { createResumeFromRoleTemplate } from "@/lib/continueAfterAuth";
import { clearPendingRole, savePendingRole } from "@/lib/pendingRole";
import { ROLE_TEMPLATE_DEPTS, roleTemplateKey } from "@/lib/roleTemplates/keys";
import type { PaperInfo } from "./RolePaper";
import { LIB_LEVEL_LABEL, LIB_TEMPLATES, type LibLevel, type LibTemplate } from "@/lib/resumeLibrary";
import { DEPT_NAMES, POSITIONS, type Lvl, type Pos } from "./roleCatalog";
import s from "./RoleEditor.module.css";

/** Phase 1: role templates render with the editor's ResumeCanvas, loaded only when needed. */
const RolePaper = dynamic(() => import("./RolePaper"), { ssr: false });
const SHEET_H = 1123; // editor sheet height (A4 at 96 dpi)
const SHEET_STRIDE = SHEET_H + 36; // sheet + gap in the editor canvas
const HOVER_ZOOM = 2;

type Sec = [label: string, top: number, height: number, left: number, width: number];
type SecInfo = [height: number, pages: number, secs: Sec[]];

const PREVIEW_BASE = "/templates/library/previews2";
const PREVIEW_2X = "/templates/library/previews2x";
const SECTIONS_URL = `${PREVIEW_BASE}/sections.json?v=20261204b`;
const preview2x = (src: string) => src.replace("/previews2/", "/previews2x/");
const PAGE_W = 794; // template width in px (A4)
const PAGE_H = 1123; // one printed A4 page
const MARGIN = 45; // print margin top and bottom
const FLOW = PAGE_H - MARGIN * 2; // content height per printed page (1033)
const LEVELS: Lvl[] = ["junior", "mid", "senior"];

const key = (t: LibTemplate) => `${t.dept}--${t.field}--${t.level}`;
const BY_KEY = new Map(LIB_TEMPLATES.map((t) => [key(t), t] as const));
const posId = (p: Pos) => `${p.group}|${p.title}`;

/** Library levels that exist for a position's field, in order. */
const LEVELS_OF = new Map<string, LibLevel[]>();
for (const t of LIB_TEMPLATES) {
  const k = `${t.dept}/${t.field}`;
  LEVELS_OF.set(k, [...(LEVELS_OF.get(k) ?? []), t.level]);
}
const levelsOf = (p: Pos) => LEVELS_OF.get(`${p.dept}/${p.field}`) ?? [];

/** Pick the template for a position and a wanted level (nearest level if that one is missing). */
function resolve(p: Pos, want: Lvl): { tpl: LibTemplate; level: LibLevel } | null {
  const have = levelsOf(p);
  if (!have.length) return null;
  let level: LibLevel;
  if (have.includes(want)) level = want;
  else {
    const wi = LEVELS.indexOf(want);
    const ranked = have
      .filter((l) => LEVELS.includes(l as Lvl))
      .sort((a, b) => Math.abs(LEVELS.indexOf(a as Lvl) - wi) - Math.abs(LEVELS.indexOf(b as Lvl) - wi) || LEVELS.indexOf(b as Lvl) - LEVELS.indexOf(a as Lvl));
    level = ranked[0] ?? have[0];
  }
  const tpl = BY_KEY.get(`${p.dept}--${p.field}--${level}`);
  return tpl ? { tpl, level } : null;
}

/** Popular picks (real positions from the catalog). */
const POPULAR: Array<{ label: string; title: string; lv?: Lvl }> = [
  { label: "Full Stack Dev", title: "Full Stack Developer", lv: "junior" },
  { label: "DevOps Engineer", title: "DevOps Engineer" },
  { label: "SOC Analyst", title: "SOC Analyst" },
  { label: "Data Scientist", title: "Data Scientist" },
  { label: "QA Automation", title: "Test Automation Engineer (SDET)" },
  { label: "UI/UX Designer", title: "UI/UX Designer" },
  { label: "Marketing Manager", title: "Marketing Manager", lv: "senior" },
  { label: "Accountant", title: "Accountant" },
  { label: "Project Manager", title: "Project Manager" },
];
const popularPos = (title: string) => POSITIONS.find((p) => p.title === title);
const DEFAULT_POS = popularPos("Full Stack Developer") ?? POSITIONS[0];

const DEPT_GROUPS = DEPT_NAMES.map((name) => ({ name, items: POSITIONS.filter((p) => p.group === name) }));


/** Nav bottom edge (sticky bar) and cookie-banner top, for keeping the preview in the safe band. */
function navCeiling(): number {
  const nav = document.querySelector("[data-site-nav]");
  const r = nav?.getBoundingClientRect();
  if (r && r.height > 0 && r.bottom > 0 && r.top < 220) return Math.ceil(r.bottom);
  return 0;
}
function bannerFloor(): number {
  const banner = document.querySelector("[aria-label='Cookie consent']");
  const r = banner?.getBoundingClientRect();
  if (r && r.height > 0 && r.top < window.innerHeight && r.bottom > 0) return r.top;
  return window.innerHeight;
}

/** BUG-1813 / BUG-1817: scroll the preview card so it sits fully between the sticky nav and the cookie banner. */
function revealEditor(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  const ceiling = navCeiling() + 8;
  const floor = bannerFloor() - 8;
  const r = el.getBoundingClientRect();
  if (r.top >= ceiling && r.bottom <= floor + 1) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
}

/* ---------- search ---------- */
const LEVEL_WORDS: Record<string, Lvl> = { junior: "junior", jr: "junior", entry: "junior", fresher: "junior", intern: "junior", mid: "mid", middle: "mid", intermediate: "mid", senior: "senior", sr: "senior" };
const ABBR: Record<string, string[]> = {
  mgr: ["manager"], mngr: ["manager"], sec: ["security"], arch: ["architect"], exec: ["executive"], biz: ["business"],
  fe: ["frontend"], be: ["backend"], fs: ["full"], admin: ["administrator", "administration"],
  eng: ["engineer", "engineering"],
  dev: ["developer", "devops", "devsecops"],
  ops: ["operations"], acct: ["accountant", "accounting"], hr: ["human"],
};
const DEPT_ALIAS: Record<string, string> = {
  "Cyber Security": "cybersecurity infosec",
  "Data & AI": "data ai analytics",
  "QA & Testing": "qa quality testing",
  "Healthcare": "health medical hospital",
  "Human Resources": "hr",
  "Executive / C-Level": "executive c-level leadership management",
  "Admin & Office": "administration office",
  "Customer Support": "customer service support",
  "UI/UX Design": "ui ux design designer",
  "Research & Development": "r&d research development",
};
const words = (x: string) => x.toLowerCase().split(/[^a-z0-9+#&]+/).filter(Boolean);

type Entry = { p: Pos; title: string; tw: string[]; kw: string[]; dw: string[]; idx: number };
const ENTRIES: Entry[] = POSITIONS.map((p, idx) => ({
  p,
  idx,
  title: words(p.title).join(" "),
  tw: words(p.title),
  kw: words(p.kw),
  dw: words(`${p.group} ${DEPT_ALIAS[p.group] ?? ""}`),
}));

type Parsed = { tokens: string[]; level?: Lvl };
function parse(query: string): Parsed {
  let level: Lvl | undefined;
  const tokens: string[] = [];
  for (const w of words(query)) {
    if (LEVEL_WORDS[w]) level = LEVEL_WORDS[w];
    else tokens.push(w);
  }
  return { tokens, level };
}
const prefixAny = (list: string[], cands: string[]) => list.some((w) => cands.some((c) => w.startsWith(c)));
const containsAny = (list: string[], tok: string) => tok.length >= 3 && list.some((w) => w.includes(tok));
/** Short aliases (dev, eng) must match a whole expanded token (developer, not development). */
const abbrHit = (list: string[], tok: string) => {
  const exp = ABBR[tok];
  if (!exp) return false;
  return list.some((w) => w === tok || exp.some((e) => w === e || w.startsWith(e)));
};

export type Hit = { p: Pos; score: number };
/** Match every typed word as a prefix (Dev = Developer, Eng = Engineer). Level words (Jr, Sr, Junior...) pick the level instead. */
export function searchPositions(query: string, limit = 14): { hits: Hit[]; level?: Lvl } {
  const { tokens, level } = parse(query);
  if (!tokens.length) {
    const hits = POPULAR.map((x) => popularPos(x.title)).filter((p): p is Pos => !!p).map((p, i) => ({ p, score: i }));
    return { hits, level };
  }
  const q = tokens.join(" ");
  const hits: Hit[] = [];
  for (const e of ENTRIES) {
    const cands = tokens.map((t) => (ABBR[t] ? ABBR[t] : [t]));
    let sum = 0;
    let ok = true;
    for (let i = 0; i < tokens.length && ok; i++) {
      const tok = tokens[i];
      if (ABBR[tok]) {
        if (abbrHit(e.tw, tok)) sum += e.tw.some((w) => w === "developer" || w === "engineer") ? -0.5 : 0;
        else if (abbrHit(e.kw, tok)) sum += 0.6;
        else ok = false;
      } else {
        const c = cands[i];
        if (prefixAny(e.tw, c)) sum += 0;
        else if (prefixAny(e.kw, c)) sum += 0.6;
        else if (prefixAny(e.dw, c)) sum += 1;
        else if (containsAny(e.tw, tok) || containsAny(e.kw, tok)) sum += 2;
        else if (containsAny(e.dw, tok)) sum += 3;
        else ok = false;
      }
    }
    if (!ok) continue;
    let score = sum + 2;
    if (e.title === q) score -= 6;
    else if (!tokens.some((t) => ABBR[t]) && e.title.startsWith(q)) score -= 3;
    else if (tokens.every((t, i) => prefixAny(e.tw, cands[i]))) score -= 1;
    const deptHit = tokens.every((t, i) => prefixAny(e.dw, cands[i]));
    if (deptHit) score = tokens.every((t, i) => prefixAny(e.tw, cands[i])) ? Math.min(score, 5) : 5;
    hits.push({ p: e.p, score: score + e.idx * 0.001 });
  }
  hits.sort((a, b) => a.score - b.score);
  return { hits: hits.slice(0, limit), level };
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

const LVL_LABEL: Record<Lvl, string> = { junior: "Junior", mid: "Mid", senior: "Senior" };

export default function RoleEditor() {
  const uid = useId();
  const listId = `${uid}-list`;
  const reduced = useReduced();
  const boxRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLElement>(null);
  const [bannerCapped, setBannerCapped] = useState(false);

  // BUG-1813 / BUG-1817: cap the preview card so it stays fully between the sticky nav and the cookie banner.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const GAP = 8;
    const clear = () => {
      el.style.maxHeight = "";
      el.style.height = "";
      el.style.width = "";
      el.style.maxWidth = "";
      el.style.removeProperty("--rb-paper-max");
      setBannerCapped(false);
    };
    const apply = () => {
      const floor = bannerFloor() - GAP;
      const ceiling = navCeiling() + GAP;
      const bannerOn = floor + GAP < window.innerHeight;
      if (!bannerOn) { clear(); return; }
      let top = el.getBoundingClientRect().top;
      const vis = el.getBoundingClientRect();
      const inView = vis.bottom > ceiling && vis.top < floor;
      let cap = Math.floor(floor - top);
      // On a short mobile view the card would only have a thin paper strip. Slide it up
      // so it fills the band between the sticky nav and the cookie banner.
      if (inView && cap < 300) {
        const dy = top - ceiling;
        if (Math.abs(dy) > 4) {
          window.scrollBy({ top: dy, behavior: "auto" });
          top = el.getBoundingClientRect().top;
          cap = Math.floor(floor - top);
        }
      }
      if (cap >= 160) {
        el.style.maxHeight = `${cap}px`;
        el.style.height = `${cap}px`;
        el.style.width = "100%";
        el.style.maxWidth = "100%";
        const canvas = el.querySelector("[data-preview-canvas]");
        const avail = canvas ? Math.floor(floor - canvas.getBoundingClientRect().top) : cap - 140;
        el.style.setProperty("--rb-paper-max", `${Math.max(72, avail)}px`);
        setBannerCapped(true);
      } else {
        clear();
      }
    };
    apply();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    window.addEventListener("scroll", apply, { passive: true });
    window.addEventListener("resize", apply);
    document.fonts?.ready.then(apply).catch(() => undefined);
    const raf = requestAnimationFrame(() => requestAnimationFrame(apply));
    return () => {
      ro?.disconnect();
      window.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      cancelAnimationFrame(raf);
      el.style.maxHeight = "";
      el.style.height = "";
      el.style.width = "";
      el.style.maxWidth = "";
      el.style.removeProperty("--rb-paper-max");
    };
  }, []);
  const [pos, setPos] = useState<Pos>(DEFAULT_POS);
  const [want, setWant] = useState<Lvl>(DEFAULT_POS.lv ?? "junior");
  const [query, setQuery] = useState<string | null>(null); // null = show the selected role
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [openDept, setOpenDept] = useState<string | null>(null);
  const [info, setInfo] = useState<Record<string, SecInfo> | null>(null);
  const [secIdx, setSecIdx] = useState(1);
  const [page, setPage] = useState(0);
  const [manual, setManual] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  const router = useRouter();
  const paperRef = useRef<HTMLDivElement>(null);
  const [paperW, setPaperW] = useState(0);
  const [roleInfo, setRoleInfo] = useState<PaperInfo | null>(null);
  const [lens, setLens] = useState<{ x: number; y: number } | null>(null);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);

  const found = useMemo(() => searchPositions(query ?? ""), [query]);
  const results = found.hits;
  const browsing = parse(query ?? "").tokens.length === 0;
  const popularList = useMemo(
    () => POPULAR.map((x) => popularPos(x.title)).filter((p): p is Pos => !!p),
    [],
  );
  const options: Pos[] = browsing
    ? [...popularList, ...((openDept && DEPT_GROUPS.find((d) => d.name === openDept)?.items) || [])]
    : results.map((h) => h.p);
  const groups = useMemo(() => {
    const out: Array<{ name: string; items: Array<{ p: Pos; i: number }> }> = [];
    results.forEach((h, i) => {
      const name = h.p.group;
      let g = out.find((x) => x.name === name);
      if (!g) { g = { name, items: [] }; out.push(g); }
      g.items.push({ p: h.p, i });
    });
    return out;
  }, [results]);

  if (options.length && hi >= options.length) setHi(options.length - 1);

  const resolved = useMemo(() => resolve(pos, want), [pos, want]);
  const tpl = resolved?.tpl ?? null;
  const k = tpl ? key(tpl) : "";
  // Phase 1: departments with role templates show the real editor render, every role has 3 levels.
  const isRole = ROLE_TEMPLATE_DEPTS.has(pos.dept);
  const roleKey = isRole ? roleTemplateKey(pos.dept, pos.field, want) : "";
  const roleData = isRole && roleInfo?.key === roleKey ? roleInfo : null;
  const data = isRole ? undefined : info?.[k];
  const secs = useMemo<Sec[]>(() => (isRole ? ((roleData?.secs as Sec[] | undefined) ?? []) : (data?.[2] ?? [])), [isRole, roleData, data]);
  const totalH = data?.[0] ?? 0;
  const pages = Math.max(1, isRole ? (roleData?.sheets ?? 1) : (data?.[1] ?? 1));
  const have: Lvl[] = isRole ? LEVELS : (levelsOf(pos) as Lvl[]);
  const switchable = have.some((l) => LEVELS.includes(l as Lvl));

  // Scale of the 794 px sheet inside the preview paper.
  useEffect(() => {
    const el = paperRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPaperW(el.clientWidth));
    ro.observe(el);
    setPaperW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let off = false;
    fetch(SECTIONS_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!off && j) setInfo(j as Record<string, SecInfo>); })
      .catch(() => {});
    return () => { off = true; };
  }, []);

  const pageOf = useCallback(
    (x: Sec | undefined) => (x ? Math.min(pages - 1, Math.max(0, Math.floor(x[1] / (isRole ? SHEET_STRIDE : FLOW)))) : 0),
    [pages, isRole],
  );

  const selectSec = useCallback((i: number, byUser: boolean) => {
    setSecIdx(i);
    setPage(pageOf(secs[i]));
    if (byUser) setManual(true);
  }, [pageOf, secs]);

  // Gentle auto-walk through the sections until the visitor picks one.
  useEffect(() => {
    if (reduced || manual || secs.length < 2) return;
    const id = window.setInterval(() => {
      setSecIdx((i) => {
        const n = (i + 1) % secs.length;
        setPage(pageOf(secs[n]));
        return n;
      });
    }, 2800);
    return () => window.clearInterval(id);
  }, [reduced, manual, secs, pageOf]);

  // New role or level: start again on page 1.
  const [seenKey, setSeenKey] = useState(k);
  if (seenKey !== k) {
    setSeenKey(k);
    setSecIdx(1);
    setPage(0);
  }

  const [suggestH, setSuggestH] = useState(320);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { const t = e.target as HTMLElement | null; if (!boxRef.current?.contains(t) && !t?.closest?.("[data-role-dept]")) { setOpen(false); setQuery(null); } };
    const measure = () => {
      const el = boxRef.current;
      if (!el) return;
      const anchor = el.querySelector("input") || el;
      const bottom = anchor.getBoundingClientRect().bottom;
      const banner = document.querySelector("[aria-label='Cookie consent']");
      const br = banner?.getBoundingClientRect();
      const bannerTop = br && br.height > 0 && br.top < window.innerHeight ? br.top : window.innerHeight;
      const room = Math.floor(bannerTop - bottom - 20);
      setSuggestH(Math.max(140, Math.min(520, room)));
    };
    measure();
    const later = window.setTimeout(measure, 200);
    document.addEventListener("mousedown", away);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(later);
      document.removeEventListener("mousedown", away);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !openDept) return;
    const id = requestAnimationFrame(() => {
      const root = boxRef.current?.querySelector("[role=listbox]");
      const btn = root?.querySelector<HTMLElement>("button[aria-expanded='true']");
      if (!root || !btn) return;
      const c = root.getBoundingClientRect();
      const r = btn.getBoundingClientRect();
      if (r.top < c.top || r.bottom > c.bottom) root.scrollTop += r.top - c.top - 6;
    });
    return () => cancelAnimationFrame(id);
  }, [open, openDept]);

  const choose = useCallback((p: Pos, typed?: Lvl, forced?: Lvl) => {
    setPos(p);
    const lv = typed ?? forced ?? p.lv;
    if (lv) setWant(lv);
    setManual(false);
    setQuery(null);
    setOpen(false);
    setHi(0);
    // BUG-1813: bring the preview card into view above the cookie banner after a pick.
    requestAnimationFrame(() => requestAnimationFrame(() => revealEditor(editorRef.current)));
  }, []);

  const openGroup = useCallback((name: string) => {
    setOpenDept(name);
    setQuery(null);
    setOpen(true);
    setHi(popularList.length);
  }, [popularList.length]);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const last = Math.max(options.length - 1, 0);
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((i) => Math.min(i + 1, last)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setHi((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Home" && open) { e.preventDefault(); setHi(0); }
    else if (e.key === "End" && open) { e.preventDefault(); setHi(last); }
    else if (e.key === "Enter") { if (open && options[hi]) { e.preventDefault(); choose(options[hi], found.level); } }
    else if (e.key === "Escape") { setOpen(false); setQuery(null); }
  };

  /* ---- preview window for the current page ---- */
  const sec = secs[Math.min(secIdx, Math.max(0, secs.length - 1))];
  const y0 = page * FLOW - MARGIN; // template y at the top of the shown page
  const onPage = !!sec && pageOf(sec) === page;
  const roleTop = page * SHEET_STRIDE;
  const ring = sec && onPage && isRole
    ? {
        top: `${((sec[1] - roleTop) / SHEET_H) * 100}%`,
        height: `${(Math.min(sec[2], roleTop + SHEET_H - sec[1]) / SHEET_H) * 100}%`,
        left: `${(sec[3] / PAGE_W) * 100}%`,
        width: `${(sec[4] / PAGE_W) * 100}%`,
      }
    : sec && onPage
    ? {
        top: `${((sec[1] - y0) / PAGE_H) * 100}%`,
        height: `${(Math.min(sec[2], y0 + PAGE_H - MARGIN - sec[1]) / PAGE_H) * 100}%`,
        left: `${(sec[3] / PAGE_W) * 100}%`,
        width: `${(sec[4] / PAGE_W) * 100}%`,
      }
    : null;
  const imgScale = paperW ? paperW / PAGE_W : 0;
  const shift = imgScale ? `translateY(${-y0 * imgScale}px)` : undefined;
  const value = query ?? pos.title;
  const activeId = open && options[hi] ? `${uid}-opt-${hi}` : undefined;
  const effLevel: LibLevel = isRole ? want : (resolved?.level ?? "mid");
  const levelText = LIB_LEVEL_LABEL[effLevel];
  const scale = paperW ? paperW / PAGE_W : 0;

  /** Phase 1: Use template -> pending (24 h) -> sign up / log in -> new resume -> editor. */
  const openTemplate = async () => {
    if (!isRole || busyRef.current) return; // double-click guard
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    const level = want;
    const key = roleKey;
    savePendingRole({ key, role: pos.title, level });
    try { sessionStorage.removeItem(PENDING_TEMPLATE_KEY); } catch { /* ignore */ }
    if (!getToken()) {
      router.push(`/register?next=role&role=${encodeURIComponent(key)}`);
      return; // stays busy until the page changes
    }
    try {
      const resume = await createResumeFromRoleTemplate(key);
      clearPendingRole();
      router.push(`/user/editor/${resume.id}`);
    } catch (err) {
      clearPendingRole();
      const status = err && typeof err === "object" && "status" in err ? Number((err as { status: unknown }).status) : 0;
      setNotice(
        status === 402
          ? "Free plan limit reached: this template wasn't added. Upgrade to Pro, or delete a resume in your dashboard, then try again."
          : status === 401
          ? "Please log in again to use this template."
          : "We couldn't open this template right now. Please try again.",
      );
      busyRef.current = false;
      setBusy(false);
    }
  };

  const onLens = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    setLens({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };

  return (
    <section id="find-your-role" className={s.sec} aria-labelledby={`${uid}-h`}>
      <div className={s.wrap}>
        <div className={s.split}>
          <div className={s.left}>
            <p className={s.kicker}>Templates</p>
            <h2 id={`${uid}-h`} className={s.h}>
              Type your job. <span className={s.grad}>See</span> your resume.
            </h2>
            <p className={s.lead}>Pick a job, a department, or a level. The resume changes right away. Then open it and make it yours.</p>

            <div className={s.prompt}>
              <label className={s.im} htmlFor={`${uid}-in`}>I’m a</label>
              <div className={s.box} ref={boxRef}>
                <div className={`${s.line} ${open ? s.lineOn : ""}`}>
                  <input
                    id={`${uid}-in`}
                    className={s.input}
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={activeId}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Type a job or pick a department"
                    value={value}
                    onFocus={(e) => { setOpen(true); e.currentTarget.select(); }}
                    onChange={(e) => { setQuery(e.target.value); setOpen(true); setHi(0); }}
                    onKeyDown={onKey}
                  />
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.2" stroke="currentColor" strokeWidth="1.5" /><path d="M10.4 10.4L13.2 13.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                </div>
                {open && (
                  <div id={listId} role="listbox" aria-label={browsing ? "Jobs and departments" : "Matching jobs"} className={s.suggest} style={{ maxHeight: suggestH }}>
                    {browsing ? (
                      <>
                        <div className={s.browsePop} role="presentation">
                          <span className={s.gh}>Popular roles</span>
                          <div className={s.popRow}>
                            {popularList.map((p, i) => (
                              <div
                                key={posId(p) + "-pop"}
                                id={`${uid}-opt-${i}`}
                                role="option"
                                aria-selected={i === hi}
                                aria-label={`${p.title}, ${p.group}`}
                                className={`${s.mini} ${i === hi ? s.miniOn : ""}`}
                                onMouseEnter={() => setHi(i)}
                                onMouseDown={(e) => { e.preventDefault(); choose(p, undefined, POPULAR[i]?.lv ?? "mid"); }}
                              >
                                {POPULAR[i]?.label ?? p.title}
                              </div>
                            ))}
                          </div>
                        </div>
                        <p className={s.gh}>Browse by department</p>
                        {DEPT_GROUPS.map((g) => {
                          const expanded = openDept === g.name;
                          return (
                            <div key={g.name} className={s.dept} role="presentation">
                              <button
                                type="button"
                                className={`${s.deptBtn} ${expanded ? s.deptOn : ""}`}
                                aria-expanded={expanded}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setOpenDept(expanded ? null : g.name);
                                  if (!expanded) setHi(popularList.length);
                                }}
                              >
                                <span>{g.name}</span>
                                <small>{g.items.length}</small>
                              </button>
                              {expanded && (
                                <ul className={s.gl} role="presentation">
                                  {g.items.map((p, j) => {
                                    const i = popularList.length + j;
                                    return (
                                      <li
                                        key={posId(p)}
                                        id={`${uid}-opt-${i}`}
                                        role="option"
                                        aria-selected={i === hi}
                                        aria-label={`${p.title}, ${p.group}`}
                                        className={`${s.opt} ${i === hi ? s.optOn : ""}`}
                                        onMouseEnter={() => setHi(i)}
                                        onMouseDown={(e) => { e.preventDefault(); choose(p); }}
                                      >
                                        <span>{p.title}</span>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </>
                    ) : (
                      <>
                        {results.length === 0 && <div className={s.none} role="presentation">No job found. Try “engineer” or “manager”.</div>}
                        {groups.map((g) => (
                          <div key={g.name} role="presentation" className={s.grp}>
                            <span className={s.gh} aria-hidden="true">{g.name}</span>
                            <ul role="presentation" className={s.gl}>
                              {g.items.map(({ p, i }) => (
                                <li
                                  key={posId(p)}
                                  id={`${uid}-opt-${i}`}
                                  role="option"
                                  aria-selected={i === hi}
                                  aria-label={`${p.title}, ${p.group}`}
                                  className={`${s.opt} ${i === hi ? s.optOn : ""}`}
                                  onMouseEnter={() => setHi(i)}
                                  onMouseDown={(e) => { e.preventDefault(); choose(p, found.level); }}
                                >
                                  <span>{p.title}</span>
                                  {found.level && <small>{LVL_LABEL[found.level]}</small>}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className={s.popular}>
              <p className={s.plabel} id={`${uid}-pop`}>Popular jobs</p>
              <div className={s.pills} role="group" aria-labelledby={`${uid}-pop`}>
                {POPULAR.map((x) => {
                  const p = popularPos(x.title);
                  if (!p) return null;
                  const on = pos === p;
                  return (
                    <button key={x.title} type="button" className={`${s.pill} ${on ? s.pillOn : ""}`} aria-pressed={on} onClick={() => choose(p, undefined, x.lv ?? "mid")}>
                      {x.label}
                    </button>
                  );
                })}
              </div>
              <p className={s.plabel} id={`${uid}-depts`}>Departments</p>
              <div className={s.deptChips} role="group" aria-labelledby={`${uid}-depts`} data-role-dept>
                {DEPT_NAMES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`${s.dchip} ${pos.group === name ? s.dchipOn : ""}`}
                    aria-pressed={pos.group === name}
                    onMouseDown={(e) => { e.preventDefault(); openGroup(name); }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <aside ref={editorRef} className={`${s.editor} ${bannerCapped ? s.editorCapped : ""}`} aria-label={`Live preview of the ${pos.title} resume`}>
            <div className={s.top}>
              <div className={s.dots} aria-hidden="true"><i /><i /><i /></div>
              <div className={s.etitle} aria-live="polite"><em>{pos.title}</em> · {levelText}</div>
              {isRole ? (
                <button type="button" className={s.use} onClick={openTemplate} disabled={busy} aria-busy={busy}>
                  {busy ? "Opening…" : "Use template"}
                </button>
              ) : (
                tpl && <a className={s.use} href={tpl.href}>Use template</a>
              )}
            </div>

            <div className={s.levels}>
              <span id={`${uid}-lv`} className={s.lvLabel}>Level</span>
              {switchable ? (
                <div className={s.seg} role="group" aria-labelledby={`${uid}-lv`}>
                  {LEVELS.map((l) => {
                    const avail = have.includes(l as Lvl);
                    const on = effLevel === l;
                    return (
                      <button key={l} type="button" aria-pressed={on} disabled={!avail} className={`${s.segBtn} ${on ? s.segOn : ""}`} onClick={() => { setWant(l); setManual(false); }}>
                        {LVL_LABEL[l]}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className={s.fixed}>{levelText}</span>
              )}
              <div className={s.pager}>
                <button type="button" className={s.pg} aria-label="Previous page" disabled={page <= 0} onClick={() => { setPage((p) => Math.max(0, p - 1)); setManual(true); }}>‹</button>
                <span className={s.pcount} aria-live="polite">Page {page + 1} of {pages}</span>
                <button type="button" className={s.pg} aria-label="Next page" disabled={page >= pages - 1} onClick={() => { setPage((p) => Math.min(pages - 1, p + 1)); setManual(true); }}>›</button>
              </div>
            </div>

            <div className={s.body}>
              <nav className={s.rail} aria-label="Resume sections">
                <p>Sections</p>
                {secs.map((x, i) => (
                  <button key={x[0] + i} type="button" className={i === secIdx ? s.railOn : ""} aria-current={i === secIdx ? "true" : undefined} onClick={() => selectSec(i, true)}>
                    {x[0]}
                  </button>
                ))}
              </nav>
              <div className={s.canvas} data-preview-canvas>
                <div
                  ref={paperRef}
                  className={`${s.paper} ${lens ? s.paperZoom : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open the ${pos.title} ${levelText} resume at full size`}
                  onClick={() => { setLens(null); setFull(true); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFull(true); } }}
                  onPointerMove={onLens}
                  onPointerLeave={() => setLens(null)}
                >
                  <div
                    className={s.zoomLayer}
                    style={lens ? { transform: `scale(${isRole ? HOVER_ZOOM : 1.6})`, transformOrigin: `${lens.x}% ${lens.y}%` } : undefined}
                  >
                    {isRole ? (
                      <div
                        className={`${s.sheet} ${roleData ? s.imgOn : ""}`}
                        style={scale ? { transform: `scale(${scale}) translateY(${-roleTop}px)` } : undefined}
                        aria-hidden="true"
                      >
                        <RolePaper key={roleKey} roleKey={roleKey} onInfo={setRoleInfo} />
                      </div>
                    ) : (
                      tpl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={k}
                          className={`${s.img} ${loadedKey === k ? s.imgOn : ""}`}
                          style={{ transform: shift, height: totalH && paperW ? totalH * (paperW / PAGE_W) : undefined }}
                          src={`${PREVIEW_BASE}/${k}.webp`}
                          srcSet={`${PREVIEW_BASE}/${k}.webp 720w, ${PREVIEW_2X}/${k}.webp 1588w`}
                          sizes={paperW ? `${Math.round(paperW)}px` : "640px"}
                          alt={`${pos.title} resume, ${levelText} level, page ${page + 1} of ${pages}`}
                          width={1588}
                          height={Math.round(((totalH || 1500) * 1588) / PAGE_W)}
                          loading="lazy"
                          decoding="async"
                          onLoad={() => setLoadedKey(k)}
                        />
                      )
                    )}
                    {!isRole && <i className={`${s.mask} ${s.maskTop}`} aria-hidden="true" />}
                    {!isRole && <i className={`${s.mask} ${s.maskBot}`} aria-hidden="true" />}
                    {ring && !lens && <i className={s.ring} style={ring} aria-hidden="true"><b>{sec?.[0]}</b></i>}
                  </div>
                  <span className={s.zoomHint} aria-hidden="true">
                    <span className={s.hintMouse}>Hover to zoom · Click for full size</span>
                    <span className={s.hintTouch}>Tap to view full size and zoom</span>
                  </span>
                </div>
                {notice && <p className={s.notice} role="alert">{notice}</p>}
                {tpl && !pos.exact && <p className={s.note}>Closest template: {tpl.title}</p>}
              </div>
            </div>
          </aside>
          {full && createPortal(
            <FullView
              title={`${pos.title} · ${levelText}`}
              roleKey={isRole ? roleKey : ""}
              imgSrc={!isRole && tpl ? `${PREVIEW_BASE}/${k}.webp` : ""}
              onClose={() => setFull(false)}
              onUse={isRole ? openTemplate : undefined}
              useHref={!isRole && tpl ? tpl.href : undefined}
              busy={busy}
            />,
            document.body,
          )}
        </div>
      </div>
    </section>
  );
}

/** Full-size view: crisp render (role templates) or the large preview image, with zoom steps. */
function FullView({ title, roleKey, imgSrc, onClose, onUse, useHref, busy }: {
  title: string;
  roleKey: string;
  imgSrc: string;
  onClose: () => void;
  onUse?: () => void;
  useHref?: string;
  busy: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit to width
  const [sheets, setSheets] = useState(1);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && boxRef.current) {
        const f = [...boxRef.current.querySelectorAll<HTMLElement>("button, a[href]")].filter((x) => !x.hasAttribute("disabled"));
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, [onClose]);

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setFit(Math.min(1.25, Math.max(0.3, (el.clientWidth - 24) / PAGE_W)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const z = zoom ?? fit;
  const h = (sheets * SHEET_STRIDE - 36) * z;
  return (
    <div className={s.fullBack} onClick={onClose}>
      <div ref={boxRef} className={s.full} role="dialog" aria-modal="true" aria-label={`${title} resume, full size`} onClick={(e) => e.stopPropagation()}>
        <div className={s.fullTop}>
          <strong className={s.fullTitle}>{title}</strong>
          <div className={s.fullTools}>
            <div className={s.zoomBtns} role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.3, Math.round((z - 0.15) * 100) / 100))}>−</button>
              <button type="button" aria-pressed={zoom === null} onClick={() => setZoom(null)}>Fit</button>
              <button type="button" aria-pressed={zoom === 1} onClick={() => setZoom(1)}>100%</button>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom(Math.min(2.5, Math.round((z + 0.15) * 100) / 100))}>+</button>
            </div>
            {onUse ? (
              <button type="button" className={s.use} onClick={onUse} disabled={busy}>{busy ? "Opening…" : "Use template"}</button>
            ) : useHref ? (
              <a className={s.use} href={useHref}>Use template</a>
            ) : null}
            <button ref={closeRef} type="button" className={s.fullClose} aria-label="Close full size view" onClick={onClose}>×</button>
          </div>
        </div>
        <div ref={scrollRef} className={s.fullScroll}>
          {roleKey ? (
            <div className={s.fullSheetBox} style={{ width: PAGE_W * z, height: h }}>
              <div className={s.fullSheet} style={{ transform: `scale(${z})` }}>
                <RolePaper roleKey={roleKey} onInfo={(i) => setSheets(i.sheets)} />
              </div>
            </div>
          ) : imgSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={s.fullImg} src={imgSrc} srcSet={`${imgSrc} 720w, ${preview2x(imgSrc)} 1588w`} sizes={`${Math.round(PAGE_W * z)}px`} alt={`${title} resume`} style={{ width: PAGE_W * z, maxWidth: "none" }} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
