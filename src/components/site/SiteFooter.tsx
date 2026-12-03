import Link from "next/link";
import { SiteLogo } from "@/components/brand/SiteLogo";
import { CookieSettingsLink } from "@/components/consent/CookieSettingsLink";
import { PDF_TOOL_GROUPS, pdfToolPageHref } from "@/components/nav/tools";
import { LIB_DEPTS } from "@/lib/libDepts";
import s from "./SiteFooter.module.css";

const PRODUCT: Array<[string, string]> = [
  ["Resume builder", "/register"],
  ["Resume templates", "/template-library"],
  ["ATS score", "/#features"],
  ["AI improve", "/#features"],
  ["Cover letters", "/user/cover-letters"],
  ["Job search", "/user/jobs"],
  ["Job tracker", "/user/tracker"],
  ["Auto apply", "/user/auto-apply"],
];
const COMPANY: Array<[string, string]> = [
  ["How it works", "/#how"],
  ["Pricing", "/#pricing"],
  ["FAQ", "/#faq"],
  ["Create free account", "/register"],
  ["Log in", "/login"],
];

/** Shared site footer: every feature, template department and PDF tool, then the legal bar. Server component. */
export function SiteFooter() {
  return (
    <footer className={s.footer}>
      <div className={s.wrap}>
        <div className={s.grid}>
          <div className={s.about}>
            <Link href="/" className={s.brand} aria-label="CVotter home">
              <SiteLogo height={34} />
            </Link>
            <p>ATS-ready resumes, 260+ role templates and a free PDF toolkit in one place.</p>
          </div>

          <nav className={s.col} aria-label="Product">
            <h3>Product</h3>
            <ul>{PRODUCT.map(([t, h]) => <li key={t}><Link href={h}>{t}</Link></li>)}</ul>
            <h3 className={s.gap}>Company</h3>
            <ul>{COMPANY.map(([t, h]) => <li key={t}><Link href={h}>{t}</Link></li>)}</ul>
          </nav>

          <nav className={cx(s.col, s.wide)} aria-label="Resume templates by department">
            <h3>Resume templates</h3>
            <ul className={s.two}>
              {LIB_DEPTS.map((d) => <li key={d.slug}><Link href={`/template-library/${d.slug}`}>{d.name}</Link></li>)}
            </ul>
          </nav>

          <nav className={cx(s.col, s.wide)} aria-label="PDF tools">
            <h3>PDF tools</h3>
            <ul className={s.two}>
              {PDF_TOOL_GROUPS.flatMap((g) => g.tools).filter((t) => t.live).map((t) => (
                <li key={t.slug}><Link href={pdfToolPageHref(t.slug)}>{t.title}</Link></li>
              ))}
            </ul>
            <h3 className={s.gap}>Audio</h3>
            <ul><li><Link href="/tools/audio-noise-remover">Remove background noise</Link></li></ul>
          </nav>
        </div>

        <div className={s.bar}>
          <span className={s.copy}>© {new Date().getFullYear()} CVotter</span>
          <nav aria-label="Legal">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/contact">Contact</Link>
            <CookieSettingsLink />
          </nav>
        </div>
      </div>
    </footer>
  );
}

function cx(...n: string[]) { return n.join(" "); }
