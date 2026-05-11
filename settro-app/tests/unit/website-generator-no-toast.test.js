import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('website generation toast deprecation guard', () => {
  it('does not reference toast provider selection in active generator or onboarding queue route', async () => {
    const [generator, onboarding] = await Promise.all([
      readFile('agency/src/website-generator.js', 'utf-8'),
      readFile('src/routes/onboarding.js', 'utf-8'),
    ]);

    assert.ok(
      !/\btoast(tab)?\b/i.test(generator),
      'agency website generator should not directly reference toast providers',
    );
    assert.ok(
      !/\btoast(tab)?\b/i.test(onboarding),
      'onboarding queue route should not reference toast providers',
    );
  });
});
