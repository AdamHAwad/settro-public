const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const reviewPublishSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/ReviewPublishViews.swift'
);
const studioModelsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Models/StudioModels.swift'
);

test('publish result rows render queued and processing channels as in-progress instead of failed', async () => {
  const reviewPublishSource = await fs.readFile(reviewPublishSourcePath, 'utf8');
  const studioModelsSource = await fs.readFile(studioModelsSourcePath, 'utf8');

  assert.match(
    studioModelsSource,
    /case \.queued, \.processing:/,
    'Expected queued and processing publication rows to have an explicit in-progress presentation branch.'
  );

  assert.doesNotMatch(
    reviewPublishSource,
    /Image\(systemName: pub\.status == \.succeeded \? "checkmark\.circle\.fill" : "xmark\.circle\.fill"\)/,
    'Queued or processing publication rows should not fall through to the red failure icon.'
  );
});
