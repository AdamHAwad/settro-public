import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const manifestPath = resolve('src/seo/seoManifest.json');
const sitemapPath = resolve('public/sitemap.xml');

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function run() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const baseUrl = String(manifest.baseUrl).replace(/\/$/, '');
  const routes = Object.values(manifest.routes);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes.map((route) => {
    const loc = route.path === '/' ? `${baseUrl}/` : `${baseUrl}${route.path}`;
    return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(route.dateModified)}</lastmod>\n  </url>`;
  }).join('\n')}\n</urlset>\n`;

  await writeFile(sitemapPath, xml, 'utf8');
  console.log(`Generated sitemap for ${routes.length} routes.`);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
