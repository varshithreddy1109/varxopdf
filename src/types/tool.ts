export type ToolCategoryId =
  | 'organize'
  | 'convert'
  | 'edit'
  | 'optimize'
  | 'security'
  | 'advanced';

export type ToolStatus = 'available' | 'in-development' | 'planned';

export type ToolIconName =
  | 'merge'
  | 'split'
  | 'rotate'
  | 'reorder'
  | 'file-text'
  | 'image'
  | 'table'
  | 'presentation'
  | 'edit'
  | 'hash'
  | 'stamp'
  | 'highlighter'
  | 'minimize'
  | 'wrench'
  | 'layers'
  | 'crop'
  | 'lock'
  | 'unlock'
  | 'pen-tool'
  | 'eye-off'
  | 'scan-text'
  | 'diff'
  | 'file-code'
  | 'clipboard-check'
  | 'image-plus'
  | 'maximize'
  | 'replace'
  | 'shapes'
  | 'form';

export interface ToolCategory {
  id: ToolCategoryId;
  name: string;
  shortName: string;
  description: string;
  icon: ToolIconName;
  anchor: string;
}

export interface PdfTool {
  id: string;
  name: string;
  shortDescription: string;
  description: string;
  category: ToolCategoryId;
  icon: ToolIconName;
  /** Canonical route path for the tool page */
  plannedRoute: string;
  keywords: string[];
  status: ToolStatus;
  /** Release milestone metadata (internal) */
  targetPhase: string;
  popular?: boolean;
  inputFormat: string;
  outputFormat: string;
}
