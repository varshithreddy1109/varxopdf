import type { ToolCategory } from '@/types';

export const TOOL_CATEGORIES: ToolCategory[] = [
  {
    id: 'organize',
    name: 'Organize',
    shortName: 'Organize',
    description: 'Combine, split, rotate, and rearrange PDF pages directly in your browser.',
    icon: 'layers',
    anchor: 'category-organize',
  },
  {
    id: 'convert',
    name: 'Convert',
    shortName: 'Convert',
    description: 'Transform PDF documents to and from common office and image formats locally.',
    icon: 'file-text',
    anchor: 'category-convert',
  },
  {
    id: 'edit',
    name: 'Edit',
    shortName: 'Edit',
    description: 'Annotate, number, watermark, and update page content without desktop software.',
    icon: 'edit',
    anchor: 'category-edit',
  },
  {
    id: 'optimize',
    name: 'Optimize',
    shortName: 'Optimize',
    description: 'Shrink file sizes, crop margins, flatten layers, and repair damaged structures.',
    icon: 'minimize',
    anchor: 'category-optimize',
  },
  {
    id: 'security',
    name: 'Security',
    shortName: 'Security',
    description: 'Encrypt, unlock, sign, and redact sensitive content without leaving your device.',
    icon: 'lock',
    anchor: 'category-security',
  },
  {
    id: 'advanced',
    name: 'Advanced',
    shortName: 'Advanced',
    description: 'Run OCR text extraction, compare revisions, inspect metadata, and check structure.',
    icon: 'scan-text',
    anchor: 'category-advanced',
  },
];

export const CATEGORY_MAP = Object.fromEntries(
  TOOL_CATEGORIES.map((category) => [category.id, category]),
) as Record<ToolCategory['id'], ToolCategory>;
