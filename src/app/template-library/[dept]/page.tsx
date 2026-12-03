import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/site/SiteShell";
import { LibraryGallery } from "@/components/library/LibraryGallery";
import { LIB_DEPTS, libDept } from "@/lib/libDepts";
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
  return (
    <SiteShell>
      <section className={`${p.hero} ${p.heroSm}`} aria-labelledby="lib-title">
        <div className={p.wrap}>
          <span className={p.eyebrow}>✦ Templates</span>
          <h1 id="lib-title"><span className={p.grad}>{d.name}</span> resume templates</h1>
          <p className={p.lead}>{d.count} templates, written for each field and level. Click one to edit it and save a PDF.</p>
        </div>
      </section>
      <div className={p.wrap}><LibraryGallery initialDept={d.slug} /></div>
    </SiteShell>
  );
}
