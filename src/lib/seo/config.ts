/**
 * Single source of truth for Varxo PDF SEO & brand metadata.
 * Production canonical origin is locked to https://varxopdf.netlify.app.
 */
export const SITE_CONFIG = {
  name: 'Varxo PDF',
  tagline: 'Private, browser-based PDF toolkit',
  parentCompany: 'Varxo Solutions',
  parentCompanyUrl: 'https://varxosolution.netlify.app',
  canonicalOrigin: 'https://varxopdf.netlify.app',
  locale: 'en_US',
  defaultDescription:
    'Free, browser-based PDF toolkit by Varxo Solutions with 40 local tools. Merge, split, compress, convert, edit, sign, OCR, and redact PDFs with no uploads or accounts.',
  defaultOgImagePath: '/images/og-varxo-pdf.png',
  defaultOgImageAlt: 'Varxo PDF — Free, browser-based PDF toolkit by Varxo Solutions',
  themeColor: '#0B1526',
  verification: {
    google: import.meta.env.PUBLIC_GOOGLE_SITE_VERIFICATION ?? '',
    bing: import.meta.env.PUBLIC_BING_SITE_VERIFICATION ?? '',
  },
} as const;

/**
 * Returns true when building for a Netlify deploy preview or branch deploy.
 * Never alters the production canonical domain.
 */
export function isPreviewEnvironment(): boolean {
  const siteEnv = import.meta.env.SITE_ENV ?? process.env.SITE_ENV;
  const netlifyContext = import.meta.env.CONTEXT ?? process.env.CONTEXT;
  return siteEnv === 'preview' || (Boolean(netlifyContext) && netlifyContext !== 'production');
}

/**
 * Builds an absolute canonical URL locked to https://varxopdf.netlify.app.
 * Prevents localhost or preview URLs from leaking into canonical metadata.
 */
export function buildCanonicalUrl(path: string = '/'): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const withTrailingSlash =
    normalized === '/' || normalized.includes('.') || normalized.endsWith('/')
      ? normalized
      : `${normalized}/`;
  return new URL(withTrailingSlash, SITE_CONFIG.canonicalOrigin).toString();
}

export function buildAbsoluteAssetUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return new URL(normalized, SITE_CONFIG.canonicalOrigin).toString();
}

export function formatPageTitle(title?: string): string {
  if (!title) {
    return `${SITE_CONFIG.name} — Free, Browser-Based PDF Toolkit by ${SITE_CONFIG.parentCompany}`;
  }
  return title.includes(SITE_CONFIG.name) ? title : `${title} | ${SITE_CONFIG.name}`;
}
