export interface ExtractedTextRun {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

export interface ExtractedLine {
  y: number;
  text: string;
  cells: string[];
  fontSize: number;
  isHeading: boolean;
  gapBefore: number;
}

export interface ExtractedPageContent {
  pageIndex: number;
  width: number;
  height: number;
  lines: ExtractedLine[];
  paragraphs: Array<{ text: string; isHeading: boolean }>;
  rows: string[][];
  plainText: string;
}

export type TextPdfFont = 'helvetica' | 'times' | 'courier';
export type StandardPaper = 'a4' | 'letter' | 'legal';
export type PaperOrientation = 'portrait' | 'landscape';

export interface TextToPdfOptions {
  paperSize: StandardPaper;
  orientation: PaperOrientation;
  font: TextPdfFont;
  fontSize: number;
  lineHeight: number;
  marginPt: number;
}

export interface CsvToPdfOptions {
  paperSize: StandardPaper;
  orientation: PaperOrientation;
  marginPt: number;
  fontSize: number;
  hasHeader: boolean;
  striped: boolean;
}

export interface ParsedPptxImage {
  name: string;
  mimeType: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
}

export interface ParsedPptxSlide {
  index: number;
  title: string;
  paragraphs: string[];
  images: ParsedPptxImage[];
}

export interface ParsedPptxPresentation {
  widthPt: number;
  heightPt: number;
  slides: ParsedPptxSlide[];
}

export type PngResolutionScale = 1 | 1.5 | 2 | 3;

export interface RenderedPngPage {
  pageIndex: number;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  size: number;
  filename: string;
}

export type ConvertMimeCategory = 'docx' | 'xlsx' | 'pptx' | 'txt' | 'html' | 'png' | 'pdf';
