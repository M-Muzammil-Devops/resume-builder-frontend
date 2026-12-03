import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LIB_LEVEL_LABEL, libDept, type LibTemplate } from "@/lib/resumeLibrary";
import s from "./TemplateRow.module.css";

/** Compact, lazy-loaded row of resume template cards. Server-safe (no state, no inline styles). */
export function TemplateRow({ label, templates, moreHref = "/template-library", moreLabel = "Browse all templates" }: { label: string; templates: LibTemplate[]; moreHref?: string; moreLabel?: string }) {
  return (
    <div className={s.row} aria-label={label}>
      <div className={s.wrap}>
        <div className={s.head}>
          <span>{label}</span>
          <Link href={moreHref}>{moreLabel} <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
        <ul className={s.list}>
          {templates.map((t) => (
            <li key={t.href}>
              <a className={s.card} href={t.href} data-accent={libDept(t.dept)?.accent}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.thumb} alt="" width={340} height={481} loading="lazy" decoding="async" />
                <span className={s.meta}>
                  <b>{t.title}</b>
                  <small>{LIB_LEVEL_LABEL[t.level]} · {libDept(t.dept)?.name}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
