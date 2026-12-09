import type { Metadata } from "next";
import { SiteShell } from "@/components/site/SiteShell";
import { LibraryGallery } from "@/components/library/LibraryGallery";
import { LIB_TEMPLATES } from "@/lib/resumeLibrary";
import { LIB_DEPTS } from "@/lib/libDepts";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbLd, collectionLd } from "@/lib/seo";
import { publicSiteUrl } from "@/lib/siteUrl";
import p from "@/components/site/pages.module.css";

export const metadata: Metadata = {
  title: "Resume templates by role | CVotter",
  // Counts come from the library data, so the copy cannot drift from the page.
  description: `${LIB_TEMPLATES.length} ATS-friendly resume templates for ${LIB_DEPTS.length} departments and 3 levels. Single column, real text, A4 and US Letter. Edit in your browser and save as PDF.`,
  alternates: { canonical: "/template-library" },
};

export default async function TemplateLibraryPage() {
  const site = await publicSiteUrl();
  return (
    <SiteShell>
      {site && (
        <JsonLd
          data={[
            breadcrumbLd(site, [{ name: "Home", path: "/" }, { name: "Resume templates", path: "/template-library" }]),
            collectionLd(site, {
              name: "Resume templates by role",
              description: `${LIB_TEMPLATES.length} ATS-friendly resume templates for ${LIB_DEPTS.length} departments.`,
              path: "/template-library",
              items: LIB_DEPTS.map((d) => ({ name: `${d.name} resume templates`, path: `/template-library/${d.slug}` })),
            }),
          ]}
        />
      )}
      <section className={`${p.hero} ${p.heroSm}`} aria-labelledby="lib-title">
        <div className={p.wrap}>
          <span className={p.eyebrow}>✦ Templates</span>
          <h1 id="lib-title">{LIB_TEMPLATES.length} resume templates for <span className={p.grad}>every role</span></h1>
          <p className={p.lead}>Pick your field and level. Junior fits 1 page; Mid and Senior run 2 to 3. Single column, real text, A4 and US Letter.</p>
        </div>
      </section>
      <div className={p.wrap}>
        <h2 className={p.secTitle}>Browse resume templates by department</h2>
        <LibraryGallery initialDept="all" />
      </div>
    </SiteShell>
  );
}
