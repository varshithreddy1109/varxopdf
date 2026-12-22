import {
  ClipboardCheck,
  Crop,
  Edit3,
  EyeOff,
  FileCode2,
  FileDiff,
  FileImage,
  FileSpreadsheet,
  FileStack,
  FileText,
  FormInput,
  Hash,
  Highlighter,
  ImagePlus,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  PenTool,
  Replace,
  RotateCw,
  ScanText,
  Scissors,
  Shapes,
  SlidersHorizontal,
  Stamp,
  Unlock,
  Wrench,
  Files,
} from 'lucide-react';
import type { ToolIconName } from '@/types';

interface ToolIconProps {
  name: ToolIconName;
  className?: string;
}

const ICON_MAP: Record<ToolIconName, typeof FileText> = {
  merge: Files,
  split: Scissors,
  rotate: RotateCw,
  reorder: FileStack,
  'file-text': FileText,
  image: FileImage,
  table: FileSpreadsheet,
  presentation: SlidersHorizontal,
  edit: Edit3,
  hash: Hash,
  stamp: Stamp,
  highlighter: Highlighter,
  minimize: Minimize2,
  wrench: Wrench,
  layers: Layers,
  crop: Crop,
  lock: Lock,
  unlock: Unlock,
  'pen-tool': PenTool,
  'eye-off': EyeOff,
  'scan-text': ScanText,
  diff: FileDiff,
  'file-code': FileCode2,
  'clipboard-check': ClipboardCheck,
  'image-plus': ImagePlus,
  maximize: Maximize2,
  replace: Replace,
  shapes: Shapes,
  form: FormInput,
};

export function ToolIcon({ name, className = 'h-4 w-4' }: ToolIconProps) {
  const Icon = ICON_MAP[name] ?? FileText;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}
