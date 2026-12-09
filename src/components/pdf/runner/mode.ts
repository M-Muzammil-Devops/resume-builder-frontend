"use client";

import { createContext, useContext } from "react";

/** "guest" = the tool runs on the public /tools/pdf/<slug> page for a signed-out visitor; "app" = inside the dashboard. */
export const RunnerModeContext = createContext<"app" | "guest">("app");
export const useRunnerMode = () => useContext(RunnerModeContext);
