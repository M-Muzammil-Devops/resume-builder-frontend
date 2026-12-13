import { OG_SIZE, ogCard } from "./og";

export const alt = "All PDF tools — CVotter";
export const size = OG_SIZE;
export const contentType = "image/png";
// BUG-1730: built once at build time (the 24 tool slugs), never rendered per request; other slugs are 404.
export const dynamic = "force-static";
export const revalidate = false;

export default function Image() {
  return ogCard("Every PDF tool in one place", "Merge, split, compress, convert, edit, sign and protect PDFs — free" + (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.NEXT_PUBLIC_PDF_GUEST_COPY ? ", no sign-up needed." : " with your CVotter account."));
}
