import test from 'node:test';
import assert from 'node:assert/strict';

import { deriveStudioStepState } from '../../web/src/lib/studio-ux.js';

test('Studio step state starts at source when no input image is present', () => {
  const derived = deriveStudioStepState({
    hasProject: true,
    hasInputImage: false,
    hasPublishableVideo: false,
    projectStatus: 'draft',
    selectedChannels: ['instagram', 'facebook'],
    channelConnections: { instagram: true, facebook: true },
  });

  assert.deepEqual(
    derived.steps.map((step) => step.id),
    ['source', 'generate', 'publish']
  );
  assert.equal(derived.activeStepId, 'source');
  assert.equal(derived.steps.find((step) => step.id === 'source')?.status, 'active');
  assert.equal(derived.steps.find((step) => step.id === 'generate')?.status, 'locked');
});

test('Studio step state advances to publish blocked when channels are disconnected', () => {
  const derived = deriveStudioStepState({
    hasProject: true,
    hasInputImage: true,
    hasPublishableVideo: true,
    projectStatus: 'ready',
    selectedChannels: ['instagram'],
    channelConnections: { instagram: false, facebook: true },
  });

  assert.equal(derived.steps.find((step) => step.id === 'source')?.status, 'complete');
  assert.equal(derived.steps.find((step) => step.id === 'generate')?.status, 'complete');
  assert.equal(derived.steps.find((step) => step.id === 'publish')?.status, 'blocked');
  assert.equal(derived.preflight.canPublish, false);
  assert.equal(derived.preflight.primaryBlockReason, 'Reconnect instagram in Settings before publishing.');
});

test('Studio step state marks publish complete when project is published', () => {
  const derived = deriveStudioStepState({
    hasProject: true,
    hasInputImage: true,
    hasPublishableVideo: true,
    projectStatus: 'published',
    selectedChannels: ['instagram'],
    channelConnections: { instagram: true, facebook: true },
  });

  assert.equal(derived.steps.find((step) => step.id === 'publish')?.status, 'complete');
});

test('Studio preflight ignores removed music readiness checks', () => {
  const derived = deriveStudioStepState({
    hasProject: true,
    hasInputImage: true,
    hasPublishableVideo: true,
    projectStatus: 'ready',
    selectedChannels: ['instagram'],
    channelConnections: { instagram: true, facebook: true },
    musicConfig: { enabled: true, track_id: null },
  });

  assert.equal(derived.preflight.canPublish, true);
  assert.equal(
    derived.preflight.checks.some((check) => check.id === 'music_ready'),
    false
  );
  assert.equal(derived.preflight.primaryBlockReason, null);
});
