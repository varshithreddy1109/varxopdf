import type { BreadcrumbItem, FaqItem } from '@/types';
import { buildAbsoluteAssetUrl, buildCanonicalUrl, SITE_CONFIG } from './config';

export function buildOrganizationSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_CONFIG.parentCompanyUrl}/#organization`,
    name: SITE_CONFIG.parentCompany,
    url: SITE_CONFIG.parentCompanyUrl,
    email: SITE_CONFIG.contactEmail,
    logo: buildAbsoluteAssetUrl('/brand/varxo-mark-dark.png'),
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: SITE_CONFIG.contactEmail,
      url: buildCanonicalUrl('/contact/'),
    },
  };
}

export function buildWebSiteSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_CONFIG.canonicalOrigin}/#website`,
    name: SITE_CONFIG.name,
    url: buildCanonicalUrl('/'),
    description: SITE_CONFIG.defaultDescription,
    inLanguage: 'en',
    publisher: {
      '@type': 'Organization',
      name: SITE_CONFIG.parentCompany,
      url: SITE_CONFIG.parentCompanyUrl,
    },
  };
}

export function buildWebApplicationSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_CONFIG.name,
    url: buildCanonicalUrl('/'),
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any (Modern Web Browser)',
    browserRequirements: 'Requires a modern browser with JavaScript enabled.',
    description:
      'Free, privacy-first, browser-based PDF toolkit by Varxo Solutions with 40 local tools. Process PDFs directly in your browser without server uploads or mandatory accounts.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    creator: {
      '@type': 'Organization',
      name: SITE_CONFIG.parentCompany,
      url: SITE_CONFIG.parentCompanyUrl,
    },
  };
}

export function buildFaqSchema(items: FaqItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: buildCanonicalUrl(item.href),
    })),
  };
}
