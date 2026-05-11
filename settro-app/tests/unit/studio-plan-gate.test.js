import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Studio Plan Gate Contract', () => {
  it('defines checkStudioAccess in web plan gate helper', async () => {
    const fs = await import('fs/promises');
    const content = await fs.readFile('web/src/lib/plan-gate.ts', 'utf-8');

    assert.ok(
      content.includes('export async function checkStudioAccess'),
      'checkStudioAccess should exist'
    );

    assert.ok(content.includes('STUDIO_WEEKLY_CAP_MINIMAL'), 'Should read minimal weekly cap env');
    assert.ok(content.includes('STUDIO_WEEKLY_CAP_GROWTH'), 'Should read growth weekly cap env');
    assert.ok(content.includes('STUDIO_WEEKLY_CAP_SCALE'), 'Should read scale weekly cap env');

    assert.ok(
      content.includes('"submitted"') &&
        content.includes('"processing"') &&
        content.includes('"succeeded"'),
      'Should count chargeable generation states'
    );
  });
});
