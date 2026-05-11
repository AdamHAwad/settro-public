import type { FAQEntry } from '../components/FAQ';
import type { BreadcrumbItem, JsonLd, SeoAuthor } from './seoTypes';

const BASE_URL = 'https://settro.net';
const LOGO_URL = `${BASE_URL}/favicon.png`;
const BRAND_NAME = 'Settro';
const LEGAL_NAME = 'Settro Technologies Inc.';
const ORGANIZATION_ID = `${BASE_URL}/#organization`;
const WEBSITE_ID = `${BASE_URL}/#website`;
const SOFTWARE_APPLICATION_ID = `${BASE_URL}/#software-application`;
const LOGO_ID = `${BASE_URL}/#logo`;

interface BuildWebPageSchemaArgs {
  name: string;
  description: string;
  path: string;
  datePublished: string;
  dateModified: string;
  author: SeoAuthor;
  cssSelectors?: string[];
}

interface BuildSoftwareApplicationSchemaArgs {
  datePublished: string;
  dateModified: string;
}

interface BuildFaqPageSchemaArgs {
  entries: FAQEntry[];
  path: string;
}

interface BuildBreadcrumbListSchemaArgs {
  items: BreadcrumbItem[];
  path: string;
}

interface BuildVideoObjectSchemaArgs {
  name: string;
  description: string;
  path: string;
  thumbnailUrl: string;
  contentUrl: string;
  uploadDate: string;
}

function buildPageUrl(path: string) {
  return path === '/' ? `${BASE_URL}/` : `${BASE_URL}${path}`;
}

function buildPageNodeId(path: string, suffix: string) {
  return `${buildPageUrl(path)}#${suffix}`;
}

export function buildOrganizationSchema(): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: BRAND_NAME,
    legalName: LEGAL_NAME,
    url: BASE_URL,
    logo: {
      '@type': 'ImageObject',
      '@id': LOGO_ID,
      url: LOGO_URL
    },
    description: 'Settro helps restaurants recover missed calls, take orders through SMS and social DMs, and publish promo reels that feed direct-order conversations.',
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: 'support@settro.net'
    },
    sameAs: [
      'https://www.instagram.com/settro_automation'
    ]
  };
}

export function buildWebSiteSchema(): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: BRAND_NAME,
    alternateName: `${BRAND_NAME} - AI for Restaurants`,
    url: BASE_URL,
    publisher: {
      '@id': ORGANIZATION_ID
    }
  };
}

export function buildSoftwareApplicationSchema({
  datePublished,
  dateModified
}: BuildSoftwareApplicationSchemaArgs): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': SOFTWARE_APPLICATION_ID,
    name: BRAND_NAME,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: BASE_URL,
    description: 'Restaurant AI ordering software for missed-call recovery, SMS ordering, Instagram and Facebook DM ordering, and promo reel publishing.',
    datePublished,
    dateModified,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'USD',
      price: '29',
      availability: 'https://schema.org/InStock'
    },
    author: {
      '@id': ORGANIZATION_ID
    },
    publisher: {
      '@id': ORGANIZATION_ID
    },
    isPartOf: {
      '@id': WEBSITE_ID
    }
  };
}

export function buildWebPageSchema({
  name,
  description,
  path,
  datePublished,
  dateModified,
  author,
  cssSelectors = ['h1']
}: BuildWebPageSchemaArgs): JsonLd {
  const pageUrl = buildPageUrl(path);
  const pageId = buildPageNodeId(path, 'webpage');

  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': pageId,
    name,
    description,
    url: pageUrl,
    inLanguage: 'en-US',
    datePublished,
    dateModified,
    author: {
      '@id': author.url.replace(/\/$/, '') === BASE_URL ? ORGANIZATION_ID : author.url
    },
    isPartOf: {
      '@id': WEBSITE_ID
    },
    publisher: {
      '@id': ORGANIZATION_ID
    },
    about: [
      {
        '@id': ORGANIZATION_ID
      },
      {
        '@id': SOFTWARE_APPLICATION_ID
      }
    ],
    primaryImageOfPage: {
      '@id': LOGO_ID
    },
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: cssSelectors
    }
  };
}

export function buildBreadcrumbListSchema({ items, path }: BuildBreadcrumbListSchemaArgs): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': buildPageNodeId(path, 'breadcrumb'),
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${BASE_URL}${item.path}`
    }))
  };
}

export function buildFaqPageSchema({ entries, path }: BuildFaqPageSchemaArgs): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': buildPageNodeId(path, 'faq'),
    mainEntityOfPage: {
      '@id': buildPageNodeId(path, 'webpage')
    },
    mainEntity: entries.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: entry.answer
      }
    }))
  };
}

export function buildVideoObjectSchema({
  name,
  description,
  path,
  thumbnailUrl,
  contentUrl,
  uploadDate
}: BuildVideoObjectSchemaArgs): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    '@id': buildPageNodeId(path, 'video'),
    name,
    description,
    embedUrl: buildPageUrl(path),
    thumbnailUrl: [thumbnailUrl],
    contentUrl,
    uploadDate,
    isPartOf: {
      '@id': buildPageNodeId(path, 'webpage')
    },
    publisher: {
      '@id': ORGANIZATION_ID
    },
    about: {
      '@id': SOFTWARE_APPLICATION_ID
    }
  };
}
