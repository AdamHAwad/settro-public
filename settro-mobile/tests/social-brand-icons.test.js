const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const componentsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Design/StudioComponents.swift'
);
const sheetViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/SheetViews.swift'
);

test('social channel surfaces use dedicated Tabler-style brand icons instead of generic SF Symbols', async () => {
  const componentsSource = await fs.readFile(componentsSourcePath, 'utf8');
  const sheetViewsSource = await fs.readFile(sheetViewsSourcePath, 'utf8');

  assert.match(
    componentsSource,
    /struct SettroSocialBrandIcon/,
    'Expected a dedicated reusable social brand icon view instead of ad hoc system symbols.'
  );

  assert.match(
    componentsSource,
    /Tabler Icons outline set/,
    'Expected the social icon component to document the icon-pack source it was adapted from.'
  );

  assert.match(
    componentsSource,
    /SettroSocialBrandIcon\(channel: channel, size: 18\)/,
    'Expected the settings social-connection row to render the reusable brand icon.'
  );

  assert.match(
    sheetViewsSource,
    /SettroSocialBrandIcon\(\s*channel: channel,/,
    'Expected the social connect sheet to render the reusable brand icon.'
  );

  assert.doesNotMatch(
    componentsSource,
    /Image\(systemName: channel == \.instagram \? "camera" : "rectangle\.portrait"\)/,
    'The settings social-connection row should not fall back to generic camera or rectangle SF Symbols.'
  );

  assert.doesNotMatch(
    sheetViewsSource,
    /Image\(systemName: channel == \.instagram \? "camera" : "rectangle\.portrait"\)/,
    'The social connect sheet should not fall back to generic camera or rectangle SF Symbols.'
  );
});
