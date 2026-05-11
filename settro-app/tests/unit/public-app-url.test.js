import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  PUBLIC_APP_BASE_URLS,
  resolvePublicAppBaseUrlDetailed,
} from '../../agency/src/public-app-url.js';

describe('Public app URL resolver', () => {
  it('uses non-production default when environment is staging and no public URL env is set', () => {
    const resolved = resolvePublicAppBaseUrlDetailed({
      RAILWAY_ENVIRONMENT: 'staging',
    });

    assert.equal(resolved.url, PUBLIC_APP_BASE_URLS.nonProduction);
    assert.equal(resolved.source, 'default');
    assert.equal(resolved.nonProduction, true);
  });

  it('uses production default when environment is production and no public URL env is set', () => {
    const resolved = resolvePublicAppBaseUrlDetailed({
      RAILWAY_ENVIRONMENT: 'production',
    });

    assert.equal(resolved.url, PUBLIC_APP_BASE_URLS.production);
    assert.equal(resolved.source, 'default');
    assert.equal(resolved.nonProduction, false);
  });

  it('guards non-production from silently using production app host', () => {
    const resolved = resolvePublicAppBaseUrlDetailed({
      RAILWAY_ENVIRONMENT: 'staging',
      APP_BASE_URL: 'https://app.settro.net',
    });

    assert.equal(resolved.url, PUBLIC_APP_BASE_URLS.nonProduction);
    assert.equal(resolved.source, 'non_production_guard');
    assert.equal(resolved.selectedSource, 'APP_BASE_URL');
    assert.equal(resolved.overridden, true);
  });

  it('prefers explicit staging app URL when configured', () => {
    const resolved = resolvePublicAppBaseUrlDetailed({
      RAILWAY_ENVIRONMENT: 'staging',
      NEXT_PUBLIC_APP_URL: 'https://devapp.settro.net',
      APP_BASE_URL: 'https://app.settro.net',
    });

    assert.equal(resolved.url, 'https://devapp.settro.net');
    assert.equal(resolved.source, 'NEXT_PUBLIC_APP_URL');
    assert.equal(resolved.overridden, false);
  });

  it('ignores localhost values and uses the next valid candidate', () => {
    const resolved = resolvePublicAppBaseUrlDetailed({
      RAILWAY_ENVIRONMENT: 'staging',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3001',
      RAILWAY_SERVICE__SETTRO_WEB_URL: 'devapp.settro.net',
    });

    assert.equal(resolved.url, 'https://devapp.settro.net');
    assert.equal(resolved.source, 'RAILWAY_SERVICE__SETTRO_WEB_URL');
  });
});
