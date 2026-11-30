import { PDF_TOOLS, findPdfTool } from "@/components/nav/tools";
import { OG_SIZE, ogCard } from "../../og";

export const alt = "ResumeBuilder PDF tool";
export const size = OG_SIZE;
export const contentType = "image/png";
// BUG-1730: built once at build time (the 24 tool slugs), never rendered per request; other slugs are 404.
export const dynamic = "force-static";
export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
  return PDF_TOOLS.map((x) => ({ slug: x.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const tool = findPdfTool((await params).slug);
  return ogCard(tool?.title ?? "PDF tools", tool ? (tool.live ? tool.blurb : `${tool.blurb} Coming soon.`) : "Free online PDF tools.");
}
