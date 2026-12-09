import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/site/SiteShell";
import { LibraryGallery } from "@/components/library/LibraryGallery";
import { LIB_DEPTS, libDept } from "@/lib/libDepts";
import { libByDept } from "@/lib/resumeLibrary";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbLd, collectionLd } from "@/lib/seo";
import { publicSiteUrl } from "@/lib/siteUrl";
import p from "@/components/site/pages.module.css";

export const dynamicParams = false;
export function generateStaticParams() {
  return LIB_DEPTS.map((d) => ({ dept: d.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ dept: string }> }): Promise<Metadata> {
  const d = libDept((await params).dept);
  if (!d) return {};
  return {
    title: `${d.name} resume templates | CVotter`,
    description: `${d.count} ATS-friendly ${d.name} resume templates for junior, mid and senior roles. Edit in your browser and save as PDF.`,
    alternates: { canonical: `/template-library/${d.slug}` },
  };
}

export default async function DeptPage({ params }: { params: Promise<{ dept: string }> }) {
  const d = libDept((await params).dept);
  if (!d) notFound();
  const site = await publicSiteUrl();
  const list = libByDept(d.slug);
  const others = LIB_DEPTS.filter((x) => x.slug !== d.slug);
  return (
    <SiteShell>
      {site && (
        <JsonLd
          data={[
            breadcrumbLd(site, [{ name: "Home", path: "/" }, { name: "Resume templates", path: "/template-library" }, { name: d.name, path: `/template-library/${d.slug}` }]),
            collectionLd(site, {
              name: `${d.name} resume templates`,
              description: `${d.count} ATS-friendly ${d.name} resume templates for junior, mid and senior roles.`,
              path: `/template-library/${d.slug}`,
              items: list.map((t) => ({ name: `${t.title} resume template`, path: t.href })),
            }),
          ]}
        />
      )}
      <section className={`${p.hero} ${p.heroSm}`} aria-labelledby="lib-title">
        <div className={p.wrap}>
          <span className={p.eyebrow}>✦ Templates</span>
          <h1 id="lib-title"><span className={p.grad}>{d.name}</span> resume templates</h1>
          <p className={p.lead}>{d.count} templates, written for each field and level. Click one to edit it and save a PDF.</p>
        </div>
      </section>
      <div className={p.wrap}>
        <h2 className={p.secTitle}>Choose a {d.name} resume template</h2>
        <LibraryGallery initialDept={d.slug} />
        <section className={p.secBlock} aria-labelledby="lib-levels">
          <h2 id="lib-levels">Pick the level that matches your experience</h2>
          <p>
            Every {d.name} template is a single-column, ATS-friendly layout with real text, in A4 and US Letter. Junior templates fit one page.
            Mid-level and senior templates run two to three pages, with sample wording written for each field. Click a template to edit it in your browser and save it as a PDF.
          </p>
        </section>
        <section className={p.secBlock} aria-labelledby="lib-more">
          <h2 id="lib-more">More resume template departments</h2>
          <ul className={p.secLinks}>
            {others.map((x) => (
              <li key={x.slug}><Link href={`/template-library/${x.slug}`}>{x.name}</Link></li>
            ))}
          </ul>
        </section>
      </div>
    </SiteShell>
  );
}
