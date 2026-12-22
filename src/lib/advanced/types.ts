export interface RedactRegion {
  id: string;
  pageIndex: number;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
  colorHex: string;
}

export interface RedactionVerification {
  pageCount: number;
  annotationsRemaining: number;
  formFieldsRemaining: number;
  fontsRemaining: number;
  xmpPresent: boolean;
  attachmentsPresent: boolean;
  onlyImageObjects: boolean;
}

export interface PdfMetadataFields {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modificationDate: string;
}

export interface MetadataInspectionResult {
  pageCount: number;
  fields: PdfMetadataFields;
  hasXmp: boolean;
  xmpByteLength: number;
  xmpPreview: string;
}

export interface MetadataUpdateResult {
  bytes: Uint8Array;
  verified: MetadataInspectionResult;
  removedXmp: boolean;
}

export type FlattenAnnotationsMode = 'keep' | 'remove' | 'rasterize';

export interface FlattenResult {
  bytes: Uint8Array;
  pageCount: number;
  fieldsBefore: number;
  fieldsAfter: number;
  annotationsBefore: number;
  annotationsAfter: number;
  hasXfa: boolean;
  unsupportedWidgets: number;
  rasterized: boolean;
  notes: string[];
}

export interface RepairReport {
  success: boolean;
  method: 'strict-rebuild' | 'lenient-rebuild' | 'partial-page-copy' | 'pdfjs-raster' | 'failed';
  detectedIssues: string[];
  actionsTaken: string[];
  warnings: string[];
  originalPageCount: number | null;
  recoveredPageCount: number;
  bytes: Uint8Array | null;
  error?: string;
}

export type ValidationStatus = 'pass' | 'warning' | 'error' | 'unavailable';

export interface ValidationCheckItem {
  id: string;
  category: 'Header & Structure' | 'Pages' | 'Security' | 'Features & Metadata' | 'Standards Compliance';
  label: string;
  status: ValidationStatus;
  detail: string;
}

export interface PageValidationInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
  annotationCount: number;
}

export interface PdfValidationReport {
  fileName: string;
  fileSize: number;
  headerVersion: string | null;
  isEncrypted: boolean;
  canParse: boolean;
  pageCount: number | null;
  pages: PageValidationInfo[];
  checks: ValidationCheckItem[];
  summary: {
    passed: number;
    warnings: number;
    errors: number;
    unavailable: number;
  };
  disclaimer: string;
}

export interface OcrWordBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  confidence: number;
}

export interface OcrPageResult {
  pageIndex: number;
  pageNumber: number;
  text: string;
  confidence: number;
  words: OcrWordBox[];
  imageWidth: number;
  imageHeight: number;
  pageWidthPt: number;
  pageHeightPt: number;
  imageBytes: Uint8Array;
}
