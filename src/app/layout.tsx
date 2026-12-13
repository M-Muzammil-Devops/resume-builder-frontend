import { publicSiteUrl } from "@/lib/siteUrl";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import "./globals.css";
import "./theme.css";
import { ChunkReloadGuard } from "@/components/system/ChunkReloadGuard";
import { ThemeRestore } from "@/components/theme/ThemeRestore";
import { CookieConsent } from "@/components/consent/CookieConsent";
import { SiteBanner } from "@/components/system/SiteBanner";
import { JsonLd } from "@/components/seo/JsonLd";
import { organizationLd, websiteLd } from "@/lib/seo";

/** BUG-1507: metadataBase makes every relative canonical / OG URL absolute (same origin as the home page). */
export async function generateMetadata(): Promise<Metadata> {
  const site = await publicSiteUrl();
  return {
    ...(site ? { metadataBase: new URL(site) } : {}),
    title: "CVotter",
    description: "Build ATS-friendly resumes with live editing, templates, job tracking, and AI improvements (Pro).",
    manifest: "/site.webmanifest",
    // Bing Webmaster Tools site verification (public token, renders <meta name="msvalidate.01">).
    verification: { other: { "msvalidate.01": "65952ACB03E2E725B967A2D5631FF5CE" } },
    icons: {
      icon: [
        { url: "/favicon.ico" },
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: { url: "/apple-touch-icon.png", sizes: "180x180" },
    },
    openGraph: {
      images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "CVotter" }],
    },
    twitter: {
      card: "summary_large_image",
      images: ["/og-image.png"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

/** BUG-1320: UI + resume fonts via next/font (no legacy @font-face, no second download). */
const raleway = localFont({
  src: [
    { path: "../../public/fonts/Raleway-Regular.woff", weight: "400", style: "normal" },
    { path: "../../public/fonts/Raleway-Bold.woff", weight: "700", style: "normal" },
  ],
  variable: "--font-raleway",
  display: "swap",
  fallback: ["Segoe UI", "system-ui", "sans-serif"],
});
const montserrat = localFont({
  src: [
    { path: "../../public/fonts/Montserrat-Regular.woff", weight: "400", style: "normal" },
    { path: "../../public/fonts/Montserrat-Bold.woff", weight: "700", style: "normal" },
  ],
  variable: "--font-montserrat",
  display: "swap",
  preload: false,
  fallback: ["Segoe UI", "system-ui", "sans-serif"],
});

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Day/Night: a tiny external script (CSP nonce, no inline code) sets <html data-theme> before first paint.
  const nonce = (await headers()).get("x-nonce") || undefined;
  const site = await publicSiteUrl();
  return (
    <html lang="en" className={`${raleway.variable} ${montserrat.variable}`} suppressHydrationWarning>
      <head>
        {/* Must block first paint, or the page flashes the wrong theme. The file is ~400 bytes and cached. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" nonce={nonce} />
      </head>
      <body className="min-h-screen antialiased">
        {/* SEO: Organization + WebSite structured data on every page (data block, not executed). */}
        {site && <JsonLd data={[organizationLd(site), websiteLd(site)]} />}
        <ThemeRestore />
        <ChunkReloadGuard />
        <SiteBanner />
        {children}
        <CookieConsent />
      </body>
    </html>
  );
}
