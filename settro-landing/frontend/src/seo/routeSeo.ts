import faqItems from '../content/faqItems.json';
import { isOwnerQuestionPageKey, ownerQuestionPages, type OwnerQuestionPageKey } from '../content/ownerQuestionPages';
import type { SolutionPageKey } from '../content/pageKeys';
import solutionPagesRaw from '../content/solutionPages.json';
import type { FAQEntry } from '../components/FAQ';
import manifestRaw from './seoManifest.json';
import {
  buildBreadcrumbListSchema,
  buildFaqPageSchema,
  buildOrganizationSchema,
  buildSoftwareApplicationSchema,
  buildVideoObjectSchema,
  buildWebPageSchema,
  buildWebSiteSchema
} from './schemas';
import type { BreadcrumbItem, JsonLd, RouteSeoConfig, SeoAuthor } from './seoTypes';

type RouteKey =
  | 'home'
  | 'privacy'
  | 'terms'
  | 'calculator'
  | 'socialOrderingPlaybook'
  | SolutionPageKey
  | OwnerQuestionPageKey;

interface ManifestRoute {
  path: string;
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  twitterTitle: string;
  twitterDescription: string;
  h1: string;
  webPageName: string;
  webPageDescription: string;
  datePublished: string;
  dateModified: string;
  cssSelectors: string[];
  breadcrumbs: BreadcrumbItem[];
  schema: {
    organization: boolean;
    webSite: boolean;
    softwareApplication: boolean;
    faqPage: boolean;
  };
}

interface ManifestShape {
  baseUrl: string;
  ogImagePath: string;
  defaultAuthor: SeoAuthor;
  routes: Record<RouteKey, ManifestRoute>;
}

const manifest = manifestRaw as ManifestShape;
const BASE_URL = manifest.baseUrl.replace(/\/$/, '');
const OG_IMAGE = `${BASE_URL}${manifest.ogImagePath}`;
const DEFAULT_AUTHOR = manifest.defaultAuthor;
const FAQ_ITEMS = faqItems as FAQEntry[];
const solutionPages = solutionPagesRaw as Partial<Record<RouteKey, { faqs?: FAQEntry[] }>>;

function faqEntriesForRoute(key: RouteKey): FAQEntry[] {
  if (isOwnerQuestionPageKey(key)) {
    return ownerQuestionPages[key].faq;
  }

  return solutionPages[key]?.faqs ?? FAQ_ITEMS;
}

function buildPageSpecificSchemas(key: RouteKey, route: ManifestRoute): JsonLd[] {
  if (key !== 'aiVideoGenerator') {
    return [];
  }

  return [
    buildVideoObjectSchema({
      name: 'Settro restaurant promo reel demo',
      description: 'Example short-form restaurant promo reel generated from Settro\'s AI video workflow.',
      path: route.path,
      thumbnailUrl: `${BASE_URL}/promo-reels-image.jpg`,
      contentUrl: `${BASE_URL}/promo-reels-video-1.mp4`,
      uploadDate: route.dateModified
    })
  ];
}

function buildSchemas(key: RouteKey, route: ManifestRoute): JsonLd[] {
  const schemas: JsonLd[] = [];

  if (route.schema.organization) {
    schemas.push(buildOrganizationSchema());
  }

  if (route.schema.webSite) {
    schemas.push(buildWebSiteSchema());
  }

  if (route.schema.softwareApplication) {
    schemas.push(
      buildSoftwareApplicationSchema({
        datePublished: route.datePublished,
        dateModified: route.dateModified
      })
    );
  }

  schemas.push(
    buildWebPageSchema({
      name: route.webPageName,
      description: route.webPageDescription,
      path: route.path,
      datePublished: route.datePublished,
      dateModified: route.dateModified,
      author: DEFAULT_AUTHOR,
      cssSelectors: route.cssSelectors
    })
  );

  if (route.breadcrumbs.length > 1) {
    schemas.push(buildBreadcrumbListSchema({
      items: route.breadcrumbs,
      path: route.path
    }));
  }

  if (route.schema.faqPage) {
    schemas.push(buildFaqPageSchema({
      entries: faqEntriesForRoute(key),
      path: route.path
    }));
  }

  schemas.push(...buildPageSpecificSchemas(key, route));

  return schemas;
}

const routeEntries = Object.entries(manifest.routes) as [RouteKey, ManifestRoute][];

export const ROUTE_SEO: Record<RouteKey, RouteSeoConfig> = routeEntries.reduce((acc, [key, route]) => {
  const canonicalUrl = route.path === '/' ? `${BASE_URL}/` : `${BASE_URL}${route.path}`;

  acc[key] = {
    routePath: route.path,
    title: route.title,
    description: route.description,
    canonicalUrl,
    ogTitle: route.ogTitle,
    ogDescription: route.ogDescription,
    ogImage: OG_IMAGE,
    twitterTitle: route.twitterTitle,
    twitterDescription: route.twitterDescription,
    twitterImage: OG_IMAGE,
    h1: route.h1,
    datePublished: route.datePublished,
    dateModified: route.dateModified,
    author: DEFAULT_AUTHOR,
    breadcrumb: route.breadcrumbs,
    schema: buildSchemas(key, route)
  };

  return acc;
}, {} as Record<RouteKey, RouteSeoConfig>);
