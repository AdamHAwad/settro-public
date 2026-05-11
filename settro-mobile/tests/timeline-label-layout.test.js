const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const studioComponentsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Design/StudioComponents.swift'
);

test('timeline labels stay centered within each step column instead of preserving overlapping intrinsic width', async () => {
  const source = await fs.readFile(studioComponentsSourcePath, 'utf8');
  const timelineBlock = source.match(
    /struct SettroTimeline: View \{[\s\S]*?\n\}/
  )?.[0];

  assert.ok(
    timelineBlock,
    'Expected SettroTimeline to own the shared project stepper layout.'
  );
  assert.match(
    timelineBlock,
    /GeometryReader/,
    'Expected the timeline to use shared geometry so the dot row and label row derive from the same step widths.'
  );
  assert.match(
    timelineBlock,
    /VStack\(spacing:\s*SettroTheme\.Spacing\.sm\)/,
    'Expected each step column to stack its dot and label together so their centers stay aligned.'
  );
  assert.match(
    timelineBlock,
    /multilineTextAlignment\(\.center\)/,
    'Expected timeline labels to center within their shared step columns.'
  );
  assert.match(
    timelineBlock,
    /\.lineLimit\(1\)/,
    'Expected timeline labels to stay on a single line rather than wrap into adjacent step columns.'
  );
  assert.match(
    timelineBlock,
    /\.minimumScaleFactor\(0\.8\)/,
    'Expected timeline labels to scale slightly before truncating on compact widths.'
  );
  assert.doesNotMatch(
    timelineBlock,
    /\/\/ Labels row — evenly spaced below dots[\s\S]*HStack\(spacing:\s*0\)\s*\{\s*ForEach\(steps,\s*id:\s*\\\.self\)/,
    'Timeline labels should not live in a separate layout row from the dots because that causes spacing drift.'
  );
});
