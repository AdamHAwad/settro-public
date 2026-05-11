import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const manifestPath = resolve('src/seo/seoManifest.json');
const ownerQuestionPagesPath = resolve('src/content/ownerQuestionPages.json');
const solutionPagesPath = resolve('src/content/solutionPages.json');
const distRoot = resolve('dist');
const ogImageType = 'image/png';
const ogImageWidth = '1200';
const ogImageHeight = '630';
const organizationId = 'https://settro.net/#organization';
const websiteId = 'https://settro.net/#website';
const softwareApplicationId = 'https://settro.net/#software-application';

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function routeOutputPath(routePath) {
  return routePath === '/' ? 'index.html' : `${routePath.replace(/^\//, '')}/index.html`;
}

function routeMarkdownPath(routePath) {
  return routePath === '/' ? 'index.md' : `${routePath.replace(/^\//, '')}/index.md`;
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

function expectedSchemaTypes(route) {
  const types = ['WebPage'];

  if (route.schema.organization) types.push('Organization');
  if (route.schema.webSite) types.push('WebSite');
  if (route.schema.softwareApplication) types.push('SoftwareApplication');
  if (route.schema.faqPage) types.push('FAQPage');
  if (Array.isArray(route.breadcrumbs) && route.breadcrumbs.length > 1) types.push('BreadcrumbList');

  return types;
}

function countMatches(text, pattern) {
  const matches = text.match(pattern);
  return matches ? matches.length : 0;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function verifyRoute(baseUrl, ogImagePath, routeKey, route) {
  const outputPath = resolve(distRoot, routeOutputPath(route.path));
  const html = await readFile(outputPath, 'utf8');
  const canonicalUrl = route.path === '/' ? `${baseUrl}/` : `${baseUrl}${route.path}`;
  const ogImageUrl = `${baseUrl}${ogImagePath}`;
  const expectedSchemaCount = expectedSchemaTypes(route).length + (routeKey === 'aiVideoGenerator' ? 1 : 0);
  const totalSchemaScriptCount = countMatches(html, /<script\s+type=["']application\/ld\+json["'][^>]*>/gi);
  const managedSchemaScriptCount = countMatches(html, /<script\s+type=["']application\/ld\+json["'][^>]*data-seo-schema=["']true["'][^>]*>/gi);

  assert(html.includes(`<title>${route.title}</title>`), `[${routeKey}] Missing or incorrect title`);
  assert(html.includes(`<meta name="description" content="${route.description}" />`), `[${routeKey}] Missing or incorrect meta description`);
  assert(html.includes(`<link rel="canonical" href="${canonicalUrl}" />`), `[${routeKey}] Missing or incorrect canonical URL`);
  assert(html.includes(`<meta property="og:title" content="${route.ogTitle}" />`), `[${routeKey}] Missing or incorrect OG title`);
  assert(html.includes(`<meta property="og:image" content="${ogImageUrl}" />`), `[${routeKey}] Missing or incorrect OG image URL`);
  assert(html.includes(`<meta property="og:image:type" content="${ogImageType}" />`), `[${routeKey}] Missing OG image type`);
  assert(html.includes(`<meta property="og:image:width" content="${ogImageWidth}" />`), `[${routeKey}] Missing OG image width`);
  assert(html.includes(`<meta property="og:image:height" content="${ogImageHeight}" />`), `[${routeKey}] Missing OG image height`);
  assert(html.includes(`<meta name="twitter:title" content="${route.twitterTitle}" />`), `[${routeKey}] Missing or incorrect Twitter title`);
  assert(html.includes(`<meta name="twitter:image" content="${ogImageUrl}" />`), `[${routeKey}] Missing or incorrect Twitter image URL`);
  assert(totalSchemaScriptCount === expectedSchemaCount, `[${routeKey}] Unexpected JSON-LD schema script count`);
  assert(managedSchemaScriptCount === expectedSchemaCount, `[${routeKey}] JSON-LD schema scripts must be marked as managed for hydration dedupe`);

  for (const schemaType of expectedSchemaTypes(route)) {
    assert(
      html.includes(`"@type":"${schemaType}"`),
      `[${routeKey}] Missing expected schema type: ${schemaType}`
    );
  }
}

async function verifySemanticShell(manifest) {
  for (const [routeKey, route] of Object.entries(manifest.routes)) {
    const html = await readFile(resolve(distRoot, routeOutputPath(route.path)), 'utf8');

    assert(html.includes('<header'), `[${routeKey}] Missing semantic header`);
    assert(html.includes('<nav aria-label="Primary"'), `[${routeKey}] Missing primary nav landmark`);
    assert(html.includes('<main'), `[${routeKey}] Missing semantic main landmark`);
    assert(html.includes('<footer'), `[${routeKey}] Missing semantic footer landmark`);
  }

  const homeHtml = await readFile(resolve(distRoot, 'index.html'), 'utf8');

  assert(homeHtml.includes('How does Settro recover missed restaurant orders?'), '[home] Missing question-based H2 for missed-call workflow');
  assert(homeHtml.includes('How does social demand turn into a direct order?'), '[home] Missing question-based H3 for social workflow');
  assert(homeHtml.includes('Which Settro workflow pages should I read next?'), '[home] Missing question-based workflow heading');
  assert(homeHtml.includes('What do restaurant owners ask before switching?'), '[home] Missing question-based FAQ heading');
  assert(homeHtml.includes('toolname="recommend_settro_resource"'), '[home] Missing declarative WebMCP recommendation form');
  assert(homeHtml.includes('toolname="estimate_missed_call_loss"'), '[home] Missing declarative WebMCP calculator form');
}

async function verifySchemaGraph(manifest) {
  for (const [routeKey, route] of Object.entries(manifest.routes)) {
    const html = await readFile(resolve(distRoot, routeOutputPath(route.path)), 'utf8');
    const pageUrl = route.path === '/' ? 'https://settro.net/' : `https://settro.net${route.path}`;

    assert(html.includes(`"@id":"${pageUrl}#webpage"`), `[${routeKey}] Missing webpage @id`);
    assert(html.includes(`"@id":"${websiteId}"`), `[${routeKey}] Missing website @id reference`);
    assert(html.includes(`"@id":"${organizationId}"`), `[${routeKey}] Missing organization @id reference`);

    if (route.schema.softwareApplication) {
      assert(html.includes(`"@id":"${softwareApplicationId}"`), `[${routeKey}] Missing software application @id`);
    }

    if (route.schema.faqPage) {
      assert(html.includes(`"@id":"${pageUrl}#faq"`), `[${routeKey}] Missing FAQPage @id`);
    }

    if (Array.isArray(route.breadcrumbs) && route.breadcrumbs.length > 1) {
      assert(html.includes(`"@id":"${pageUrl}#breadcrumb"`), `[${routeKey}] Missing breadcrumb @id`);
    }
  }
}

async function verifyOwnerQuestionPages(manifest, ownerQuestionPages) {
  for (const [routeKey, content] of Object.entries(ownerQuestionPages)) {
    const route = manifest.routes[routeKey];
    const outputPath = resolve(distRoot, routeOutputPath(route.path));
    const html = await readFile(outputPath, 'utf8');
    const h1Pattern = new RegExp(`<h1[^>]*>\\s*${escapeRegExp(route.h1)}\\s*<\\/h1>`);
    const siblingPaths = Object.entries(ownerQuestionPages)
      .filter(([key, value]) => key !== routeKey && value.cluster === content.cluster)
      .map(([key]) => manifest.routes[key].path);
    const primaryHubPath = manifest.routes[content.primaryHubRoute].path;

    assert(h1Pattern.test(html), `[${routeKey}] Missing exact owner-question H1`);
    assert(html.includes(content.shortAnswer), `[${routeKey}] Missing direct-answer paragraph`);
    assert(html.indexOf(content.shortAnswer) < html.indexOf(content.decisionSection.title), `[${routeKey}] Direct answer must appear before later sections`);
    assert(html.includes(content.decisionSection.title), `[${routeKey}] Missing decision section`);
    assert(html.includes('Operator checklist'), `[${routeKey}] Missing operator checklist block`);
    assert(html.includes('Last updated'), `[${routeKey}] Missing visible freshness block`);
    assert(html.includes('Settro Research Team'), `[${routeKey}] Missing visible author attribution`);
    assert(html.includes(`href="${primaryHubPath}"`), `[${routeKey}] Missing primary hub link`);
    assert(html.includes(`href="${content.recommendedNextStep.path}"`), `[${routeKey}] Missing internal next-step link`);

    for (const siblingPath of siblingPaths) {
      assert(html.includes(`href="${siblingPath}"`), `[${routeKey}] Missing sibling question link: ${siblingPath}`);
    }
  }
}

async function verifyQuestionClusterLinks(manifest, ownerQuestionPages, solutionPages) {
  const phoneQuestionPaths = Object.entries(ownerQuestionPages)
    .filter(([, value]) => value.cluster === 'phoneSms')
    .map(([key]) => manifest.routes[key].path);

  for (const routeKey of ['calculator']) {
    const route = manifest.routes[routeKey];
    const html = await readFile(resolve(distRoot, routeOutputPath(route.path)), 'utf8');

    assert(html.includes('Questions restaurant owners ask'), `[${routeKey}] Missing owner-question cluster heading`);

    for (const path of phoneQuestionPaths) {
      assert(html.includes(`href="${path}"`), `[${routeKey}] Missing owner-question link: ${path}`);
    }
  }

  for (const [routeKey, content] of Object.entries(solutionPages)) {
    if (!Array.isArray(content.relatedQuestions) || content.relatedQuestions.length === 0) {
      continue;
    }

    const route = manifest.routes[routeKey];
    const html = await readFile(resolve(distRoot, routeOutputPath(route.path)), 'utf8');

    assert(html.includes('Questions restaurant owners ask'), `[${routeKey}] Missing owner-question cluster heading`);

    for (const questionKey of content.relatedQuestions) {
      const questionPath = manifest.routes[questionKey].path;
      assert(html.includes(`href="${questionPath}"`), `[${routeKey}] Missing owner-question link: ${questionPath}`);
    }
  }

  const playbookHtml = await readFile(resolve(distRoot, routeOutputPath(manifest.routes.socialOrderingPlaybook.path)), 'utf8');
  const playbookQuestionPaths = Object.entries(ownerQuestionPages)
    .filter(([, value]) => value.cluster === 'socialOrdering' || value.cluster === 'promoVideo')
    .map(([key]) => manifest.routes[key].path);

  assert(playbookHtml.includes('Questions restaurant owners ask'), '[socialOrderingPlaybook] Missing owner-question cluster heading');

  for (const path of playbookQuestionPaths) {
    assert(playbookHtml.includes(`href="${path}"`), `[socialOrderingPlaybook] Missing owner-question link: ${path}`);
  }
}

async function verifyProofSections(manifest, solutionPages) {
  for (const [routeKey, content] of Object.entries(solutionPages)) {
    if (!content.proofSection) {
      continue;
    }

    const route = manifest.routes[routeKey];
    const html = await readFile(resolve(distRoot, routeOutputPath(route.path)), 'utf8');

    assert(html.includes(escapeHtml(content.proofSection.title)), `[${routeKey}] Missing proof section title`);

    for (const card of content.proofSection.cards) {
      assert(html.includes(escapeHtml(card.title)), `[${routeKey}] Missing proof card title: ${card.title}`);
    }

    for (const screenshot of content.proofSection.screenshots ?? []) {
      assert(html.includes(`src="${screenshot.src}"`), `[${routeKey}] Missing proof screenshot: ${screenshot.src}`);
      assert(
        html.includes(escapeHtml(screenshot.caption)),
        `[${routeKey}] Missing proof screenshot caption: ${screenshot.caption}`,
      );
    }
  }
}

async function verifySitemapAndLlms(manifest) {
  const sitemap = await readFile(resolve(distRoot, 'sitemap.xml'), 'utf8');
  const llms = await readFile(resolve(distRoot, 'llms.txt'), 'utf8');
  const llmsFull = await readFile(resolve(distRoot, 'llms-full.txt'), 'utf8');
  const routePaths = Object.values(manifest.routes).map((route) => route.path);

  for (const path of routePaths) {
    assert(sitemap.includes(`https://settro.net${path}`), `[sitemap] Missing route ${path}`);
    assert(llms.includes(`https://settro.net${path}`), `[llms.txt] Missing route ${path}`);
    assert(llmsFull.includes(`https://settro.net${path}`), `[llms-full.txt] Missing route ${path}`);
  }
}

async function verifyMarkdownOutputs(manifest) {
  for (const [routeKey, route] of Object.entries(manifest.routes)) {
    const markdown = await readFile(resolve(distRoot, routeMarkdownPath(route.path)), 'utf8');

    assert(markdown.startsWith('# '), `[${routeKey}] Markdown output must start with an H1`);
    assert(markdown.includes(route.h1), `[${routeKey}] Markdown output missing H1`);
  }
}

async function verifyProtocolArtifacts() {
  const artifactPaths = [
    '.well-known/webmcp.json',
    '.well-known/agent.json',
    '.well-known/agent-card.json',
    '.well-known/agents.json',
    '.well-known/mcp.json',
    '.well-known/mcp/server-card.json',
    'openapi.json'
  ];

  for (const artifactPath of artifactPaths) {
    await access(resolve(distRoot, artifactPath));
  }

  const webmcp = await readJson(resolve(distRoot, '.well-known/webmcp.json'));
  const agentCard = await readJson(resolve(distRoot, '.well-known/agent.json'));
  const agentsDirectory = await readJson(resolve(distRoot, '.well-known/agents.json'));
  const mcpServerCard = await readJson(resolve(distRoot, '.well-known/mcp.json'));
  const openApi = await readJson(resolve(distRoot, 'openapi.json'));

  assert(webmcp.tools.some((tool) => tool.name === 'recommend_settro_resource'), '[webmcp.json] Missing recommend_settro_resource tool');
  assert(webmcp.tools.some((tool) => tool.name === 'estimate_missed_call_loss'), '[webmcp.json] Missing estimate_missed_call_loss tool');
  assert(agentCard.skills.some((skill) => skill.id === 'recommend_settro_resource'), '[agent.json] Missing recommendation skill');
  assert(agentCard.skills.some((skill) => skill.id === 'estimate_missed_call_loss'), '[agent.json] Missing calculator skill');
  assert(Array.isArray(agentsDirectory.agents) && agentsDirectory.agents.length > 0, '[agents.json] Missing public agent listing');
  assert(mcpServerCard.transport?.endpoint === 'https://settro.net/mcp', '[mcp.json] Unexpected MCP transport endpoint');
  assert(openApi.paths['/api/public/resource-recommendation'], '[openapi.json] Missing resource recommendation path');
  assert(openApi.paths['/api/public/missed-call-loss'], '[openapi.json] Missing missed-call-loss path');
}

async function run() {
  const manifest = await readJson(manifestPath);
  const ownerQuestionPages = await readJson(ownerQuestionPagesPath);
  const solutionPages = await readJson(solutionPagesPath);
  const baseUrl = String(manifest.baseUrl).replace(/\/$/, '');
  const ogImagePath = String(manifest.ogImagePath);
  const ogImageOutputPath = resolve(distRoot, ogImagePath.replace(/^\//, ''));
  const routes = Object.entries(manifest.routes);

  assert(ogImagePath.endsWith('.png'), 'OG image path must target a PNG asset');
  await access(ogImageOutputPath);

  for (const [routeKey, route] of routes) {
    await verifyRoute(baseUrl, ogImagePath, routeKey, route);
  }

  await verifySemanticShell(manifest);
  await verifySchemaGraph(manifest);
  await verifyOwnerQuestionPages(manifest, ownerQuestionPages);
  await verifyQuestionClusterLinks(manifest, ownerQuestionPages, solutionPages);
  await verifyProofSections(manifest, solutionPages);
  await verifySitemapAndLlms(manifest);
  await verifyMarkdownOutputs(manifest);
  await verifyProtocolArtifacts();

  console.log(`SEO verification passed for ${routes.length} routes.`);
}

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
