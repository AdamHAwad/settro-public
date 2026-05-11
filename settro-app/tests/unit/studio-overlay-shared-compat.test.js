import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('Studio shared route omits deprecated banner normalization wiring', async () => {
  const sharedRoute = await fs.readFile('web/src/app/api/studio/_shared.ts', 'utf8');

  assert.equal(sharedRoute.includes('normalizeStudioOverlayTemplateFields'), false);
  assert.equal(sharedRoute.includes('deriveLegacyOverlayTemplateConfig'), false);
  assert.equal(sharedRoute.includes('normalizeStudioOverlayTemplateConfig'), false);
  assert.equal(sharedRoute.includes('STUDIO_OVERLAY_TEMPLATE_STYLE_BACKUP_KEY'), false);
  assert.equal(sharedRoute.includes('styleBackup'), false);
});

test('Legacy overlay config normalization keeps banner-schema fallback wiring', async () => {
  const overlayTemplates = await fs.readFile('web/src/lib/studio-overlay-templates.ts', 'utf8');

  assert.ok(overlayTemplates.includes('"logo_promo_cta"'));
  assert.ok(overlayTemplates.includes('"logo_item_name_promo_cta"'));
  assert.ok(overlayTemplates.includes('source.item_name'));
  assert.ok(overlayTemplates.includes('source.cta_text'));
  assert.ok(overlayTemplates.includes('fallback.item_name'));
  assert.ok(overlayTemplates.includes('fallback.cta_text'));
  assert.ok(overlayTemplates.includes('headline_text: headlineText'));
  assert.ok(overlayTemplates.includes('supporting_text: supportingText'));
  assert.ok(overlayTemplates.includes('banner_color_preset: bannerColorPreset'));
  assert.ok(overlayTemplates.includes('logo_scale: logoScale'));
  assert.ok(overlayTemplates.includes('text_scale: textScale'));
});
