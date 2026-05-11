const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const onboardingViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/OnboardingViews.swift'
);

test('website scan transition uses explicit state-driven overlay animation and a real timeline clock for loading dots', async () => {
  const source = await fs.readFile(onboardingViewsSourcePath, 'utf8');
  const websiteScanBlock = source.match(
    /struct WebsiteScanView: View \{[\s\S]*?\n\}\n\n\/\/ MARK: - Website Scan Transition Loading Screen/
  )?.[0];
  const transitionBlock = source.match(
    /private struct WebsiteScanTransitionView: View \{[\s\S]*?\n\}\n\n\/\/ MARK: - Arc Shape for rotating indicator/
  )?.[0];

  assert.ok(
    websiteScanBlock,
    'Expected a dedicated WebsiteScanView so the Step 1 loading transition can be audited directly.'
  );
  assert.ok(
    transitionBlock,
    'Expected a dedicated WebsiteScanTransitionView for the intermediate loading presentation.'
  );

  assert.match(
    websiteScanBlock,
    /\.animation\(SettroTheme\.Motion\.gentle, value: isShowingTransition\)/,
    'Expected Step 1 to animate the loading overlay explicitly from transition state changes.'
  );
  assert.match(
    transitionBlock,
    /TimelineView\(\.animation\(minimumInterval: 0\.15, paused: false\)\)/,
    'Expected the loading dots to use a real animation timeline instead of incidental redraws.'
  );
  assert.doesNotMatch(
    transitionBlock,
    /Date\(\)\.timeIntervalSince1970/,
    'Expected the loading dots to avoid reading Date() directly inside view helpers.'
  );
});
