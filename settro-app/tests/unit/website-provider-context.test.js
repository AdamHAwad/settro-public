import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('website provider context registry', () => {
  it('declares toast aliases as deprecated and guarded', async () => {
    const content = await readFile('agency/src/website-context-providers/index.js', 'utf-8');
    assert.ok(
      content.includes("const DEPRECATED_PROVIDER_ALIASES = new Set(['toast', 'toasttab'])"),
      'provider registry should explicitly mark toast aliases as deprecated',
    );
    assert.ok(
      content.includes('throw new Error(`Unsupported deprecated website provider: ${normalized}`)'),
      'provider registry should throw when deprecated providers are selected',
    );
  });

  it('registers square/clover/default providers', async () => {
    const content = await readFile('agency/src/website-context-providers/index.js', 'utf-8');
    assert.ok(content.includes('square: new MenuCacheProvider(\'square\')'));
    assert.ok(content.includes('clover: new MenuCacheProvider(\'clover\')'));
    assert.ok(content.includes('default: DEFAULT_PROVIDER'));
  });
});
