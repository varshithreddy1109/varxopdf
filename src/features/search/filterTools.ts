import type { PdfTool, ToolCategoryId } from '@/types';
import { CATEGORY_MAP } from '@/data/categories';

const SEARCH_SYNONYMS: Record<string, string[]> = {
  combine: ['merge'],
  join: ['merge'],
  append: ['merge'],
  concatenate: ['merge'],
  shrink: ['compress'],
  smaller: ['compress'],
  reduce: ['compress'],
  optimize: ['compress'],
  separate: ['split'],
  divide: ['split'],
  cut: ['split'],
  extract: ['split'],
  rearrange: ['rearrange', 'reorder', 'organize'],
  reorder: ['rearrange', 'organize'],
  turn: ['rotate'],
  flip: ['rotate'],
  orientation: ['rotate'],
  erase: ['delete', 'remove', 'redact'],
  censor: ['redact'],
  blackout: ['redact'],
  password: ['protect', 'unlock', 'encrypt'],
  lock: ['protect', 'flatten'],
  unlock: ['decrypt'],
  docx: ['word'],
  xlsx: ['excel', 'spreadsheet'],
  pptx: ['powerpoint', 'slides'],
};

export function filterTools(
  tools: PdfTool[],
  query: string,
  category: ToolCategoryId | 'all',
): PdfTool[] {
  const normalizedQuery = query.trim().toLowerCase();

  return tools.filter((tool) => {
    if (category !== 'all' && tool.category !== category) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const categoryName = CATEGORY_MAP[tool.category]?.name.toLowerCase() ?? '';
    const searchable = [
      tool.name,
      tool.shortDescription,
      tool.description,
      categoryName,
      tool.inputFormat,
      tool.outputFormat,
      ...tool.keywords,
    ]
      .join(' ')
      .toLowerCase();

    return normalizedQuery
      .split(/\s+/)
      .every((token) => {
        if (searchable.includes(token)) return true;
        const alts = SEARCH_SYNONYMS[token];
        return alts ? alts.some((alt) => searchable.includes(alt)) : false;
      });
  });
}
