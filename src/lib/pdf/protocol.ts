import type * as Ops from "./ops";
import type * as EditOps from "./edit/ops";

/** Messages between client.ts and pdf.worker.ts. Every op name maps to a function in ops.ts. */
export type OpName = "merge" | "split" | "splitBySize" | "extract" | "removePages" | "organize" | "rotate" | "pageNumbers" | "watermark" | "crop" | "imagesToPdf" | "pageCount";
export type OpArgs<K extends OpName> = Parameters<(typeof Ops)[K]>;
export type OpReturn<K extends OpName> = Awaited<ReturnType<(typeof Ops)[K]>>;

export type WorkerRequest = { id: number; op: OpName; args: unknown[] };
export type WorkerResponse = { id: number; ok: true; result: unknown } | { id: number; ok: false; code: string; message: string };

export type EditOpName = "applyEdits" | "flattenPages" | "formInfo" | "fillForm" | "compareReport" | "shaperReady";
export type EditOpArgs<K extends EditOpName> = Parameters<(typeof EditOps)[K]>;
export type EditOpReturn<K extends EditOpName> = Awaited<ReturnType<(typeof EditOps)[K]>>;
