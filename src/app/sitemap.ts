import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/lib/siteUrl";
import { LIB_DEPTS } from "@/lib/libDepts";
import { PDF_TOOLS } from "@/components/nav/tools";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await publicSiteUrl();
  const now = new Date();
  // BUG-1634: every live PDF tool page is listed too
  const tools = PDF_TOOLS.filter((x) => x.live).map((x) => `/tools/pdf/${x.slug}`);
  return ["", "/template-library", ...LIB_DEPTS.map((d) => `/template-library/${d.slug}`), "/tools/audio-noise-remover", ...tools, "/login", "/register", "/forgot-password", "/privacy", "/terms", "/contact"].map((path) => ({
    url: base ? `${base}${path || "/"}` : path || "/",
    lastModified: now,
    changeFrequency: path === "" ? "weekly" : "monthly",
    priority: path === "" ? 1 : 0.4,
  }));
}
