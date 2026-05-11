const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const sheetViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/SheetViews.swift'
);

test('website gallery uses an explicit square container with fill cropping', async () => {
  const source = await fs.readFile(sheetViewsSourcePath, 'utf8');
  const tileBlock = source.match(
    /private struct WebsiteGalleryTile: View \{[\s\S]*?\n\}/
  )?.[0];

  assert.ok(
    tileBlock,
    'Expected a dedicated WebsiteGalleryTile view so website-image geometry is controlled in one place.'
  );
  assert.match(
    tileBlock,
    /Color\.clear[\s\S]*\.aspectRatio\(1,\s*contentMode:\s*\.fit\)/,
    'Expected website gallery tiles to derive their geometry from an explicit square container.'
  );
  assert.match(
    tileBlock,
    /\.frame\(maxWidth: \.infinity,\s*maxHeight: \.infinity\)/,
    'Expected website gallery images to fill the fixed square tile bounds.'
  );
  assert.match(
    tileBlock,
    /\.clipped\(\)/,
    'Expected website gallery tiles to crop overflow after scaling the image to fill.'
  );
});
