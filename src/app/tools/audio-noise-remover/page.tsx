import type { Metadata } from "next";
import { AudioToolPage } from "@/components/tools/audio/AudioToolPage";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbLd } from "@/lib/seo";
import { publicSiteUrl } from "@/lib/siteUrl";

export const metadata: Metadata = {
  title: "Remove Background Noise from Audio — Free AI Noise Remover | CVotter",
  description:
    "Remove background noise from any audio or video file: MP3, WAV, M4A, OGG, FLAC, MP4 and more. AI noise removal in seconds, files deleted after 1 hour.",
  alternates: { canonical: "/tools/audio-noise-remover" },
  openGraph: { title: "Remove Background Noise from Audio", description: "AI noise removal for any audio or video file.", type: "website", images: [{ url: "/tools/audio-boy.webp", alt: "Audio noise remover" }] },
};

export default async function AudioNoiseRemoverPage() {
  const site = await publicSiteUrl();
  return (
    <>
      {site && <JsonLd data={breadcrumbLd(site, [{ name: "Home", path: "/" }, { name: "Remove Background Noise", path: "/tools/audio-noise-remover" }])} />}
      <AudioToolPage />
    </>
  );
}
