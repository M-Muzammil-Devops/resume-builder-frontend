import type { NextConfig } from "next";

/** The API is reached through src/app/rb-api/[...path]/route.ts (API_INTERNAL_URL). */

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // QA run3 (10b): host nginx compresses (brotli for browsers, gzip fallback). When Next gzipped first, nginx
  // passed the gzip body through untouched, so browsers never got brotli. Local `next start` is uncompressed.
  compress: false,
  // Docker image only (the Dockerfile sets NEXT_STANDALONE=1): self-contained server in .next/standalone.
  ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  allowedDevOrigins: ["*.trycloudflare.com"],
  experimental: {
    // File uploads (PDF tools, up to ~100 MB + multipart overhead) pass through the proxy layer.
    proxyClientMaxBodySize: "110mb",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // BUG-1404: two years. Add "; preload" only once the final domain is chosen (owner decision).
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // Content-Security-Policy is set per request with a nonce in src/proxy.ts (BUG-916).
        ],
      },
      // QA SHA gate: always the live build.
      { source: "/version.json", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // BUG-1730: OG images are built once per deploy; browsers / crawlers may keep them a day.
      { source: "/tools/opengraph-image", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/tools/pdf/:slug/opengraph-image", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
  /** The user area lives under /user. Old paths keep working (temporary redirects keep query strings). */
  async redirects() {
    return [
      // SEO: one canonical host. www.cvotter.com permanently (301) redirects to https://cvotter.com, path and query kept.
      // Host-matched, so localhost, tunnels and the apex are never affected. (nginx forwards the original Host header.)
      { source: "/:path*", has: [{ type: "host" as const, value: "www.cvotter.com" }], destination: "https://cvotter.com/:path*", statusCode: 301 },
      { source: "/user", destination: "/user/dashboard", permanent: false },
      { source: "/dashboard", destination: "/user/dashboard", permanent: false },
      { source: "/settings", destination: "/user/settings", permanent: false },
      { source: "/jobs/:path*", destination: "/user/jobs/:path*", permanent: false },
      { source: "/editor/local-demo", destination: "/user/dashboard", permanent: false },
      { source: "/editor/:id", destination: "/user/editor/:id", permanent: false },
      { source: "/cover-letters/:id", destination: "/user/cover-letters?id=:id", permanent: false },
      { source: "/user/cover-letters/:id", destination: "/user/cover-letters?id=:id", permanent: false },
      // BUG-1223: short and list paths people type or bookmark.
      { source: "/tracker", destination: "/user/tracker", permanent: false },
      // Tracker and Auto Apply moved out of /user/jobs/* into the User Dashboard shell.
      { source: "/user/jobs/tracker", destination: "/user/tracker", permanent: false },
      { source: "/user/jobs/auto-apply", destination: "/user/auto-apply", permanent: false },
      { source: "/auto-apply", destination: "/user/auto-apply", permanent: false },
      { source: "/cover-letters", destination: "/user/cover-letters", permanent: false },
      // Noise Remover (audio) was removed: indexed and bookmarked URLs get a permanent 301 instead of a 404.
      { source: "/user/noise-remover", destination: "/user/dashboard", statusCode: 301 },
      { source: "/user/noise-remover/:path*", destination: "/user/dashboard", statusCode: 301 },
      { source: "/tools/audio-noise-remover", destination: "/", statusCode: 301 },
      { source: "/tools/audio-noise-remover/:path*", destination: "/", statusCode: 301 },
      { source: "/tools/ai-voice-cleaner", destination: "/", statusCode: 301 },
      { source: "/tools/noise-remover", destination: "/", statusCode: 301 },
      { source: "/admin/audio", destination: "/admin", statusCode: 301 },
      // The browser-only "local editor" demo was removed.
      { source: "/user/editor/local-demo", destination: "/user/dashboard", permanent: false },
      // "Edit PDF" lives at /tools/pdf/pdf-editor (permanent: 308).
      { source: "/tools/pdf/edit", destination: "/tools/pdf/pdf-editor", permanent: true },
      { source: "/tools/pdf/edit-pdf", destination: "/tools/pdf/pdf-editor", permanent: true },
      // The public /tools hub was removed; send that path and dropped-tool slugs home.
      { source: "/tools", destination: "/", permanent: true },
      { source: "/tools/pdf/:slug(compress|ocr|powerpoint-to-pdf|html-to-pdf|pdf-to-pdfa|redact)", destination: "/", permanent: false },
      { source: "/user/pdf-tools/:slug(compress|ocr|powerpoint-to-pdf|html-to-pdf|pdf-to-pdfa|redact)", destination: "/user/pdf-tools", permanent: false },
      // BUG-1873: short paths people type. Pricing is a section of the homepage; there is no public PDF hub,
      // so /tools/pdf opens the all-tools grid (logged-out visitors sign in first, then land on it).
      { source: "/pricing", destination: "/#pricing", statusCode: 301 },
      { source: "/templates", destination: "/template-library", statusCode: 301 },
      { source: "/tools/pdf", destination: "/user/pdf-tools", statusCode: 301 },
      // People type /signup; the create-account page is /register.
      { source: "/signup", destination: "/register", permanent: true },
    ];
  },
};

export default nextConfig;
