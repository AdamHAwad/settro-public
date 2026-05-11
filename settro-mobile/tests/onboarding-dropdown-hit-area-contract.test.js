const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const onboardingViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/OnboardingViews.swift'
);

test('mobile onboarding dropdown option rows claim the full bar as the tap target', async () => {
  const source = await fs.readFile(onboardingViewsSourcePath, 'utf8');
  const dropdownRowBlock = source.match(
    /private struct OnboardingDropdownOptionRow: View \{[\s\S]*?\n\}\n\nprivate struct POSConnectButton: View/
  )?.[0];

  assert.ok(
    dropdownRowBlock,
    'Expected to find OnboardingDropdownOptionRow in OnboardingViews.swift.'
  );

  assert.match(
    dropdownRowBlock,
    /\.frame\(maxWidth: \.infinity, alignment: \.leading\)/,
    'Dropdown option rows should expand to the full available width so the whole option bar can be tapped.'
  );

  assert.match(
    dropdownRowBlock,
    /\.contentShape\(Rectangle\(\)\)/,
    'Dropdown option rows should declare the full rectangular row as the hit-testing target, not just the text glyphs.'
  );
});
