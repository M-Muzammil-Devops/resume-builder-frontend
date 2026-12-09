import type { Metadata } from "next";
import { Suspense } from "react";
import { UseTemplate } from "@/components/library/UseTemplate";

/** "Use this template" hand-off from the template library (gallery cards and the static pages). Not a landing page. */
export const metadata: Metadata = {
  title: "Opening your template | CVotter",
  robots: { index: false, follow: false },
};

export default function UseTemplatePage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#0b1020]" />}>
      <UseTemplate />
    </Suspense>
  );
}
