import type { PdfTool, ToolCategoryId } from '@/types';
import { CATEGORY_MAP } from '@/data/categories';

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
      .every((token) => searchable.includes(token));
  });
}
