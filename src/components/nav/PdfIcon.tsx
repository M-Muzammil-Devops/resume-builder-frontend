import {
  Crop,
  FileMinus2,
  FileOutput,
  FileText,
  FormInput,
  GitCompare,
  Image as ImageIcon,
  ListOrdered,
  Lock,
  LockOpen,
  LayoutGrid,
  Merge,
  PencilLine,
  Presentation,
  RotateCw,
  ScanLine,
  Sheet,
  Signature,
  Split,
  Stamp,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { PdfToolIcon } from "./tools";

const ICONS: Record<PdfToolIcon, LucideIcon> = {
  merge: Merge,
  split: Split,
  remove: FileMinus2,
  extract: FileOutput,
  organize: LayoutGrid,
  scan: ScanLine,
  repair: Wrench,
  image: ImageIcon,
  word: FileText,
  slides: Presentation,
  sheet: Sheet,
  rotate: RotateCw,
  numbers: ListOrdered,
  watermark: Stamp,
  crop: Crop,
  edit: PencilLine,
  form: FormInput,
  unlock: LockOpen,
  lock: Lock,
  sign: Signature,
  compare: GitCompare,
};

/** Icon for a PDF tool (decorative). */
export function PdfIcon({ name, size = 18, className }: { name: PdfToolIcon; size?: number; className?: string }) {
  const Icon = ICONS[name];
  return <Icon size={size} aria-hidden="true" className={className} />;
}
