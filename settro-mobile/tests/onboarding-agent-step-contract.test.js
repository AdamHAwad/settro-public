const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const onboardingViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/OnboardingViews.swift'
);
const appModelSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/App/AppModel.swift'
);

test('mobile onboarding step 3 reuses AgentChatView and drops the legacy activation-video start path', async () => {
  const source = await fs.readFile(onboardingViewsSourcePath, 'utf8');
  const videoGenerationBlock = source.match(
    /struct VideoGenerationView: View \{[\s\S]*?\n\}\n\n\/\/ MARK: - Step 4: Social Connect/
  )?.[0];

  assert.ok(videoGenerationBlock, 'Expected to find VideoGenerationView in OnboardingViews.swift.');

  assert.match(
    videoGenerationBlock,
    /AgentChatView\(projectID:/,
    'Expected onboarding Step 3 to embed the existing AgentChatView instead of a custom generation spinner.'
  );

  assert.match(
    videoGenerationBlock,
    /prepareOnboardingActivationProject\(/,
    'Expected onboarding Step 3 to bootstrap or reload the shared activation Studio project before handing off to AgentChatView.'
  );

  assert.match(
    videoGenerationBlock,
    /GenerationStatusView\s*\([\s\S]*?projectID:/,
    'Expected onboarding Step 3 to reuse the existing generation status screen after Studio Agent queues generation.'
  );

  assert.doesNotMatch(
    videoGenerationBlock,
    /startOnboardingActivationVideo\(/,
    'Onboarding Step 3 should stop calling the legacy activation-video start API path directly.'
  );

  assert.doesNotMatch(
    videoGenerationBlock,
    /Generating your reel\.\.\./,
    'Onboarding Step 3 should remove the old generation-only placeholder copy.'
  );

  assert.doesNotMatch(
    videoGenerationBlock,
    /OnboardingContinueButton\(/,
    'Mobile onboarding Step 3 should not render onboarding-only Continue chrome once the Studio Agent screen is active.'
  );

  assert.doesNotMatch(
    videoGenerationBlock,
    /OnboardingSkipButton\(/,
    'Mobile onboarding Step 3 should not render onboarding-only Skip chrome once the Studio Agent screen is active.'
  );

  assert.doesNotMatch(
    videoGenerationBlock,
    /Retry Studio Agent/,
    'Mobile onboarding Step 3 should not expose a manual Studio Agent startup retry button.'
  );
});

test('linked onboarding project refresh does not restart an already-started Studio Agent just to refresh canon versions', async () => {
  const source = await fs.readFile(appModelSourcePath, 'utf8');
  const recoveryBlock = source.match(
    /private func recoverOnboardingActivationProjectIfNeeded\([\s\S]*?\n    \}/
  )?.[0];

  assert.ok(recoveryBlock, 'Expected to find recoverOnboardingActivationProjectIfNeeded in AppModel.swift.');

  assert.doesNotMatch(
    recoveryBlock,
    /needsAgenticCanonRefresh/,
    'Re-entering onboarding Step 3 should not restart a linked Studio Agent session just because canon versions drifted.'
  );

  assert.match(
    recoveryBlock,
    /requiresAgentStartupRecovery/,
    'The onboarding recovery path should still explicitly repair orphaned startup states.'
  );
});
