import test from 'node:test';
import assert from 'node:assert/strict';

import { mapStudioErrorCodeToMessage } from '../../web/src/lib/studio-ux.js';

test('Studio error copy maps known API codes to calm user-facing text', () => {
  assert.equal(
    mapStudioErrorCodeToMessage('quota_exceeded', 'fallback'),
    'Weekly generation quota reached. Wait for reset or upgrade your plan.'
  );
  assert.equal(
    mapStudioErrorCodeToMessage('channel_not_connected', 'fallback'),
    'Reconnect the selected social channels in Settings before publishing.'
  );
  assert.equal(
    mapStudioErrorCodeToMessage('project_busy', 'fallback'),
    'This project is currently processing. Please wait for it to finish.'
  );
  assert.equal(
    mapStudioErrorCodeToMessage('studio_feature_removed', 'fallback'),
    'This Studio feature has been removed.'
  );
});

test('Studio error copy falls back when code is unknown', () => {
  assert.equal(
    mapStudioErrorCodeToMessage('unknown_code', 'fallback message'),
    'fallback message'
  );
});
