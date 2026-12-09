import { publicSiteUrl } from "@/lib/siteUrl";
import { templateEntries } from "@/lib/sitemapData";
import { urlset, xmlResponse } from "@/lib/sitemapXml";

/** Never prerendered: the origin comes from the environment or the request host at run time. */
export const dynamic = "force-dynamic";

export async function GET() {
  const base = await publicSiteUrl();
  if (!base) return new Response("Site URL is not configured", { status: 404 });
  return xmlResponse(urlset(base, templateEntries()));
}
