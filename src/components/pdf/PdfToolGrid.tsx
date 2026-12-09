"use client";

import Link from "next/link";
import { PDF_TOOL_GROUPS } from "@/components/nav/tools";
import { ToolIcon } from "./ToolIcon";
import { toolLink, useSignedIn } from "./links";
import { useToolStatus } from "./toolStatus";
import s from "./PdfToolGrid.module.css";

const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");

/**
 * "All PDF tools" grid: 6 grouped columns, a small coloured icon + name per tool (iLovePDF mega-menu look).
 * Public /tools: live tools go to the dashboard (login first when logged out). Dashboard: `inApp`.
 */
export function PdfToolGrid({ inApp = false, headingLevel = 2 }: { inApp?: boolean; headingLevel?: 2 | 3 }) {
  const signedIn = useSignedIn();
  const status = useToolStatus();
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={cx(s.grid, inApp && s.inApp)}>
      {PDF_TOOL_GROUPS.map((g) => (
        <section key={g.id} id={inApp ? undefined : g.id} className={s.group} aria-labelledby={`pdf-g-${g.id}`}>
          <H id={`pdf-g-${g.id}`} className={s.head}>{g.title}</H>
          <ul role="list" className={s.list}>
            {/* BUG-1517: tools the admin switched off are not listed */}
            {g.tools.filter((t) => !status.isOff(t.slug)).map((t) => (
              <li key={t.slug}>
                <Link href={toolLink(t.slug, t.live, signedIn, inApp, status.guestOn)} className={s.item} title={t.blurb} data-tool={t.slug}>
                  <ToolIcon tool={t} size={32} />
                  <span className={s.text}>
                    <b>{t.title}</b>
                    <small>{t.blurb}</small>
                  </span>
                  {!t.live && <em className={s.soon}>Soon</em>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
