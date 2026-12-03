import type { ReactNode } from "react";

/** Template rows rendered by the server page under each landing section. */
export type LandingRows = Partial<Record<"hero" | "how" | "templates" | "features" | "pricing" | "faq" | "final", ReactNode>>;
