import type * as Ops from "./ops";

/** Messages between client.ts and pdf.worker.ts. Every op name maps to a function in ops.ts. */
export type OpName = "merge" | "split" | "extract" | "removePages" | "organize" | "rotate" | "pageNumbers" | "watermark" | "crop" | "imagesToPdf" | "pageCount";
export type OpArgs<K extends OpName> = Parameters<(typeof Ops)[K]>;
export type OpReturn<K extends OpName> = Awaited<ReturnType<(typeof Ops)[K]>>;

export type WorkerRequest = { id: number; op: OpName; args: unknown[] };
export type WorkerResponse = { id: number; ok: true; result: unknown } | { id: number; ok: false; code: string; message: string };
