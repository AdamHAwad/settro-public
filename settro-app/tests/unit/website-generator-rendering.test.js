import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('website generator rendering pipeline', () => {
  it('uses shared template renderer with unresolved token guardrails', async () => {
    const content = await readFile('agency/src/website-generator.js', 'utf-8');

    assert.ok(
      content.includes("import { renderTemplate, findUnresolvedTemplateTokens }"),
      'website generator should use shared template renderer',
    );
    assert.ok(
      content.includes('renderTemplateWithDiagnostics'),
      'website generator should use a diagnostic rendering wrapper',
    );
    assert.ok(
      content.includes('template_render_unresolved_tokens'),
      'website generator should emit unresolved token diagnostics',
    );
    assert.ok(
      content.includes('template_render_failed'),
      'website generator should emit explicit render failure logs',
    );
  });
});
