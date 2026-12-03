import type { Metadata } from "next";
import { SiteShell } from "@/components/site/SiteShell";
import { LibraryGallery } from "@/components/library/LibraryGallery";
import { LIB_TEMPLATES } from "@/lib/resumeLibrary";
import p from "@/components/site/pages.module.css";

export const metadata: Metadata = {
  title: "Resume templates by role | CVotter",
  description: "263 ATS-friendly resume templates for 15 departments and 3 levels. Single column, real text, A4 and US Letter. Edit in your browser and save as PDF.",
  alternates: { canonical: "/template-library" },
};

export default function TemplateLibraryPage() {
  return (
    <SiteShell>
      <section className={`${p.hero} ${p.heroSm}`} aria-labelledby="lib-title">
        <div className={p.wrap}>
          <span className={p.eyebrow}>✦ Templates</span>
          <h1 id="lib-title">{LIB_TEMPLATES.length} resume templates for <span className={p.grad}>every role</span></h1>
          <p className={p.lead}>Pick your field and level. Junior fits 1 page; Mid and Senior run 2 to 3. Single column, real text, A4 and US Letter.</p>
        </div>
      </section>
      <div className={p.wrap}><LibraryGallery initialDept="all" /></div>
    </SiteShell>
  );
}
