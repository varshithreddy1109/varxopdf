export interface BreadcrumbItem {
  name: string;
  href: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface SeoMetadata {
  title: string;
  description: string;
  /** Path relative to canonical origin, e.g. "/" or "/privacy/" */
  canonicalPath?: string;
  ogType?: 'website' | 'article';
  ogImagePath?: string;
  ogImageAlt?: string;
  noindex?: boolean;
  breadcrumbs?: BreadcrumbItem[];
  structuredData?: Record<string, unknown>[];
}
