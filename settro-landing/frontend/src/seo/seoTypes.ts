export type JsonLd = Record<string, unknown>;

export interface SeoAuthor {
  name: string;
  url: string;
  sameAs?: string[];
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface RouteSeoConfig {
  routePath: string;
  title: string;
  description: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  twitterTitle: string;
  twitterDescription: string;
  twitterImage: string;
  h1: string;
  datePublished: string;
  dateModified: string;
  author: SeoAuthor;
  breadcrumb: BreadcrumbItem[];
  schema: JsonLd | JsonLd[];
}
