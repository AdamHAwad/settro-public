import test from 'node:test';
import assert from 'node:assert/strict';

import {
  __studioConfigTest,
  getStudioSeedanceProviderRouting,
} from '../../src/services/studio-config.js';

function withEnv(overrides, callback) {
  const originalEnv = process.env;
  process.env = {
    ...originalEnv,
    ...overrides,
  };

  for (const [key, value] of Object.entries(overrides)) {
    if (value == null) {
      delete process.env[key];
    }
  }

  try {
    return callback();
  } finally {
    process.env = originalEnv;
    __studioConfigTest.resetWarnings();
  }
}

test('getStudioSeedanceProviderRouting defaults to Atlas primary when unset', () => {
  withEnv({
    STUDIO_SEEDANCE_USE_ATLAS_PRIMARY: undefined,
    STUDIO_SEEDANCE_PRIMARY_PROVIDER: undefined,
    STUDIO_SEEDANCE_FALLBACK_PROVIDER: undefined,
  }, () => {
    assert.deepEqual(getStudioSeedanceProviderRouting(), {
      primary: 'atlas_sedeo',
      fallback: 'replicate_seedance',
    });
  });
});

test('getStudioSeedanceProviderRouting keeps Atlas primary when the toggle is true', () => {
  withEnv({
    STUDIO_SEEDANCE_USE_ATLAS_PRIMARY: 'true',
  }, () => {
    assert.deepEqual(getStudioSeedanceProviderRouting(), {
      primary: 'atlas_sedeo',
      fallback: 'replicate_seedance',
    });
  });
});

test('getStudioSeedanceProviderRouting switches to Replicate primary when the toggle is false', () => {
  withEnv({
    STUDIO_SEEDANCE_USE_ATLAS_PRIMARY: 'false',
  }, () => {
    assert.deepEqual(getStudioSeedanceProviderRouting(), {
      primary: 'replicate_seedance',
      fallback: 'atlas_sedeo',
    });
  });
});

test('getStudioSeedanceProviderRouting honors deprecated provider envs when the new toggle is unset', () => {
  withEnv({
    STUDIO_SEEDANCE_USE_ATLAS_PRIMARY: undefined,
    STUDIO_SEEDANCE_PRIMARY_PROVIDER: 'replicate_seedance',
    STUDIO_SEEDANCE_FALLBACK_PROVIDER: 'atlas_sedeo',
  }, () => {
    assert.deepEqual(getStudioSeedanceProviderRouting(), {
      primary: 'replicate_seedance',
      fallback: 'atlas_sedeo',
    });
  });
});

test('getStudioSeedanceProviderRouting lets the new toggle override deprecated provider envs and warns once', () => {
  withEnv({
    STUDIO_SEEDANCE_USE_ATLAS_PRIMARY: 'true',
    STUDIO_SEEDANCE_PRIMARY_PROVIDER: 'replicate_seedance',
    STUDIO_SEEDANCE_FALLBACK_PROVIDER: 'atlas_sedeo',
  }, () => {
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (message) => warnings.push(String(message));

    try {
      assert.deepEqual(getStudioSeedanceProviderRouting(), {
        primary: 'atlas_sedeo',
        fallback: 'replicate_seedance',
      });
      assert.deepEqual(getStudioSeedanceProviderRouting(), {
        primary: 'atlas_sedeo',
        fallback: 'replicate_seedance',
      });
    } finally {
      console.warn = originalWarn;
    }

    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /deprecated and ignored/i);
    assert.match(warnings[0], /STUDIO_SEEDANCE_USE_ATLAS_PRIMARY/i);
  });
});
