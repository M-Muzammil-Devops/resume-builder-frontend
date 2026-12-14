import type { LandingTemplate } from "@/lib/landingTemplates";

/** Shared copy for the Aurora landing (same wording as the previous landing). */
export type Card = LandingTemplate & { source: "static" | "admin"; category: string };
export type Billing = "monthly" | "yearly";
export type PhotoFilter = "all" | "photo" | "none";
export type ColumnFilter = "all" | "single" | "double";

export const PHOTO_OPTIONS: Array<[PhotoFilter, string]> = [["all", "All"], ["photo", "With Photo"], ["none", "No Photo"]];
export const COLUMN_OPTIONS: Array<[ColumnFilter, string]> = [["all", "All"], ["single", "Single"], ["double", "Double"]];

export const FAQS = [
  ["Is the free account enough to download a resume?", "Yes. You can make a resume, edit it, and download up to 5 resume PDFs a month for free. Cover letters are not counted."],
  ["Will the preview match the PDF?", "Yes. The PDF is made from the same page you edit, in A4 or US Letter."],
  ["Does the AI rewrite my text by itself?", "No. AI only gives ideas. You choose Accept, Reject, or Retry."],
  ["Can I use it on a phone?", "Yes. The editor works on a small screen."],
] as const;

export const STEPS = [
  { title: "Choose a template", body: "Look at the designs and pick the one that fits your job." },
  { title: "Edit live", body: "Type right on the page. It saves as you write. The layout does not move." },
  { title: "AI polish (Pro)", body: "Ask for shorter, longer, or clearer words, or fix grammar. Nothing changes until you say yes." },
  { title: "Download PDF", body: "Download a free PDF in A4 or US Letter. Links in the PDF still work." },
] as const;

export const AI_BEFORE = "Helped the team with deployments and stuff.";
export const AI_AFTER = "Cut release time by 30% by automating the deployment pipeline.";
export const ATS_SAMPLE = 92;
export const ATS_KEYWORDS = ["CI/CD", "Node.js", "Docker", "Kubernetes", "Terraform"];

export function categoryOf(layoutKey: string, department?: string) {
  if (department && department !== "Custom") return department;
  if (layoutKey === "classic" || layoutKey === "elegant" || layoutKey === "timeline") return "Traditional";
  if (layoutKey === "stylish" || layoutKey === "polished" || layoutKey === "ivy-league" || layoutKey === "single-column" || layoutKey === "crest") return "Leadership";
  return "Modern";
}

/** BUG-1300: cards use small WebP thumbnails; the preview modal keeps the full-size PNG. */
export function previewSrc(image: string) {
  return /^\/templates\/[\w-]+\.webp$/.test(image) ? image.replace(/\.webp$/, ".png") : image;
}

/**
 * BUG-1319: carousel cards show ~200–330 CSS px, so they use 280w / 560w resized copies
 * (public/templates/thumbs/<id>-{280,560}.webp, made by `npm run templates:thumbs`) instead of the
 * 1191px original. The PREVIEW modal keeps the full-size image (previewSrc). Other images pass through.
 */
export const CARD_SIZES = "(max-width: 767px) 200px, 300px";

export function cardImage(image: string): { src: string; srcSet?: string; sizes?: string } {
  const m = /^\/templates\/([\w-]+)\.webp$/.exec(image);
  if (!m) return { src: image };
  const base = `/templates/thumbs/${m[1]}`;
  return { src: `${base}-560.webp`, srcSet: `${base}-280.webp 280w, ${base}-560.webp 560w`, sizes: CARD_SIZES };
}
