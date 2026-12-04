"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { LIB_DEPTS } from "@/lib/libDepts";
import { LIB_LEVEL_LABEL, LIB_TEMPLATES, type LibTemplate } from "@/lib/resumeLibrary";
import s from "./TemplateShowcase.module.css";

/** Short labels for the department tabs and card captions. */
const SHORT: Record<string, string> = {
  "software-engineering": "Software",
  "devops-cloud-infrastructure": "DevOps",
  cybersecurity: "Cyber",
  "data-ai": "Data & AI",
  "qa-testing": "QA",
  "it-support-business-systems": "IT Support",
  "product-design": "Product",
  "project-business-analysis": "Analysis",
  "sales-business-development": "Sales",
  marketing: "Marketing",
  "customer-success-support": "Support",
  "human-resources": "HR",
  "finance-accounting": "Finance",
  "legal-compliance": "Legal",
  "operations-supply-chain-admin": "Operations",
  "management-executive": "Management",
};
const short = (slug: string) => SHORT[slug] ?? slug;
const VISIBLE_ROWS = 6;
const FAV_KEY = "cv-fav-templates";
const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");

const BY_DEPT = new Map<string, LibTemplate[]>();
for (const t of LIB_TEMPLATES) BY_DEPT.set(t.dept, [...(BY_DEPT.get(t.dept) ?? []), t]);

/** Four cards spread across the department (different fields and levels). */
function rowPick(items: LibTemplate[]): LibTemplate[] {
  const n = items.length;
  if (n <= 4) return items;
  return [0, 1, 2, 3].map((i) => items[Math.round((i * (n - 1)) / 3)]);
}

const pagesLabel = (t: LibTemplate) => (t.pages <= 1 ? "1 page" : "2-3 pages");
const largeThumb = (t: LibTemplate) => t.thumb.replace("/thumbs/", "/thumbs-lg/");

function useFavorites() {
  const [favs, setFavs] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(FAV_KEY) || "[]");
      if (Array.isArray(raw)) setFavs(raw.filter((x): x is string => typeof x === "string"));
    } catch { /* ignore */ }
  }, []);
  const toggle = useCallback((href: string) => {
    setFavs((cur) => {
      const next = cur.includes(href) ? cur.filter((x) => x !== href) : [...cur, href];
      try { window.localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  return { favs, toggle };
}

function Card({ t, fav, onFav, onActivate, className }: { t: LibTemplate; fav: boolean; onFav: (href: string) => void; onActivate?: () => void; className?: string }) {
  const meta = `${short(t.dept)} / ${LIB_LEVEL_LABEL[t.level]} · ${pagesLabel(t)}`;
  return (
    <article className={cx(s.card, className)} onMouseEnter={onActivate} onFocus={onActivate}>
      <button type="button" className={cx(s.heart, fav && s.heartOn)} aria-pressed={fav} aria-label={`Save ${t.title}`} onClick={() => onFav(t.href)}>
        <Heart size={16} aria-hidden="true" fill={fav ? "currentColor" : "none"} />
      </button>
      <a className={s.cardLink} href={t.href} aria-label={`${t.title}, ${meta}. Open template`}>
        <span className={s.stage}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={t.thumb} alt="" width={340} height={481} loading="lazy" decoding="async" draggable={false} />
        </span>
        <span className={s.meta}>
          <b className={s.name}>{t.title}</b>
          <span className={s.var}>{meta}</span>
          <span className={s.plus} aria-hidden="true">+</span>
        </span>
      </a>
    </article>
  );
}

/** Light "lookbook" of the 263 library templates: hero + vertical rail, then one row per department. */
export function TemplateShowcase() {
  const [dept, setDept] = useState(LIB_DEPTS[1]?.slug ?? LIB_DEPTS[0].slug);
  const [active, setActive] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const { favs, toggle } = useFavorites();

  const rail = useMemo(() => BY_DEPT.get(dept) ?? [], [dept]);
  const look = rail[Math.min(active, rail.length - 1)];
  const models = [3, 2, 1, 0].map((offset) => rail[(active + offset) % rail.length]); // back to front

  function pickDept(slug: string) {
    setDept(slug);
    setActive(0);
    const el = railRef.current;
    if (el) { el.scrollTop = 0; el.scrollLeft = 0; }
  }

  const extra = LIB_DEPTS.length - VISIBLE_ROWS;

  return (
    <section className={s.backdrop} id="role-templates" aria-labelledby="role-templates-title">
      <div className={s.page}>
        <div className={s.tabs} role="tablist" aria-label="Department">
          {LIB_DEPTS.map((d) => (
            <button key={d.slug} type="button" role="tab" id={`rt-tab-${d.slug}`} aria-selected={dept === d.slug} aria-controls="rt-stage" className={cx(s.tab, dept === d.slug && s.tabOn)} onClick={() => pickDept(d.slug)}>
              {short(d.slug)}
            </button>
          ))}
        </div>

        <div className={s.split} id="rt-stage" role="tabpanel" aria-labelledby={`rt-tab-${dept}`}>
          <div className={s.hero}>
            <h2 id="role-templates-title" className={s.h1}>Built for the interview.</h2>
            <p className={s.sub}>Ready-made resumes for your field. Change the words, keep the design. Walk in prepared.</p>
            <div className={s.models} key={`${dept}-${active}`} aria-hidden="true">
              {models.map((t, i) => (
                <a key={`${t.href}-${i}`} href={t.href} tabIndex={-1} className={cx(s.m, s[`m${i + 1}` as "m1"])}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={largeThumb(t)} alt="" width={640} height={905} loading={i === 3 ? "eager" : "lazy"} decoding="async" draggable={false} />
                </a>
              ))}
            </div>
            {look && (
              <div className={s.look}>
                <span className={s.lookK}>Look<i>|</i>{active + 1}</span>
                <span className={s.lookS}>{LIB_LEVEL_LABEL[look.level]} {short(look.dept)}</span>
              </div>
            )}
          </div>

          <aside className={s.rail} aria-label={`${short(dept)} templates`}>
            <div className={s.railHead}>
              <h3>Featured</h3>
              <Link href={`/template-library/${dept}`}>See all</Link>
            </div>
            <div className={s.railList} ref={railRef} tabIndex={-1}>
              {rail.map((t, i) => (
                <Card key={t.href} t={t} fav={favs.includes(t.href)} onFav={toggle} onActivate={() => setActive(i)} className={i === active ? s.cardActive : undefined} />
              ))}
            </div>
          </aside>
        </div>

        <div className={s.rows}>
          {LIB_DEPTS.map((d, idx) => {
            const items = rowPick(BY_DEPT.get(d.slug) ?? []);
            const hide = idx >= VISIBLE_ROWS && !showAll;
            return (
              <section key={d.slug} className={s.dept} hidden={hide} aria-labelledby={`rt-row-${d.slug}`}>
                <header className={s.deptHead}>
                  <h3 id={`rt-row-${d.slug}`}>{d.name}</h3>
                  <Link href={`/template-library/${d.slug}`} aria-label={`See all ${d.name} templates`}>See all</Link>
                </header>
                <div className={s.row}>
                  {items.map((t) => <Card key={t.href} t={t} fav={favs.includes(t.href)} onFav={toggle} />)}
                </div>
              </section>
            );
          })}
        </div>

        {!showAll && extra > 0 && (
          <div className={s.moreWrap}>
            <button type="button" className={s.more} onClick={() => setShowAll(true)} aria-expanded={false}>Show more departments ({extra})</button>
          </div>
        )}
      </div>
    </section>
  );
}
