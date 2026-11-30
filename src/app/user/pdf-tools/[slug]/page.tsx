import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PDF_TOOLS, findPdfTool } from "@/components/nav/tools";
import { PdfToolWorkspace } from "./PdfToolWorkspace";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return PDF_TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = findPdfTool((await params).slug);
  return { title: `${tool?.title ?? "PDF Tools"} | ResumeBuilder`, robots: { index: false, follow: false } };
}

export default async function UserPdfToolPage({ params }: Props) {
  const { slug } = await params;
  if (!findPdfTool(slug)) notFound();
  return <PdfToolWorkspace slug={slug} />;
}
