"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LIB_DEPTS } from "@/lib/libDepts";
import { LIB_LEVEL_LABEL, LIB_TEMPLATES, libraryKey, type LibTemplate } from "@/lib/resumeLibrary";
import s from "./LibraryGallery.module.css";

const LEVELS: Array<["all" | LibTemplate["level"], string]> = [["all", "All levels"], ["junior", "Junior · 1 page"], ["mid", "Mid · 2-3 pages"], ["senior", "Senior · 2-3 pages"]];
const PAGE = 36;
const cx = (...n: Array<string | false>) => n.filter(Boolean).join(" ");

/** Department-filtered gallery of the static HTML resume templates. Cards open the editable template. */
export function LibraryGallery({ initialDept = "all" }: { initialDept?: string }) {
  const [level, setLevel] = useState<"all" | LibTemplate["level"]>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const dept = initialDept;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LIB_TEMPLATES.filter((t) =>
      (dept === "all" || t.dept === dept) &&
      (level === "all" || t.level === level) &&
      (!q || `${t.title} ${t.fieldName}`.toLowerCase().includes(q)));
  }, [dept, level, query]);

  return (
    <div className={s.root}>
      <nav className={s.chips} aria-label="Department">
        <Link href="/template-library" className={cx(s.chip, dept === "all" && s.on)} aria-current={dept === "all" ? "page" : undefined}>All <i>{LIB_TEMPLATES.length}</i></Link>
        {LIB_DEPTS.map((d) => (
          <Link key={d.slug} href={`/template-library/${d.slug}`} className={cx(s.chip, dept === d.slug && s.on)} aria-current={dept === d.slug ? "page" : undefined}>
            <span className={s.dot} data-c={d.accent} />{d.name} <i>{d.count}</i>
          </Link>
        ))}
      </nav>
      <div className={s.bar}>
        <div className={s.seg} role="group" aria-label="Level">
          {LEVELS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={level === id} className={cx(level === id && s.on)} onClick={() => { setLevel(id); setShown(PAGE); }}>{label}</button>
          ))}
        </div>
        <input className={s.search} type="search" placeholder="Search a role, e.g. Kubernetes, payroll" aria-label="Search templates" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} />
      </div>
      <p className={s.count} role="status">{list.length} template{list.length === 1 ? "" : "s"}</p>
      {list.length === 0 ? (
        <p className={s.empty}>No template matches. Try another level or search word.</p>
      ) : (
        <ul className={s.grid}>
          {list.slice(0, shown).map((t) => (
            <li key={t.href}>
              <div className={s.card}>
                {/* BUG-1928: the accessible name starts with the visible card text (WCAG 2.5.3 label in name). */}
                <a className={s.preview} href={t.href} aria-label={`${t.title}, ${t.fieldName} · ${LIB_LEVEL_LABEL[t.level]} · ${t.pages === 1 ? "1 page" : "2-3 pages"}. Preview resume template`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={t.thumb} alt={`${t.title} resume template preview: ${t.fieldName}, ${LIB_LEVEL_LABEL[t.level]} level`} width={340} height={481} loading="lazy" decoding="async" />
                  <span className={s.meta}>
                    <b>{t.title}</b>{" "}
                    <small>{t.fieldName} · {LIB_LEVEL_LABEL[t.level]} · {t.pages === 1 ? "1 page" : "2-3 pages"}</small>
                  </span>
                </a>
                <a className={s.use} href={`/use-template?t=${encodeURIComponent(libraryKey(t))}`} rel="nofollow" data-testid="lib-use">
                  Use this template →
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
      {shown < list.length && (
        <div className={s.more}><button type="button" onClick={() => setShown((n) => n + PAGE)}>Show more ({list.length - shown} left)</button></div>
      )}
    </div>
  );
}
