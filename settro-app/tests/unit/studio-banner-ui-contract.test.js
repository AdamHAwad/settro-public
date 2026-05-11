import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('Studio progressive canvas removes banner, logo enhancement, and music UI entrypoints', async () => {
  const [studioRoot, sourcePhase, publishPhase, canvas] = await Promise.all([
    fs.readFile('web/src/app/(dashboard)/studio/ReelStudio.tsx', 'utf8'),
    fs.readFile('web/src/app/(dashboard)/studio/components/SourcePhase.tsx', 'utf8'),
    fs.readFile('web/src/app/(dashboard)/studio/components/PublishPhase.tsx', 'utf8'),
    fs.readFile('web/src/app/(dashboard)/studio/components/Canvas.tsx', 'utf8'),
  ]);

  assert.equal(studioRoot.includes('StudioStepCustomize'), false);
  assert.equal(studioRoot.includes('StudioMusicSelectorModal'), false);
  assert.equal(studioRoot.includes('overlayTemplateId'), false);
  assert.equal(studioRoot.includes('overlayTemplateConfig'), false);
  assert.equal(studioRoot.includes('brandLogoDataUrl'), false);
  assert.equal(studioRoot.includes('musicConfig'), false);
  assert.equal(studioRoot.includes('OverlayTemplatePreview'), false);
  assert.equal(studioRoot.includes('/api/studio/brand-logo/'), false);

  assert.ok(sourcePhase.includes('Import from website'));
  assert.ok(sourcePhase.includes('Upload image'));
  assert.ok(sourcePhase.includes('Replace image'));
  assert.ok(sourcePhase.includes('Website candidates'));
  assert.ok(sourcePhase.includes('Refresh photos'));
  assert.equal(sourcePhase.includes('Paste your site URL'), false);
  assert.equal(sourcePhase.includes('type="url"'), false);
  assert.equal(sourcePhase.includes('Brand logo'), false);
  assert.equal(sourcePhase.includes('Openverse'), false);
  assert.equal(sourcePhase.includes('Logo scan'), false);

  assert.ok(publishPhase.includes('Caption'));
  assert.ok(publishPhase.includes('Instagram Reels'));
  assert.ok(publishPhase.includes('Facebook Reels'));
  assert.equal(publishPhase.includes('Banner headline'), false);
  assert.equal(publishPhase.includes('Openverse'), false);
  assert.equal(publishPhase.includes('Logo scan'), false);
  assert.equal(publishPhase.includes('musicConfig'), false);

  assert.equal(canvas.includes('OverlayTemplatePreview'), false);
  assert.equal(canvas.includes('overlayAssetDataUrl'), false);
  assert.equal(canvas.includes('brandLogoDataUrl'), false);
});
