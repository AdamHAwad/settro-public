const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const studioFlowSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/StudioFlowViews.swift'
);
const reviewPublishSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/ReviewPublishViews.swift'
);
const studioComponentsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Design/StudioComponents.swift'
);

test('project hero surfaces reuse the hardlocked project-image scaling policy', async () => {
  const studioFlowSource = await fs.readFile(studioFlowSourcePath, 'utf8');
  const reviewPublishSource = await fs.readFile(reviewPublishSourcePath, 'utf8');
  const studioComponentsSource = await fs.readFile(studioComponentsSourcePath, 'utf8');

  assert.match(
    studioFlowSource,
    /static func heroImageScalingMode\(for (?:project|_): StudioProject\?\) -> SettroHeroImageScalingMode \{\s*\.stretch\s*\}/,
    'Expected the shared project-image scaling rule to use a hardlocked stretch mode so project tiles render inside their fixed dimensions without over-cropping.'
  );
  assert.doesNotMatch(
    studioFlowSource,
    /static func heroImageScalingMode\(for (?:project|_): StudioProject\?\) -> SettroHeroImageScalingMode \{\s*\.fill\s*\}/,
    'The shared project-image scaling rule should not use fill for these hardlocked project tiles because that reintroduces the over-zoomed crop.'
  );
  assert.doesNotMatch(
    studioFlowSource,
    /static func heroImageScalingMode\(for (?:project|_): StudioProject\?\) -> SettroHeroImageScalingMode \{\s*\.fit\s*\}/,
    'The shared project-image scaling rule should not fall back to fit for these hardlocked project tiles because that introduces visible dead space.'
  );

  assert.match(
    studioFlowSource,
    /SettroHeroImage\(\s*url: project\.inputImageUrl,\s*showFade: true,\s*scalingMode: StudioProjectImageLayout\.heroImageScalingMode\(for: project\)\s*\)[\s\S]*?\.frame\(height: StudioHomeLayout\.heroImageHeight\)/,
    'Expected the home hero image to reuse the shared project-image scaling rule so it stays edge-to-edge with the rest of the mobile studio flow.'
  );

  assert.match(
    studioFlowSource,
    /SettroHeroImage\(\s*url: project\.inputImageUrl,\s*showFade: true,\s*scalingMode: StudioProjectImageLayout\.heroImageScalingMode\(for: project\)\s*\)/,
    'Expected the project detail hero image to reuse the shared project-image scaling rule so source images do not render more tightly cropped than the home hero.'
  );

  assert.match(
    reviewPublishSource,
    /SettroHeroImage\(\s*url: project\?\.inputImageUrl,\s*showFade: true,\s*scalingMode: StudioProjectImageLayout\.heroImageScalingMode\(for: project\)\s*\)/,
    'Expected the draft-review fallback image to reuse the shared project-image scaling rule so image-only project previews stay consistent with the rest of the mobile studio flow.'
  );

  assert.match(
    studioComponentsSource,
    /SettroHeroImage\(\s*url: project\.inputImageUrl,\s*scalingMode: StudioProjectImageLayout\.heroImageScalingMode\(for: project\)\s*\)/,
    'Expected the shared project row thumbnail to reuse the same hardlocked-tile scaling rule so project lists stay consistent with the hero surfaces.'
  );

  assert.match(
    studioComponentsSource,
    /enum SettroHeroImageScalingMode: Equatable \{[\s\S]*?case stretch[\s\S]*?\}/,
    'Expected SettroHeroImageScalingMode to expose an explicit stretch mode for hardlocked project tiles.'
  );
  assert.match(
    studioComponentsSource,
    /case \.stretch:[\s\S]*?image[\s\S]*?\.resizable\(\)[\s\S]*?\.frame\(width: size\.width, height: size\.height\)/,
    'Expected SettroHeroImage stretch mode to render directly into the tile bounds instead of preserving aspect ratio and reintroducing crop or dead space.'
  );
});
