import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Website generator app base URL resolution', () => {
  it('includes Railway web service URL as fallback candidate in shared resolver', async () => {
    const content = await readFile('agency/src/public-app-url.js', 'utf-8');

    assert.ok(
      content.includes('RAILWAY_SERVICE__SETTRO_WEB_URL'),
      'shared public app URL resolver should use Railway web service env as fallback candidate',
    );
  });

  it('uses app-hosted contact return URL when no custom domain exists', async () => {
    const content = await readFile('agency/src/website-generator.js', 'utf-8');

    assert.ok(
      content.includes(": `${appBaseUrl}/r/${slug}/contact`;"),
      'website generator should default contact return URL to app-hosted /r/:slug/contact',
    );
  });
});
