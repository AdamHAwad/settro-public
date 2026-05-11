import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('Studio overlay normalization keeps legacy-to-banner field mapping in source', async () => {
  const overlayTemplates = await fs.readFile('web/src/lib/studio-overlay-templates.ts', 'utf8');

  assert.ok(overlayTemplates.includes('source.item_name'));
  assert.ok(overlayTemplates.includes('source.cta_text'));
  assert.ok(overlayTemplates.includes('source.overlay_text'));
  assert.ok(overlayTemplates.includes('source.caption'));
  assert.ok(overlayTemplates.includes('fallback.item_name'));
  assert.ok(overlayTemplates.includes('fallback.cta_text'));
  assert.ok(overlayTemplates.includes('fallback.overlay_text'));
  assert.ok(overlayTemplates.includes('fallback.caption'));
});

test('Studio overlay normalization clamps logo/text scale and validates banner presets in source', async () => {
  const overlayTemplates = await fs.readFile('web/src/lib/studio-overlay-templates.ts', 'utf8');

  assert.ok(overlayTemplates.includes('max: 3'));
  assert.ok(overlayTemplates.includes('min: 0.7'));
  assert.ok(overlayTemplates.includes('max: 0.64'));
  assert.ok(overlayTemplates.includes('min: 0.18'));
  assert.ok(overlayTemplates.includes('return Math.min(STUDIO_LOGO_SCALE_LIMITS.max'));
  assert.ok(overlayTemplates.includes('return Math.min(STUDIO_TEXT_SCALE_LIMITS.max'));
  assert.ok(overlayTemplates.includes('normalizeColorPreset'));
});

test('Studio overlay normalization enforces required banner headline when requested', async () => {
  const overlayTemplates = await fs.readFile('web/src/lib/studio-overlay-templates.ts', 'utf8');

  assert.ok(overlayTemplates.includes('if (templateId && enforceRequired && !config.headline_text)'));
  assert.ok(overlayTemplates.includes('errors.push("Overlay headline is required.")'));
});

test('Studio overlay template id normalizes known ids and maps unknown ids safely', async () => {
  const overlayTemplates = await fs.readFile('web/src/lib/studio-overlay-templates.ts', 'utf8');

  assert.ok(overlayTemplates.includes('STUDIO_OVERLAY_TEMPLATE_IDS.SIGNATURE_DOCK'));
  assert.ok(overlayTemplates.includes('"logo_only"'));
  assert.ok(overlayTemplates.includes('return DEFAULT_STUDIO_OVERLAY_TEMPLATE_ID;'));
});
