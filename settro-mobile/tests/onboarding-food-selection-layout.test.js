const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const onboardingViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/OnboardingViews.swift'
);

test('food onboarding keeps actions fixed, uses square gallery tiles, hides interior summary UI, and keeps CTA spacing compact', async () => {
  const source = await fs.readFile(onboardingViewsSourcePath, 'utf8');
  const foodSelectionBlock = source.match(
    /struct FoodPhotoSelectionView: View \{[\s\S]*?\n\}\n\nprivate struct ImageCandidate/
  )?.[0];

  assert.ok(
    foodSelectionBlock,
    'Expected a dedicated FoodPhotoSelectionView so Step 2 layout can be audited directly.'
  );

  assert.match(
    source,
    /OnboardingContinueButton\(/,
    'Expected Step 2 to keep the primary action visible in the fixed bottom action area.'
  );
  assert.match(
    source,
    /SelectableImageTile\(/,
    'Expected Step 2 to keep rendering selectable food image tiles.'
  );
  assert.match(
    foodSelectionBlock,
    /\.prefix\(6\)/,
    'Expected Step 2 to keep onboarding choices limited to the first six website candidates.'
  );
  assert.match(
    source,
    /PhotosPicker\(/,
    'Expected Step 2 to keep the existing-style photo library upload flow.'
  );
  assert.match(
    source,
    /CameraPickerForOnboarding/,
    'Expected Step 2 to keep the existing-style camera capture flow.'
  );
  assert.doesNotMatch(
    source,
    /Interior auto-selected for background/,
    'Expected the passive interior summary text to be removed from the Step 2 UI.'
  );
  assert.doesNotMatch(
    source,
    /SettroHeroImage\(url: interiorURL\)/,
    'Expected the passive interior thumbnail block to be removed from the Step 2 UI.'
  );
  assert.doesNotMatch(
    foodSelectionBlock,
    /Spacer\(minLength:/,
    'Expected Step 2 to avoid fake spacer folds above the fixed bottom action area.'
  );
  assert.match(
    foodSelectionBlock,
    /OnboardingContinueButton\([\s\S]*topPadding: SettroTheme\.Spacing\.sm/s,
    'Expected Step 2 to use compact top padding on the continue button.'
  );
  assert.match(
    foodSelectionBlock,
    /OnboardingSkipButton\([\s\S]*topPadding: SettroTheme\.Spacing\.sm/s,
    'Expected Step 2 to use compact top padding on the secondary action.'
  );
});
