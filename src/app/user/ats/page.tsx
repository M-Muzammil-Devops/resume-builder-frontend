import type { Metadata } from "next";
import { AtsCheckerWorkspace } from "@/components/ats/AtsCheckerWorkspace";

export const metadata: Metadata = {
  title: "ATS Checker | CVotter",
  robots: { index: false, follow: false },
};

export default function UserAtsPage() {
  return <AtsCheckerWorkspace />;
}
