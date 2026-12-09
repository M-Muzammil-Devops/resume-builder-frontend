import { publicSiteUrl } from "@/lib/siteUrl";
import { newestDate, pageEntries, templateEntries } from "@/lib/sitemapData";
import { sitemapIndex, xmlResponse } from "@/lib/sitemapXml";

/** Sitemap index: /sitemap-pages.xml (app pages) and /sitemap-templates.xml (the static template pages). */
/** Never prerendered: the origin comes from the environment or the request host at run time. */
export const dynamic = "force-dynamic";

export async function GET() {
  const base = await publicSiteUrl();
  if (!base) return new Response("Site URL is not configured", { status: 404 });
  return xmlResponse(
    sitemapIndex(base, [
      { path: "/sitemap-pages.xml", lastmod: newestDate(pageEntries().map((e) => e.lastmod)) },
      { path: "/sitemap-templates.xml", lastmod: newestDate(templateEntries().map((e) => e.lastmod)) },
    ]),
  );
}
