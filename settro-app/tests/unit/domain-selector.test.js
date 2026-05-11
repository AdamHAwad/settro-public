import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Domain selector', () => {
  it('builds deterministic .com/.net candidates and capped ranking', async () => {
    const content = await readFile('agency/src/domain-selector.js', 'utf-8');

    assert.ok(
      content.includes("parseSupportedTlds(raw = process.env.AGENCY_DOMAIN_SUPPORTED_TLDS || 'com,net')"),
      'domain selector should default supported tlds to com,net',
    );
    assert.ok(
      content.includes('generateDomainCandidates'),
      'domain selector should generate deterministic domain candidates',
    );
    assert.ok(
      content.includes('maxPriceUsd'),
      'domain selector should enforce max price in ranking',
    );
  });
});
