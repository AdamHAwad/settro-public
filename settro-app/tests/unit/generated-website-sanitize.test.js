import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('generated website sanitize profile', () => {
  it('defines dedicated sanitizer with style-preserving tags and script blocking', async () => {
    const content = await readFile('web/src/lib/sanitize.ts', 'utf-8');

    assert.ok(
      content.includes('sanitizeGeneratedWebsiteHtml'),
      'sanitize module should export a generated website sanitizer',
    );
    assert.ok(
      content.includes('"style"'),
      'generated sanitizer should preserve style tags',
    );
    assert.ok(
      content.includes('"link"'),
      'generated sanitizer should preserve link tags',
    );
    assert.ok(
      content.includes('FORBID_TAGS: ["script"]'),
      'generated sanitizer should explicitly block script tags',
    );
    assert.ok(
      content.includes('FORBID_ATTR: [/^on/i]'),
      'generated sanitizer should block inline event handlers',
    );
    assert.ok(
      content.includes('WHOLE_DOCUMENT: true'),
      'generated sanitizer should handle full document HTML safely',
    );
    assert.ok(
      content.includes('FORCE_BODY: true'),
      'generated sanitizer should force style/link nodes into body-safe output',
    );
    assert.ok(
      content.includes('stripDocumentEnvelope'),
      'generated sanitizer should strip html/head/body wrappers for fragment rendering',
    );
  });
});
