import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Website Generator Schema Compatibility', () => {
  it('guards optional a2p_brand_type persistence behind column detection', async () => {
    const content = await readFile('agency/src/website-generator.js', 'utf-8');

    assert.ok(
      content.includes('information_schema.columns'),
      'website generator should detect schema capabilities via information_schema.columns',
    );
    assert.ok(
      content.includes("hasRestaurantsColumn('a2p_brand_type')"),
      'website generator should branch on a2p_brand_type column presence',
    );
    assert.ok(
      content.includes('website_generator_schema_compat_mode'),
      'website generator should log when running in compatibility mode',
    );
    assert.ok(
      content.includes('a2p_compliance_snapshot = $11::jsonb'),
      'fallback update should persist compliance snapshot without a2p_brand_type',
    );
  });
});
