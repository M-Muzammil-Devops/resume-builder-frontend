import type { Metadata } from "next";
import { LandingAurora } from "@/components/landing/aurora/LandingAurora";
import { publicSiteUrl } from "@/lib/siteUrl";
import { SiteFooter } from "@/components/site/SiteFooter";
import { TemplateRow } from "@/components/library/TemplateRow";
import { libPick } from "@/lib/resumeLibrary";

export async function generateMetadata(): Promise<Metadata> {
  const site = await publicSiteUrl();
  return {
    metadataBase: site ? new URL(site) : undefined,
    alternates: site ? { canonical: site } : undefined,
    title: "CVotter — ATS-ready resumes in minutes",
    description:
      "Pick a template, edit live, polish with AI, check the ATS score, and download a PDF that matches the page.",
    keywords: ["resume builder", "ATS resume", "CV template", "AI resume"],
    openGraph: {
      title: "CVotter — ATS-ready resumes in minutes",
      description: "Templates, live editing, AI polish, and a PDF that matches the editor.",
      type: "website",
      url: site || "/",
      images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "CVotter" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "CVotter — ATS-ready resumes in minutes",
      description: "Templates, live editing, AI polish, and a PDF that matches the editor.",
      images: ["/og-image.png"],
    },
  };
}

const schema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "CVotter",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  description: "Build an ATS-ready resume, edit it live, and download a matching PDF.",
};

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <LandingAurora
        footer={<SiteFooter />}
        rows={{
          hero: <TemplateRow label="Popular role templates" templates={libPick(["software-engineering", "marketing", "sales-business-development", "finance-accounting", "human-resources", "data-ai"], 6, "mid")} />,
          how: <TemplateRow label="Start junior, 1 page" templates={libPick(["software-engineering", "qa-testing", "product-design", "customer-success-support", "it-support-business-systems", "operations-supply-chain-admin"], 6, "junior")} />,
          templates: <TemplateRow label="Management and executive" templates={libPick(["management-executive"], 6, "senior")} moreHref="/template-library/management-executive" moreLabel="All management templates" />,
          features: <TemplateRow label="Built for ATS keywords" templates={libPick(["devops-cloud-infrastructure", "cybersecurity", "data-ai", "software-engineering", "qa-testing", "it-support-business-systems"], 6, "senior", 1)} moreHref="/template-library/software-engineering" moreLabel="Tech templates" />,
          pricing: <TemplateRow label="Free to start, any career" templates={libPick(["finance-accounting", "legal-compliance", "marketing", "sales-business-development", "human-resources", "project-business-analysis"], 6, "senior")} />,
          faq: <TemplateRow label="A4 and US Letter, 2 to 3 pages" templates={libPick(["product-design", "operations-supply-chain-admin", "customer-success-support", "cybersecurity", "data-ai", "marketing"], 6, "mid", 2)} />,
          final: <TemplateRow label="Pick yours and start" templates={libPick(["management-executive", "software-engineering", "finance-accounting"], 6, "senior", 2)} />,
        }}
      />
    </>
  );
}
