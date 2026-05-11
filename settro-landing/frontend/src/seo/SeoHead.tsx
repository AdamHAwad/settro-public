import { useEffect } from 'react';
import type { RouteSeoConfig } from './seoTypes';

interface SeoHeadProps {
  config: RouteSeoConfig;
}

const OG_IMAGE_TYPE = 'image/png';
const OG_IMAGE_WIDTH = '1200';
const OG_IMAGE_HEIGHT = '630';

export default function SeoHead({ config }: SeoHeadProps) {
  useEffect(() => {
    const upsertMetaByName = (name: string, content: string) => {
      let element = document.head.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute('name', name);
        document.head.appendChild(element);
      }
      element.setAttribute('content', content);
    };

    const upsertMetaByProperty = (property: string, content: string) => {
      let element = document.head.querySelector(`meta[property="${property}"]`) as HTMLMetaElement | null;
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute('property', property);
        document.head.appendChild(element);
      }
      element.setAttribute('content', content);
    };

    const upsertCanonical = (href: string) => {
      let element = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!element) {
        element = document.createElement('link');
        element.setAttribute('rel', 'canonical');
        document.head.appendChild(element);
      }
      element.setAttribute('href', href);
    };

    document.title = config.title;
    upsertMetaByName('description', config.description);
    upsertCanonical(config.canonicalUrl);

    upsertMetaByProperty('og:type', 'website');
    upsertMetaByProperty('og:url', config.canonicalUrl);
    upsertMetaByProperty('og:title', config.ogTitle);
    upsertMetaByProperty('og:description', config.ogDescription);
    upsertMetaByProperty('og:image', config.ogImage);
    upsertMetaByProperty('og:image:type', OG_IMAGE_TYPE);
    upsertMetaByProperty('og:image:width', OG_IMAGE_WIDTH);
    upsertMetaByProperty('og:image:height', OG_IMAGE_HEIGHT);
    upsertMetaByProperty('og:site_name', 'Settro');

    upsertMetaByName('twitter:card', 'summary_large_image');
    upsertMetaByName('twitter:title', config.twitterTitle);
    upsertMetaByName('twitter:description', config.twitterDescription);
    upsertMetaByName('twitter:image', config.twitterImage);

    document.querySelectorAll('script[data-seo-schema="true"]').forEach((node) => node.remove());
    const schemas = Array.isArray(config.schema) ? config.schema : [config.schema];
    schemas.forEach((schema) => {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-seo-schema', 'true');
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    });
  }, [config]);

  return null;
}
