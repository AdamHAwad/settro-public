import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  PUBLIC_TOOL_DEFINITIONS,
  buildLlmsFullText,
  buildResourceCatalog,
  buildStaticProtocolDocuments,
  routeMarkdownFilename
} from './agent-ready-shared.mjs';

const distRoot = resolve('dist');
const manifestPath = resolve('src/seo/seoManifest.json');
const faqPath = resolve('src/content/faqItems.json');
const ownerQuestionPagesPath = resolve('src/content/ownerQuestionPages.json');
const solutionPagesPath = resolve('src/content/solutionPages.json');
const legalName = 'Settro Technologies Inc.';

const stripSeoTags = (html) => html
  .replace(/<title[^>]*>[\s\S]*?<\/title>\s*/gi, '')
  .replace(/<meta\s+name=["']description["'][^>]*>\s*/gi, '')
  .replace(/<meta\s+property=["']og:[^"']+["'][^>]*>\s*/gi, '')
  .replace(/<meta\s+name=["']twitter:[^"']+["'][^>]*>\s*/gi, '')
  .replace(/<link\s+rel=["']canonical["'][^>]*>\s*/gi, '')
  .replace(/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

const buildPageUrl = (baseUrl, path) => path === '/' ? `${baseUrl}/` : `${baseUrl}${path}`;
const buildPageNodeId = (baseUrl, path, suffix) => `${buildPageUrl(baseUrl, path)}#${suffix}`;

const buildOrganizationSchema = (baseUrl, logoUrl, author) => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': `${baseUrl}/#organization`,
  name: 'Settro',
  legalName: legalName,
  url: baseUrl,
  logo: {
    '@type': 'ImageObject',
    '@id': `${baseUrl}/#logo`,
    url: logoUrl
  },
  description: 'Settro helps restaurants recover missed calls, take orders through SMS and social DMs, and publish promo reels that feed direct-order conversations.',
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    email: 'support@settro.net'
  },
  sameAs: author.sameAs ?? []
});

const buildWebSiteSchema = (baseUrl) => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${baseUrl}/#website`,
  name: 'Settro',
  alternateName: 'Settro - AI for Restaurants',
  url: baseUrl,
  publisher: {
    '@id': `${baseUrl}/#organization`
  }
});

const buildSoftwareApplicationSchema = (baseUrl, datePublished, dateModified) => ({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  '@id': `${baseUrl}/#software-application`,
  name: 'Settro',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  url: baseUrl,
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
    '@id': `${baseUrl}/#organization`
  },
  publisher: {
    '@id': `${baseUrl}/#organization`
  },
  isPartOf: {
    '@id': `${baseUrl}/#website`
  }
});

const buildWebPageSchema = (baseUrl, route, author) => ({
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  '@id': buildPageNodeId(baseUrl, route.path, 'webpage'),
  name: route.webPageName,
  description: route.webPageDescription,
  url: buildPageUrl(baseUrl, route.path),
  inLanguage: 'en-US',
  datePublished: route.datePublished,
  dateModified: route.dateModified,
  author: {
    '@id': author.url.replace(/\/$/, '') === baseUrl ? `${baseUrl}/#organization` : author.url
  },
  isPartOf: {
    '@id': `${baseUrl}/#website`
  },
  publisher: {
    '@id': `${baseUrl}/#organization`
  },
  about: [
    {
      '@id': `${baseUrl}/#organization`
    },
    {
      '@id': `${baseUrl}/#software-application`
    }
  ],
  primaryImageOfPage: {
    '@id': `${baseUrl}/#logo`
  },
  speakable: {
    '@type': 'SpeakableSpecification',
    cssSelector: route.cssSelectors
  }
});

const buildFaqSchema = (baseUrl, routePath, faqEntries) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': buildPageNodeId(baseUrl, routePath, 'faq'),
  mainEntityOfPage: {
    '@id': buildPageNodeId(baseUrl, routePath, 'webpage')
  },
  mainEntity: faqEntries.map((entry) => ({
    '@type': 'Question',
    name: entry.question,
    acceptedAnswer: {
      '@type': 'Answer',
      text: entry.answer
    }
  }))
});

const buildBreadcrumbSchema = (baseUrl, routePath, breadcrumbItems) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': buildPageNodeId(baseUrl, routePath, 'breadcrumb'),
  itemListElement: breadcrumbItems.map((item, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: item.name,
    item: `${baseUrl}${item.path}`
  }))
});

const buildVideoObjectSchema = (baseUrl, route) => ({
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  '@id': buildPageNodeId(baseUrl, route.path, 'video'),
  name: 'Settro restaurant promo reel demo',
  description: 'Example short-form restaurant promo reel generated from Settro\'s AI video workflow.',
  embedUrl: buildPageUrl(baseUrl, route.path),
  thumbnailUrl: [`${baseUrl}/promo-reels-image.jpg`],
  contentUrl: `${baseUrl}/promo-reels-video-1.mp4`,
  uploadDate: route.dateModified,
  isPartOf: {
    '@id': buildPageNodeId(baseUrl, route.path, 'webpage')
  },
  publisher: {
    '@id': `${baseUrl}/#organization`
  },
  about: {
    '@id': `${baseUrl}/#software-application`
  }
});

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const renderList = (items) => items
  .map((item) => `<li style="margin-bottom:12px">${escapeHtml(item)}</li>`)
  .join('');

const renderLinks = (items) => items
  .map((item) => `<li style="margin-bottom:12px"><a href="${escapeHtml(item.path)}" style="color:#8b4513;text-decoration:none">${escapeHtml(item.label)}</a></li>`)
  .join('');

const renderCardLinks = (items) => items
  .map((item) => `<a href="${escapeHtml(item.path)}" style="display:block;text-decoration:none;color:inherit;border:1px solid rgba(139,115,85,0.14);border-radius:16px;padding:18px;background:rgba(255,255,255,0.75)">
      <div style="font-weight:700;margin-bottom:8px;line-height:1.4">${escapeHtml(item.label)}</div>
      <div style="color:#6b7280">Open resource</div>
    </a>`)
  .join('');

const renderSourceLinks = (items) => items
  .map((item) => `<li style="margin-bottom:14px"><a href="${escapeHtml(item.href)}" style="color:#8b4513;text-decoration:none">${escapeHtml(item.label)}</a><div style="color:#6b7280;margin-top:4px">${escapeHtml(item.note)}</div></li>`)
  .join('');

const renderSourceCards = (items) => items
  .map((item) => `<a href="${escapeHtml(item.href)}" style="display:block;text-decoration:none;color:inherit;padding:24px;border:1px solid rgba(139,115,85,0.14);border-radius:18px;background:rgba(255,255,255,0.75)">
      <div style="display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:9999px;background:rgba(139,115,85,0.08);border:1px solid rgba(139,115,85,0.14);margin-bottom:14px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#7c5f49">${escapeHtml(item.category)}</div>
      <div style="font-weight:700;margin-bottom:8px;line-height:1.4">${escapeHtml(item.label)}</div>
      <div style="color:#4b5563;line-height:1.7">${escapeHtml(item.note)}</div>
    </a>`)
  .join('');

const renderOwnerQuestionCards = (questionKeys, ownerQuestionPages, routes) => questionKeys
  .map((questionKey) => {
    const content = ownerQuestionPages[questionKey];
    const route = routes[questionKey];

    if (!content || !route) {
      return '';
    }

    return `<a href="${escapeHtml(route.path)}" style="display:block;text-decoration:none;color:inherit;border:1px solid rgba(139,115,85,0.14);border-radius:16px;padding:18px;background:rgba(255,255,255,0.75)">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#8b7355;margin-bottom:10px">Owner question</div>
        <div style="font-weight:700;line-height:1.4;margin-bottom:10px">${escapeHtml(content.question)}</div>
        <div style="color:#6b7280;line-height:1.7">${escapeHtml(content.shortAnswer)}</div>
      </a>`;
  })
  .join('');

const formatDateLabel = (value) => new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC'
}).format(new Date(`${String(value)}T12:00:00Z`));

const renderProofSection = (proofSection) => {
  if (!proofSection) {
    return '';
  }

  const screenshots = Array.isArray(proofSection.screenshots) && proofSection.screenshots.length > 0
    ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;margin-bottom:24px">
        ${proofSection.screenshots.map((screenshot) => `<figure style="margin:0;border:1px solid rgba(139,115,85,0.14);border-radius:20px;overflow:hidden;background:rgba(255,255,255,0.75)">
            <img src="${escapeHtml(screenshot.src)}" alt="${escapeHtml(screenshot.alt)}" style="display:block;width:100%" />
            <figcaption style="padding:16px;color:#6b7280;line-height:1.6">${escapeHtml(screenshot.caption)}</figcaption>
          </figure>`).join('')}
      </div>`
    : '';

  return `<section style="margin-bottom:40px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">${escapeHtml(proofSection.title)}</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 24px">${escapeHtml(proofSection.intro)}</p>
        ${screenshots}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">
          ${proofSection.cards.map((card) => `<article style="padding:24px;border:1px solid rgba(139,115,85,0.14);border-radius:18px;background:rgba(255,255,255,0.82)">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#8b7355;margin-bottom:10px">${escapeHtml(card.eyebrow)}</div>
              <h3 style="font-size:20px;margin:0 0 10px">${escapeHtml(card.title)}</h3>
              <p style="margin:0;color:#4b5563;line-height:1.7">${escapeHtml(card.body)}</p>
            </article>`).join('')}
        </div>
      </section>`;
};

const renderStepCards = (steps) => steps
  .map((step, index) => `<article style="padding:20px;border:1px solid rgba(139,115,85,0.14);border-radius:16px;background:rgba(255,255,255,0.75)">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#8b7355;margin-bottom:10px">Step ${index + 1}</div>
      <h3 style="font-size:20px;margin:0 0 10px">${escapeHtml(step.title)}</h3>
      <p style="margin:0;color:#4b5563;line-height:1.7">${escapeHtml(step.body)}</p>
    </article>`)
  .join('');

const renderComparisonRows = (rows) => rows
  .map((row) => `<tr>
      <td style="padding:16px;border-top:1px solid rgba(139,115,85,0.14);vertical-align:top;font-weight:600">${escapeHtml(row.criterion)}</td>
      <td style="padding:16px;border-top:1px solid rgba(139,115,85,0.14);vertical-align:top;color:#6b7280">${escapeHtml(row.generic)}</td>
      <td style="padding:16px;border-top:1px solid rgba(139,115,85,0.14);vertical-align:top">${escapeHtml(row.settro)}</td>
    </tr>`)
  .join('');

const renderBridgeSection = (bridgeSection) => {
  if (!bridgeSection) {
    return '';
  }

  return `<section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">${escapeHtml(bridgeSection.title)}</h2>
        <p style="font-size:18px;line-height:1.8;max-width:840px;color:#4b5563;margin:0 0 20px">${escapeHtml(bridgeSection.intro)}</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px">
          ${bridgeSection.items.map((item, index) => `<article style="padding:20px;border:1px solid rgba(139,115,85,0.14);border-radius:16px;background:rgba(255,255,255,0.75)">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#8b7355;margin-bottom:10px">Flow ${index + 1}</div>
              <p style="margin:0;color:#4b5563;line-height:1.7">${escapeHtml(item)}</p>
            </article>`).join('')}
        </div>
      </section>`;
};

const renderVideoDemo = (videoDemo) => {
  if (!videoDemo) {
    return '';
  }

  return `<section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">${escapeHtml(videoDemo.title)}</h2>
        <p style="font-size:18px;line-height:1.8;max-width:840px;color:#4b5563;margin:0 0 20px">${escapeHtml(videoDemo.description)}</p>
        <div style="border:1px solid rgba(139,115,85,0.16);border-radius:20px;overflow:hidden;background:#111">
          <video controls playsinline preload="metadata" poster="${escapeHtml(videoDemo.poster)}" style="display:block;width:100%;max-height:720px;background:#000">
            <source src="${escapeHtml(videoDemo.src)}" type="video/mp4" />
          </video>
        </div>
      </section>`;
};

const primaryNavLinks = [
  { label: 'Missed-call recovery', path: '/missed-call-text-back-software-for-restaurants' },
  { label: 'Revenue calculator', path: '/calculator' },
  { label: 'Square workflow', path: '/square-online-ordering-for-restaurants' },
  { label: 'Clover workflow', path: '/clover-online-ordering-for-restaurants' },
  { label: 'Social ordering', path: '/social-media-ordering-for-restaurants' }
];

const renderPrimaryNav = (activePath) => primaryNavLinks
  .map((link) => `<li style="margin:0">
      <a href="${escapeHtml(link.path)}" style="display:inline-flex;align-items:center;padding:10px 14px;border-radius:9999px;text-decoration:none;color:${link.path === activePath ? '#fff' : '#0f172a'};background:${link.path === activePath ? '#8b4513' : 'rgba(139,115,85,0.08)'};border:1px solid rgba(139,115,85,0.14);font-weight:600">${escapeHtml(link.label)}</a>
    </li>`)
  .join('');

const renderPageShell = (route, mainContent, options = {}) => {
  const maxWidth = options.maxWidth ?? '1120px';

  return `<div id="root">
    <div style="font-family:Outfit,Arial,sans-serif;background:linear-gradient(180deg,#fffaf6 0%,#fff 100%);min-height:100vh;color:#0f172a">
      <header style="border-bottom:1px solid rgba(139,115,85,0.14);background:rgba(255,255,255,0.92);backdrop-filter:blur(12px)">
        <div style="max-width:1120px;margin:0 auto;padding:24px;display:grid;gap:18px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px">
            <div>
              <a href="/" style="display:inline-flex;align-items:center;gap:12px;color:#0f172a;text-decoration:none;font-weight:800;font-size:20px;letter-spacing:-0.02em">Settro</a>
              <p style="margin:8px 0 0;color:#4b5563;line-height:1.7;max-width:760px">Restaurant AI ordering workflows built for direct orders, missed-call recovery, and message-first demand capture.</p>
            </div>
            <a href="https://app.settro.net/demo-request" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 20px;border-radius:9999px;background:#8b4513;color:#fff;text-decoration:none;font-weight:700">Request a demo</a>
          </div>
          <nav aria-label="Primary" style="display:block">
            <ul style="display:flex;flex-wrap:wrap;gap:12px;list-style:none;padding:0;margin:0">
              ${renderPrimaryNav(route.path)}
            </ul>
          </nav>
        </div>
      </header>
      <main style="padding:40px 24px;max-width:${maxWidth};margin:0 auto;color:#0f172a">
        ${mainContent}
      </main>
      <footer style="border-top:1px solid rgba(139,115,85,0.14);background:rgba(255,255,255,0.94)">
        <div style="max-width:1120px;margin:0 auto;padding:28px 24px;display:grid;gap:12px">
          <p style="margin:0;color:#4b5563;line-height:1.7">Public landing pages for restaurant operators evaluating missed-call recovery, social ordering, Square, Clover, and promo-reel workflows.</p>
          <div style="display:flex;flex-wrap:wrap;gap:16px">
            <a href="/llms.txt" style="color:#8b4513;text-decoration:none">llms.txt</a>
            <a href="/llms-full.txt" style="color:#8b4513;text-decoration:none">llms-full.txt</a>
            <a href="/openapi.json" style="color:#8b4513;text-decoration:none">OpenAPI</a>
            <a href="/.well-known/agent.json" style="color:#8b4513;text-decoration:none">A2A agent card</a>
            <a href="/.well-known/mcp.json" style="color:#8b4513;text-decoration:none">MCP server card</a>
          </div>
        </div>
      </footer>
    </div>
  </div>`;
};

const publicToolLookup = Object.fromEntries(PUBLIC_TOOL_DEFINITIONS.map((tool) => [tool.name, tool]));

const renderResourceRecommendationTool = () => {
  const tool = publicToolLookup.recommend_settro_resource;

  return `<article style="padding:24px;border:1px solid rgba(139,115,85,0.14);border-radius:18px;background:rgba(255,255,255,0.78)">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#8b7355;margin-bottom:12px">Read-only public tool</div>
      <h3 style="font-size:22px;margin:0 0 10px">${escapeHtml(tool.name)}</h3>
      <p style="margin:0 0 18px;color:#4b5563;line-height:1.7">${escapeHtml(tool.description)}</p>
      <form action="${escapeHtml(tool.transport.path)}" method="get" toolname="${escapeHtml(tool.name)}" tooldescription="${escapeHtml(tool.description)}" toolautosubmit="true" style="display:grid;gap:14px">
        <label style="display:grid;gap:8px;font-weight:600">
          Intent
          <input type="text" name="intent" required toolparamdescription="Plain-language restaurant workflow question, constraint, or operator goal." placeholder="Need the best Settro page for missed-call recovery" style="padding:12px 14px;border:1px solid rgba(139,115,85,0.18);border-radius:12px;font:inherit" />
        </label>
        <label style="display:grid;gap:8px;font-weight:600">
          Integration
          <input type="text" name="integration" toolparamdescription="Optional POS or channel name such as Square, Clover, Instagram, Facebook, SMS, or phone." placeholder="Square" style="padding:12px 14px;border:1px solid rgba(139,115,85,0.18);border-radius:12px;font:inherit" />
        </label>
        <button type="submit" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 18px;border-radius:9999px;border:none;background:#8b4513;color:#fff;font:inherit;font-weight:700;cursor:pointer">Run recommendation</button>
      </form>
    </article>`;
};

const renderMissedCallLossTool = () => {
  const tool = publicToolLookup.estimate_missed_call_loss;

  return `<article style="padding:24px;border:1px solid rgba(139,115,85,0.14);border-radius:18px;background:rgba(255,255,255,0.78)">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#8b7355;margin-bottom:12px">Read-only public tool</div>
      <h3 style="font-size:22px;margin:0 0 10px">${escapeHtml(tool.name)}</h3>
      <p style="margin:0 0 18px;color:#4b5563;line-height:1.7">${escapeHtml(tool.description)}</p>
      <form action="${escapeHtml(tool.transport.path)}" method="post" toolname="${escapeHtml(tool.name)}" tooldescription="${escapeHtml(tool.description)}" toolautosubmit="true" style="display:grid;gap:14px">
        <label style="display:grid;gap:8px;font-weight:600">
          Calls per week
          <input type="number" name="callsPerWeek" min="0" step="1" required toolparamdescription="Total restaurant phone calls per week." placeholder="240" style="padding:12px 14px;border:1px solid rgba(139,115,85,0.18);border-radius:12px;font:inherit" />
        </label>
        <label style="display:grid;gap:8px;font-weight:600">
          Average order value
          <input type="number" name="avgOrderValue" min="0" step="0.01" required toolparamdescription="Average order value in USD." placeholder="34" style="padding:12px 14px;border:1px solid rgba(139,115,85,0.18);border-radius:12px;font:inherit" />
        </label>
        <label style="display:grid;gap:8px;font-weight:600">
          Missed-call rate (%)
          <input type="number" name="missedCallRate" min="0" max="100" step="0.1" required toolparamdescription="Missed-call rate as a percentage from 0 to 100." placeholder="18" style="padding:12px 14px;border:1px solid rgba(139,115,85,0.18);border-radius:12px;font:inherit" />
        </label>
        <button type="submit" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 18px;border-radius:9999px;border:none;background:#8b4513;color:#fff;font:inherit;font-weight:700;cursor:pointer">Estimate loss</button>
      </form>
    </article>`;
};

const homeFallbackRootMarkup = (route, faqEntries) =>
  renderPageShell(route, `
      <section style="margin-bottom:48px;padding:32px;border:1px solid rgba(139,115,85,0.16);border-radius:24px;background:rgba(255,255,255,0.82)">
        <div style="display:inline-block;padding:8px 14px;border-radius:9999px;background:rgba(139,115,85,0.08);border:1px solid rgba(139,115,85,0.14);font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7c5f49;margin-bottom:16px">Restaurant AI ordering</div>
        <h1 style="font-size:46px;line-height:1.05;letter-spacing:-0.03em;margin:0 0 16px">${escapeHtml(route.h1)}</h1>
        <p style="font-size:19px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">Settro helps restaurants recover missed calls, take orders through SMS and social DMs, and connect promo reels to direct-order conversations that land in the POS.</p>
        <ul style="padding-left:20px;line-height:1.8;margin:0">
          ${renderList([
            'Public starting price is $29 per month.',
            'Square and Clover are the live POS integrations mentioned publicly.',
            'Settro publicly states there is no per-order commission.',
            'The platform supports SMS, Instagram Direct Messages, and Facebook Messenger ordering workflows.'
          ])}
        </ul>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">How does Settro recover missed restaurant orders?</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px">
          <article style="padding:24px;border:1px solid rgba(139,115,85,0.14);border-radius:16px;background:rgba(255,255,255,0.75)">
            <h3 style="font-size:22px;margin:0 0 10px">How does a missed call become a text-to-POS order?</h3>
            <p style="margin:0;color:#4b5563;line-height:1.7">When a restaurant misses a call, Settro can text back quickly so the guest can continue by message instead of dropping into voicemail or a callback queue.</p>
          </article>
          <article style="padding:24px;border:1px solid rgba(139,115,85,0.14);border-radius:16px;background:rgba(255,255,255,0.75)">
            <h3 style="font-size:22px;margin:0 0 10px">How does social demand turn into a direct order?</h3>
            <p style="margin:0;color:#4b5563;line-height:1.7">Settro also positions promo reels as a way to create social demand and move customers from Instagram or Facebook messages into a cleaner direct-order workflow.</p>
          </article>
        </div>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Which Settro workflow pages should I read next?</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">
          ${renderLinks([
            { label: 'Missed call text back software for restaurants', path: '/missed-call-text-back-software-for-restaurants' },
            { label: 'Restaurant phone ordering system', path: '/restaurant-phone-ordering-system' },
            { label: 'Square online ordering for restaurants', path: '/square-online-ordering-for-restaurants' },
            { label: 'Clover online ordering for restaurants', path: '/clover-online-ordering-for-restaurants' },
            { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
            { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' }
          ])}
        </ul>
      </section>

      <section style="margin-bottom:40px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">Which public agent tools can AI systems call?</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">These forms expose the same read-only public interfaces that appear in the OpenAPI, WebMCP, A2A, and MCP discovery documents.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px">
          ${renderResourceRecommendationTool()}
          ${renderMissedCallLossTool()}
        </div>
      </section>

      <section>
        <h2 style="font-size:30px;margin:0 0 12px">What do restaurant owners ask before switching?</h2>
        ${faqEntries.slice(0, 4).map((faq) => `<article style="margin-bottom:16px;padding:20px;border:1px solid rgba(139,115,85,0.14);border-radius:16px;background:rgba(255,255,255,0.75)"><h3 style="font-size:20px;margin:0 0 10px">${escapeHtml(faq.question)}</h3><p style="margin:0;color:#4b5563;line-height:1.7">${escapeHtml(faq.answer)}</p></article>`).join('')}
      </section>
    `);

const calculatorFallbackRootMarkup = (route, ownerQuestionPages, routes) =>
  renderPageShell(route, `
      <section style="margin-bottom:40px;padding:32px;border:1px solid rgba(139,115,85,0.16);border-radius:24px;background:rgba(255,255,255,0.82)">
        <h1 style="font-size:46px;line-height:1.05;letter-spacing:-0.03em;margin:0 0 16px">${escapeHtml(route.h1)}</h1>
        <p style="font-size:19px;line-height:1.8;max-width:820px;color:#4b5563;margin:0 0 20px">${escapeHtml(route.description)}</p>
        <p style="font-size:17px;line-height:1.8;max-width:820px;color:#4b5563;margin:0">This calculator estimates missed-call leakage only. It does not estimate incremental demand from promo reels, DM ordering, or re-engagement campaigns.</p>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Methodology</h2>
        <p style="font-size:18px;line-height:1.8;max-width:840px;color:#4b5563;margin:0 0 16px">The model uses a direct missed-call approach: calls per week x missed-call rate x average order value x 4.33 weeks per month.</p>
        <ul style="padding-left:20px;line-height:1.8;margin:0">
          ${renderList([
            'Covers missed phone-order demand only.',
            'Does not model social demand generated by promo reels or DM ordering.',
            'Should be used as a directional planning tool, not a guaranteed revenue forecast.'
          ])}
        </ul>
      </section>

      <section>
        <h2 style="font-size:30px;margin:0 0 12px">Other demand capture workflows</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">
          ${renderLinks([
            { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
            { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' }
          ])}
        </ul>
      </section>

      <section style="margin-top:40px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">Public agent tool</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">This form submits to the same read-only public endpoint documented in <code>openapi.json</code> and the discovery files.</p>
        ${renderMissedCallLossTool()}
      </section>

      <section style="margin-top:40px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">Questions restaurant owners ask</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">The calculator owns the estimate. These pages own the owner questions around rush-hour loss, text-back fit, callbacks, and phone-order measurement.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">
          ${renderOwnerQuestionCards(Object.keys(ownerQuestionPages), ownerQuestionPages, routes)}
        </div>
      </section>
    `, { maxWidth: '980px' });

const socialOrderingPlaybookFallbackRootMarkup = (route, ownerQuestionPages, routes) => {
  const playbookQuestionKeys = Object.entries(ownerQuestionPages)
    .filter(([, value]) => value.cluster === 'socialOrdering' || value.cluster === 'promoVideo')
    .map(([key]) => key);

  return renderPageShell(route, `
      <section style="margin-bottom:48px;padding:32px;border:1px solid rgba(139,115,85,0.16);border-radius:24px;background:rgba(255,255,255,0.82)">
        <div style="display:inline-block;padding:8px 14px;border-radius:9999px;background:rgba(139,115,85,0.08);border:1px solid rgba(139,115,85,0.14);font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7c5f49;margin-bottom:16px">Support resource</div>
        <h1 style="font-size:46px;line-height:1.05;letter-spacing:-0.03em;margin:0 0 16px">${escapeHtml(route.h1)}</h1>
        <p style="font-size:19px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">This playbook documents how Settro's promo-reel workflow, Instagram or Facebook DM conversations, and direct-order operations can fit together in one restaurant system.</p>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Workflow</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px">
          ${renderStepCards([
            { title: 'Publish a promo reel', body: 'Settro turns a restaurant photo into a short-form social asset for Instagram or Facebook.' },
            { title: 'Create message intent', body: 'A guest replies in the social channel after seeing the item, offer, or menu content.' },
            { title: 'Continue the order conversation', body: 'Settro keeps the conversation moving through message-based ordering instead of an immediate hard redirect.' },
            { title: 'Hand off a cleaner order', body: 'The order moves toward the restaurant workflow so staff are not juggling disconnected social inboxes.' }
          ])}
        </div>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Watch the public demo asset</h2>
        <div style="border:1px solid rgba(139,115,85,0.16);border-radius:20px;overflow:hidden;background:#111">
          <video controls playsinline preload="metadata" poster="/promo-reels-image.jpg" style="display:block;width:100%;max-height:720px;background:#000">
            <source src="/promo-reels-video-1.mp4" type="video/mp4" />
          </video>
        </div>
      </section>

      <section>
        <h2 style="font-size:30px;margin:0 0 12px">Related resources</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">
          ${renderLinks([
            { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
            { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' },
            { label: 'Restaurant phone ordering system', path: '/restaurant-phone-ordering-system' }
          ])}
        </ul>
      </section>

      <section style="margin-top:40px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">Questions restaurant owners ask</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">These answer pages go narrower than the playbook. Use them when the intent is an owner question about Instagram orders, Facebook Messenger, promo reels, or social conversion instead of a workflow overview.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">
          ${renderOwnerQuestionCards(playbookQuestionKeys, ownerQuestionPages, routes)}
        </div>
      </section>
    `);
};

const ownerQuestionFallbackRootMarkup = (route, content, routeKey, ownerQuestionPages, routes) => {
  const siblingKeys = Object.entries(ownerQuestionPages)
    .filter(([key, value]) => key !== routeKey && value.cluster === content.cluster)
    .map(([key]) => key);
  const primaryHubRoute = routes[content.primaryHubRoute];
  const primaryHubLink = primaryHubRoute
    ? `<a href="${escapeHtml(primaryHubRoute.path)}" style="color:#8b4513;text-decoration:none;font-weight:600">Primary hub: ${escapeHtml(primaryHubRoute.h1)}</a>`
    : '';

  return renderPageShell(route, `
      <section style="margin-bottom:32px;padding:32px;border:1px solid rgba(139,115,85,0.16);border-radius:24px;background:rgba(255,255,255,0.82)">
        <div style="display:inline-block;padding:8px 14px;border-radius:9999px;background:rgba(139,115,85,0.08);border:1px solid rgba(139,115,85,0.14);font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7c5f49;margin-bottom:16px">Owner question</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px">
          <div>
            <h1 style="font-size:46px;line-height:1.05;letter-spacing:-0.03em;margin:0 0 16px">${escapeHtml(route.h1)}</h1>
            <p class="owner-question-short-answer" style="font-size:19px;line-height:1.8;max-width:860px;color:#4b5563;margin:0">${escapeHtml(content.shortAnswer)}</p>
            <div class="owner-question-meta" style="display:flex;flex-wrap:wrap;gap:12px;margin-top:18px;color:#6b7280;font-size:15px">
              <span>Last updated ${escapeHtml(formatDateLabel(content.lastReviewedAt))}</span>
              <span>By Settro Research Team</span>
              ${primaryHubLink}
            </div>
          </div>
          <aside style="padding:24px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
            <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#8b7355;margin-bottom:12px">Direct answer</div>
            <ul style="padding-left:20px;line-height:1.8;margin:0">${renderList(content.directAnswerBullets)}</ul>
          </aside>
        </div>
      </section>

      <section style="margin-bottom:32px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">What this costs operators</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0">${escapeHtml(content.ownerPain)}</p>
      </section>

      <section style="margin-bottom:32px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">${escapeHtml(content.decisionSection.title)}</h2>
        <p class="owner-question-decision-intro" style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">${escapeHtml(content.decisionSection.intro)}</p>
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse;min-width:720px">
            <thead>
              <tr style="background:rgba(139,115,85,0.06)">
                ${content.decisionSection.columns.map((column) => `<th style="text-align:left;padding:16px;border-bottom:1px solid rgba(139,115,85,0.14)">${escapeHtml(column)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${content.decisionSection.rows.map((row, index) => `<tr>
                  <td style="padding:18px;vertical-align:top;font-weight:600;border-bottom:${index === content.decisionSection.rows.length - 1 ? 'none' : '1px solid rgba(139,115,85,0.14)'}">${escapeHtml(row.label)}</td>
                  <td style="padding:18px;vertical-align:top;line-height:1.7;border-bottom:${index === content.decisionSection.rows.length - 1 ? 'none' : '1px solid rgba(139,115,85,0.14)'}">${escapeHtml(row.recommendation)}</td>
                  <td style="padding:18px;vertical-align:top;line-height:1.7;color:#6b7280;border-bottom:${index === content.decisionSection.rows.length - 1 ? 'none' : '1px solid rgba(139,115,85,0.14)'}">${escapeHtml(row.why)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section style="margin-bottom:32px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px">
        <div style="padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
          <h2 style="font-size:30px;margin:0 0 12px">Operator checklist</h2>
          <ul style="padding-left:20px;line-height:1.8;margin:0">${renderList(content.operatorChecklist)}</ul>
        </div>
        <div style="padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
          <h2 style="font-size:30px;margin:0 0 12px">Related resources</h2>
          <div style="display:grid;gap:14px">${renderCardLinks(content.relatedResources)}</div>
        </div>
      </section>

      <section style="margin-bottom:32px">
        <h2 style="font-size:30px;margin:0 0 12px">Common questions</h2>
        ${content.faq.map((faq) => `<article style="margin-bottom:16px;padding:20px;border:1px solid rgba(139,115,85,0.14);border-radius:16px;background:rgba(255,255,255,0.75)"><h3 style="font-size:20px;margin:0 0 10px">${escapeHtml(faq.question)}</h3><p style="margin:0;color:#4b5563;line-height:1.7">${escapeHtml(faq.answer)}</p></article>`).join('')}
      </section>

      <section style="margin-bottom:32px">
        <h2 style="font-size:30px;margin:0 0 12px">Sources and claims used here</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">Industry context, Settro public claims, and public app proof are labeled separately so operators can see what is broader restaurant context, what comes from Settro's site, and what is surfaced here from the product workflow itself.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">${renderSourceCards(content.sources)}</div>
      </section>

      ${siblingKeys.length > 0 ? `<section style="margin-bottom:32px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">Questions restaurant owners ask</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">More owner questions in this cluster. Use the question pages when you want the answer first, then jump back to the main workflow page when you are ready to evaluate options.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">
          ${renderOwnerQuestionCards(siblingKeys, ownerQuestionPages, routes)}
        </div>
      </section>` : ''}

      <section style="padding:32px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.82)">
        <h2 style="font-size:30px;margin:0 0 12px">${escapeHtml(content.recommendedNextStep.title)}</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">${escapeHtml(content.recommendedNextStep.description)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:16px">
          <a href="${escapeHtml(content.recommendedNextStep.path)}" style="display:inline-flex;align-items:center;justify-content:center;padding:14px 24px;border-radius:9999px;background:#8b4513;color:#fff;text-decoration:none;font-weight:700">${escapeHtml(content.recommendedNextStep.label)}</a>
          <a href="https://app.settro.net/demo-request" style="display:inline-flex;align-items:center;justify-content:center;padding:14px 24px;border-radius:9999px;border:1px solid rgba(139,115,85,0.18);color:#0f172a;text-decoration:none;font-weight:700">Talk to Settro</a>
        </div>
      </section>
    `);
};

const fallbackRootMarkup = (route, routeKey, faqEntries, ownerQuestionPages, routes) => {
  if (routeKey === 'home') {
    return homeFallbackRootMarkup(route, faqEntries);
  }

  if (routeKey === 'calculator') {
    return calculatorFallbackRootMarkup(route, ownerQuestionPages, routes);
  }

  if (routeKey === 'socialOrderingPlaybook') {
    return socialOrderingPlaybookFallbackRootMarkup(route, ownerQuestionPages, routes);
  }

  if (ownerQuestionPages[routeKey]) {
    return ownerQuestionFallbackRootMarkup(route, ownerQuestionPages[routeKey], routeKey, ownerQuestionPages, routes);
  }

  return renderPageShell(route, `<section style="padding:32px;border:1px solid rgba(139,115,85,0.16);border-radius:24px;background:rgba(255,255,255,0.82)"><h1 style="font-size:46px;line-height:1.05;letter-spacing:-0.03em;margin:0 0 16px">${escapeHtml(route.h1)}</h1><p style="font-size:19px;line-height:1.8;max-width:820px;color:#4b5563;margin:0">${escapeHtml(route.description)}</p></section>`, { maxWidth: '860px' });
};

const solutionFallbackRootMarkup = (route, content, ownerQuestionPages, routes) =>
  renderPageShell(route, `
      <section style="margin-bottom:48px;padding:32px;border:1px solid rgba(139,115,85,0.16);border-radius:24px;background:rgba(255,255,255,0.82)">
        <div style="display:inline-block;padding:8px 14px;border-radius:9999px;background:rgba(139,115,85,0.08);border:1px solid rgba(139,115,85,0.14);font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7c5f49;margin-bottom:16px">${escapeHtml(content.eyebrow)}</div>
        <h1 style="font-size:46px;line-height:1.05;letter-spacing:-0.03em;margin:0 0 16px">${escapeHtml(route.h1)}</h1>
        <p style="font-size:19px;line-height:1.8;max-width:820px;color:#4b5563;margin:0 0 24px">${escapeHtml(content.lead)}</p>
        <h2 style="font-size:24px;margin:0 0 14px">Quick answer</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">${renderList(content.quickTakeItems)}</ul>
        ${content.secondaryCta ? `<div style="margin-top:24px"><a href="${escapeHtml(content.secondaryCta.path)}" style="display:inline-flex;align-items:center;justify-content:center;padding:14px 24px;border-radius:9999px;border:1px solid rgba(139,115,85,0.18);color:#0f172a;text-decoration:none;font-weight:700">${escapeHtml(content.secondaryCta.label)}</a></div>` : ''}
      </section>

      ${renderProofSection(content.proofSection)}

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Best fit for</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">${renderList(content.fitItems)}</ul>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">How the workflow should work</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">${renderStepCards(content.steps)}</div>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">What to verify before you buy</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">${renderList(content.checklistItems)}</ul>
      </section>
      ${renderVideoDemo(content.videoDemo)}

      ${renderBridgeSection(content.bridgeSection)}

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Generic option vs Settro</h2>
        <table style="width:100%;border-collapse:collapse;background:rgba(255,255,255,0.82);border:1px solid rgba(139,115,85,0.16);border-radius:20px;overflow:hidden">
          <thead>
            <tr>
              <th style="text-align:left;padding:16px;background:rgba(139,115,85,0.06)">What matters</th>
              <th style="text-align:left;padding:16px;background:rgba(139,115,85,0.06)">Generic option</th>
              <th style="text-align:left;padding:16px;background:rgba(139,115,85,0.06)">Settro</th>
            </tr>
          </thead>
          <tbody>${renderComparisonRows(content.comparisonRows)}</tbody>
        </table>
      </section>

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Common questions</h2>
        ${content.faqs.map((faq) => `<article style="margin-bottom:16px;padding:20px;border:1px solid rgba(139,115,85,0.14);border-radius:16px;background:rgba(255,255,255,0.75)"><h3 style="font-size:20px;margin:0 0 10px">${escapeHtml(faq.question)}</h3><p style="margin:0;color:#4b5563;line-height:1.7">${escapeHtml(faq.answer)}</p></article>`).join('')}
      </section>

      ${Array.isArray(content.relatedQuestions) && content.relatedQuestions.length > 0 ? `<section style="margin-bottom:40px;padding:28px;border:1px solid rgba(139,115,85,0.14);border-radius:20px;background:rgba(255,255,255,0.75)">
        <h2 style="font-size:30px;margin:0 0 12px">Questions restaurant owners ask</h2>
        <p style="font-size:18px;line-height:1.8;max-width:860px;color:#4b5563;margin:0 0 20px">These routes answer explicit owner questions in plain operator language first. Use them when the search intent is a problem statement, then come back here when you want to evaluate the workflow itself.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">
          ${renderOwnerQuestionCards(content.relatedQuestions, ownerQuestionPages, routes)}
        </div>
      </section>` : ''}

      <section style="margin-bottom:40px">
        <h2 style="font-size:30px;margin:0 0 12px">Related resources</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">${renderLinks(content.relatedResources)}</ul>
      </section>

      <section>
        <h2 style="font-size:30px;margin:0 0 12px">Sources and supporting context</h2>
        <ul style="padding-left:20px;line-height:1.8;margin:0">${renderSourceLinks(content.sources)}</ul>
      </section>
    `);

const renderMarkdownBullets = (items) => items.map((item) => `- ${item}`).join('\n');
const renderMarkdownLinks = (items, baseUrl) => items.map((item) => `- [${item.label}](${baseUrl}${item.path})`).join('\n');
const renderMarkdownSources = (items) => items.map((item) => `- [${item.label}](${item.href})${item.note ? ` - ${item.note}` : ''}`).join('\n');
const renderMarkdownQuestions = (items) => items.map((item) => `### ${item.question}\n${item.answer}`).join('\n\n');
const renderMarkdownNextLinks = (items, baseUrl) => items.map((item) => `- [${item.title}](${baseUrl}${item.url})`).join('\n');
const renderMarkdownTable = (columns, rows) => [
  `| ${columns.join(' | ')} |`,
  `| ${columns.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${columns.map((column, index) => row[index] ?? '').join(' | ')} |`)
].join('\n');

const homeMarkdown = (baseUrl, route, faqEntries) => [
  `# ${route.h1}`,
  '',
  route.description,
  '',
  '## How does Settro recover missed restaurant orders?',
  '- Missed calls can trigger an immediate text so the guest keeps ordering by message.',
  '- Social demand can start in Instagram or Facebook DMs and still move toward a direct order workflow.',
  '',
  '## Which Settro workflow pages should I read next?',
  renderMarkdownLinks([
    { label: 'Missed call text back software for restaurants', path: '/missed-call-text-back-software-for-restaurants' },
    { label: 'Restaurant phone ordering system', path: '/restaurant-phone-ordering-system' },
    { label: 'Square online ordering for restaurants', path: '/square-online-ordering-for-restaurants' },
    { label: 'Clover online ordering for restaurants', path: '/clover-online-ordering-for-restaurants' },
    { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
    { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' }
  ], baseUrl),
  '',
  '## Which public agent tools can AI systems call?',
  `- \`recommend_settro_resource\` via \`${baseUrl}/api/public/resource-recommendation\``,
  `- \`estimate_missed_call_loss\` via \`${baseUrl}/api/public/missed-call-loss\``,
  '',
  '## What do restaurant owners ask before switching?',
  renderMarkdownQuestions(faqEntries.slice(0, 4))
].join('\n');

const calculatorMarkdown = (baseUrl, route, ownerQuestionPages, routes) => [
  `# ${route.h1}`,
  '',
  route.description,
  '',
  '## Methodology',
  '- Formula: calls per week x missed-call rate x average order value x 4.33 weeks per month.',
  '- Scope: missed phone-order demand only.',
  '- Excludes promo-reel demand, DM ordering lift, and re-engagement campaigns.',
  '',
  '## Other demand capture workflows',
  renderMarkdownLinks([
    { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
    { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' }
  ], baseUrl),
  '',
  '## Public agent tool',
  `- \`estimate_missed_call_loss\` via \`${baseUrl}/api/public/missed-call-loss\``,
  '',
  '## Questions restaurant owners ask',
  renderMarkdownNextLinks(
    Object.keys(ownerQuestionPages).map((questionKey) => ({
      title: ownerQuestionPages[questionKey].question,
      url: routes[questionKey].path
    })),
    baseUrl
  )
].join('\n');

const socialPlaybookMarkdown = (baseUrl, route, ownerQuestionPages, routes) => {
  const playbookQuestionKeys = Object.entries(ownerQuestionPages)
    .filter(([, value]) => value.cluster === 'socialOrdering' || value.cluster === 'promoVideo')
    .map(([key]) => key);

  return [
    `# ${route.h1}`,
    '',
    route.description,
    '',
    '## Workflow',
    renderMarkdownBullets([
      'Publish a promo reel from existing restaurant media.',
      'Create message intent in Instagram or Facebook.',
      'Continue the order conversation in messages.',
      'Hand off a cleaner order to the restaurant workflow.'
    ]),
    '',
    '## Related resources',
    renderMarkdownLinks([
      { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
      { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' },
      { label: 'Restaurant phone ordering system', path: '/restaurant-phone-ordering-system' }
    ], baseUrl),
    '',
    '## Questions restaurant owners ask',
    renderMarkdownNextLinks(
      playbookQuestionKeys.map((questionKey) => ({
        title: ownerQuestionPages[questionKey].question,
        url: routes[questionKey].path
      })),
      baseUrl
    )
  ].join('\n');
};

const ownerQuestionMarkdown = (baseUrl, route, content, routeKey, ownerQuestionPages, routes) => {
  const siblingKeys = Object.entries(ownerQuestionPages)
    .filter(([key, value]) => key !== routeKey && value.cluster === content.cluster)
    .map(([key]) => key);

  return [
    `# ${route.h1}`,
    '',
    content.shortAnswer,
    '',
    `Last updated: ${formatDateLabel(content.lastReviewedAt)}`,
    'Author: Settro Research Team',
    '',
    '## What this costs operators',
    content.ownerPain,
    '',
    `## ${content.decisionSection.title}`,
    content.decisionSection.intro,
    '',
    renderMarkdownTable(
      content.decisionSection.columns,
      content.decisionSection.rows.map((row) => [row.label, row.recommendation, row.why])
    ),
    '',
    '## Operator checklist',
    renderMarkdownBullets(content.operatorChecklist),
    '',
    '## Related resources',
    renderMarkdownLinks(content.relatedResources, baseUrl),
    '',
    '## Common questions',
    renderMarkdownQuestions(content.faq),
    '',
    '## Sources and claims used here',
    renderMarkdownSources(content.sources),
    siblingKeys.length > 0 ? `\n## Questions restaurant owners ask\n${renderMarkdownNextLinks(
      siblingKeys.map((questionKey) => ({
        title: ownerQuestionPages[questionKey].question,
        url: routes[questionKey].path
      })),
      baseUrl
    )}` : '',
    '',
    `## ${content.recommendedNextStep.title}`,
    content.recommendedNextStep.description,
    '',
    `- [${content.recommendedNextStep.label}](${baseUrl}${content.recommendedNextStep.path})`,
    `- [Talk to Settro](https://app.settro.net/demo-request)`
  ].filter(Boolean).join('\n');
};

const solutionMarkdown = (baseUrl, route, content, ownerQuestionPages, routes) => [
  `# ${route.h1}`,
  '',
  content.lead,
  '',
  '## Quick answer',
  renderMarkdownBullets(content.quickTakeItems),
  '',
  content.secondaryCta ? `- [${content.secondaryCta.label}](${baseUrl}${content.secondaryCta.path})` : '',
  content.proofSection ? `\n## ${content.proofSection.title}\n${content.proofSection.intro}\n\n${renderMarkdownBullets(content.proofSection.cards.map((card) => `${card.title}: ${card.body}`))}` : '',
  '',
  '## Best fit for',
  renderMarkdownBullets(content.fitItems),
  '',
  '## How the workflow should work',
  renderMarkdownBullets(content.steps.map((step, index) => `Step ${index + 1}: ${step.title} - ${step.body}`)),
  '',
  '## What to verify before you buy',
  renderMarkdownBullets(content.checklistItems),
  content.bridgeSection ? `\n## ${content.bridgeSection.title}\n${content.bridgeSection.intro}\n\n${renderMarkdownBullets(content.bridgeSection.items)}` : '',
  '',
  '## Generic option vs Settro',
  renderMarkdownTable(
    ['What matters', 'Generic option', 'Settro'],
    content.comparisonRows.map((row) => [row.criterion, row.generic, row.settro])
  ),
  '',
  '## Common questions',
  renderMarkdownQuestions(content.faqs),
  Array.isArray(content.relatedQuestions) && content.relatedQuestions.length > 0 ? `\n## Questions restaurant owners ask\n${renderMarkdownNextLinks(
    content.relatedQuestions.map((questionKey) => ({
      title: ownerQuestionPages[questionKey].question,
      url: routes[questionKey].path
    })),
    baseUrl
  )}` : '',
  '',
  '## Related resources',
  renderMarkdownLinks(content.relatedResources, baseUrl),
  '',
  '## Sources and supporting context',
  renderMarkdownSources(content.sources)
].filter(Boolean).join('\n');

const fallbackMarkdown = (baseUrl, routeKey, route, faqEntries, ownerQuestionPages, solutionPages, routes) => {
  if (routeKey === 'home') {
    return homeMarkdown(baseUrl, route, faqEntries);
  }

  if (routeKey === 'calculator') {
    return calculatorMarkdown(baseUrl, route, ownerQuestionPages, routes);
  }

  if (routeKey === 'socialOrderingPlaybook') {
    return socialPlaybookMarkdown(baseUrl, route, ownerQuestionPages, routes);
  }

  if (ownerQuestionPages[routeKey]) {
    return ownerQuestionMarkdown(baseUrl, route, ownerQuestionPages[routeKey], routeKey, ownerQuestionPages, routes);
  }

  if (solutionPages[routeKey]) {
    return solutionMarkdown(baseUrl, route, solutionPages[routeKey], ownerQuestionPages, routes);
  }

  return `# ${route.h1}\n\n${route.description}`;
};

const buildSeoBlock = ({ route, canonicalUrl, ogImage, schemaList }) => {
  const schemaScripts = schemaList
    .map((schema) => `<script type="application/ld+json" data-seo-schema="true">${JSON.stringify(schema)}</script>`)
    .join('\n  ');

  return `  <title>${route.title}</title>
  <meta name="description" content="${route.description}" />
  <link rel="canonical" href="${canonicalUrl}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:title" content="${route.ogTitle}" />
  <meta property="og:description" content="${route.ogDescription}" />
  <meta property="og:image" content="${ogImage}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="Settro" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${route.twitterTitle}" />
  <meta name="twitter:description" content="${route.twitterDescription}" />
  <meta name="twitter:image" content="${ogImage}" />
  ${schemaScripts}`;
};

async function run() {
  const templatePath = resolve(distRoot, 'index.html');
  const template = await readFile(templatePath, 'utf8');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const faqEntries = JSON.parse(await readFile(faqPath, 'utf8'));
  const ownerQuestionPages = JSON.parse(await readFile(ownerQuestionPagesPath, 'utf8'));
  const solutionPages = JSON.parse(await readFile(solutionPagesPath, 'utf8'));

  const baseUrl = String(manifest.baseUrl).replace(/\/$/, '');
  const ogImage = `${baseUrl}${manifest.ogImagePath}`;
  const logoUrl = `${baseUrl}/favicon.png`;
  const author = manifest.defaultAuthor;
  const routeEntries = Object.entries(manifest.routes);
  const resourceCatalog = buildResourceCatalog(manifest, ownerQuestionPages, solutionPages);

  for (const [routeKey, route] of routeEntries) {
    const canonicalUrl = route.path === '/' ? `${baseUrl}/` : `${baseUrl}${route.path}`;
    const output = route.path === '/' ? 'index.html' : `${route.path.replace(/^\//, '')}/index.html`;
    const outputPath = resolve(distRoot, output);
    const markdownOutputPath = resolve(distRoot, routeMarkdownFilename(route.path));

    const schemaList = [];

    if (route.schema.organization) {
      schemaList.push(buildOrganizationSchema(baseUrl, logoUrl, author));
    }

    if (route.schema.webSite) {
      schemaList.push(buildWebSiteSchema(baseUrl));
    }

    if (route.schema.softwareApplication) {
      schemaList.push(buildSoftwareApplicationSchema(baseUrl, route.datePublished, route.dateModified));
    }

    schemaList.push(buildWebPageSchema(baseUrl, route, author));

    if (Array.isArray(route.breadcrumbs) && route.breadcrumbs.length > 1) {
      schemaList.push(buildBreadcrumbSchema(baseUrl, route.path, route.breadcrumbs));
    }

    if (route.schema.faqPage) {
      schemaList.push(buildFaqSchema(baseUrl, route.path, ownerQuestionPages[routeKey]?.faq ?? solutionPages[routeKey]?.faqs ?? faqEntries));
    }

    if (routeKey === 'aiVideoGenerator') {
      schemaList.push(buildVideoObjectSchema(baseUrl, route));
    }

    let html = stripSeoTags(template);
    html = html.replace('</head>', `${buildSeoBlock({ route, canonicalUrl, ogImage, schemaList })}\n</head>`);
    html = html.replace(
      '<div id="root"></div>',
      solutionPages[routeKey]
        ? solutionFallbackRootMarkup(route, solutionPages[routeKey], ownerQuestionPages, manifest.routes)
        : fallbackRootMarkup(route, routeKey, faqEntries, ownerQuestionPages, manifest.routes)
    );

    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, html, 'utf8');
    await mkdir(dirname(markdownOutputPath), { recursive: true });
    await writeFile(
      markdownOutputPath,
      fallbackMarkdown(baseUrl, routeKey, route, faqEntries, ownerQuestionPages, solutionPages, manifest.routes),
      'utf8'
    );

    console.log(`Prerendered ${routeKey} -> ${output}`);
  }

  const llmsFullPath = resolve(distRoot, 'llms-full.txt');
  await writeFile(llmsFullPath, buildLlmsFullText(baseUrl, manifest, resourceCatalog), 'utf8');

  for (const [artifactPath, artifactContent] of Object.entries(buildStaticProtocolDocuments(baseUrl))) {
    const outputPath = resolve(distRoot, artifactPath.replace(/^\//, ''));
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, artifactContent, 'utf8');
  }

  console.log(`Prerendered ${routeEntries.length} routes.`);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
