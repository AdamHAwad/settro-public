import test from 'node:test';
import assert from 'node:assert/strict';

import { createDebouncedAutosave } from '../../web/src/lib/studio-ux.js';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('Studio autosave debounces rapid edits and persists only latest payload', async () => {
  const savedPayloads = [];

  const autosave = createDebouncedAutosave({
    delayMs: 40,
    saveFn: async (payload) => {
      savedPayloads.push(payload);
    },
  });

  autosave.schedule({ caption: 'A' });
  autosave.schedule({ caption: 'AB' });
  autosave.schedule({ caption: 'ABC' });

  await wait(90);

  assert.equal(savedPayloads.length, 1);
  assert.deepEqual(savedPayloads[0], { caption: 'ABC' });

  autosave.cancel();
});

test('Studio autosave transitions to retrying then succeeds on retry', async () => {
  const states = [];
  let attempts = 0;

  const autosave = createDebouncedAutosave({
    delayMs: 30,
    retryDelayMs: 30,
    saveFn: async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('save failed once');
      }
    },
    onStateChange: (state) => {
      states.push(state);
    },
  });

  autosave.schedule({ overlay_text: 'DM to order' });
  await wait(140);

  assert.equal(attempts, 2);
  assert.ok(states.includes('retrying'));
  assert.equal(states[states.length - 1], 'saved');

  autosave.cancel();
});
