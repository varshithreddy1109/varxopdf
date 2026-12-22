export type EditOverlayItem =
  | {
      id: string;
      kind: 'text';
      pageIndex: number;
      xPercent: number;
      yPercent: number;
      text: string;
      fontSize: number;
      colorHex: string;
      bold?: boolean;
    }
  | {
      id: string;
      kind: 'highlight';
      pageIndex: number;
      xPercent: number;
      yPercent: number;
      widthPercent: number;
      heightPercent: number;
      colorHex: string;
      opacity: number;
    }
  | {
      id: string;
      kind: 'note';
      pageIndex: number;
      xPercent: number;
      yPercent: number;
      title: string;
      content: string;
      colorHex: string;
    };

export interface CropMarginsPt {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CropPdfOptions {
  marginsPt: CropMarginsPt;
  pageIndices: number[];
}

export type ResizePagePreset = 'a4' | 'a3' | 'letter' | 'legal' | 'custom';
export type ResizeOrientation = 'match' | 'portrait' | 'landscape';
export type ResizeScaleMode = 'fit' | 'center';
export type DimensionUnit = 'mm' | 'in' | 'pt';

export interface ResizePdfOptions {
  preset: ResizePagePreset;
  orientation: ResizeOrientation;
  scaleMode: ResizeScaleMode;
  customWidthPt: number;
  customHeightPt: number;
  pageIndices: number[];
}

export type ShapeKind = 'rectangle' | 'ellipse' | 'line' | 'arrow';

export interface ShapeOverlayItem {
  id: string;
  kind: ShapeKind;
  pageIndex: number;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
  strokeColor: string;
  fillColor: string | null;
  strokeWidth: number;
  opacity: number;
}

export interface SignaturePlacement {
  id: string;
  label: string;
  mimeType: 'image/png' | 'image/jpeg';
  bytes: Uint8Array;
  pageIndex: number;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  opacity: number;
}

export interface PageReplaceMapping {
  /** 0-based page index in base PDF to replace */
  basePageIndex: number;
  /** 0-based page index in replacement PDF to insert */
  replacementPageIndex: number;
}

export type SupportedFormFieldType = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'option-list';

export interface InspectedFormField {
  name: string;
  type: SupportedFormFieldType | 'unsupported';
  rawType: string;
  readOnly: boolean;
  value: string | boolean | string[];
  options?: string[];
  multiline?: boolean;
}

export interface FormInspectionResult {
  pageCount: number;
  fields: InspectedFormField[];
  supportedCount: number;
  unsupportedCount: number;
  hasXfa: boolean;
}

export interface DiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
  leftLine?: number;
  rightLine?: number;
}

export interface TextDiffSummary {
  lines: DiffLine[];
  added: number;
  removed: number;
  unchanged: number;
}
