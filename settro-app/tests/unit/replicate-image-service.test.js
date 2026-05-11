import test from 'node:test';
import assert from 'node:assert/strict';
import {
  downloadReplicateOutputUri,
  extractReplicateOutputUri,
  runReplicatePredictionSync,
} from '../../src/services/replicate-image-service.js';

test('runReplicatePredictionSync returns immediate terminal prediction', async () => {
  const calls = [];
  const prediction = {
    id: 'pred-1',
    status: 'succeeded',
    output: 'https://replicate.delivery/output.png',
    urls: {
      get: 'https://api.replicate.com/v1/predictions/pred-1',
    },
  };

  const result = await runReplicatePredictionSync({
    modelOwner: 'bria',
    modelName: 'remove-background',
    version: 'ver-1',
    input: { image: 'data:image/png;base64,AA==' },
    apiToken: 'r8_test',
    waitSeconds: 15,
    cancelAfter: '30s',
    stageTimeoutMs: 5000,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(prediction), { status: 200 });
    },
  });

  assert.equal(result.status, 'succeeded');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.replicate.com/v1/predictions');

  const body = JSON.parse(String(calls[0].init?.body || '{}'));
  assert.equal(body.version, 'ver-1');
  assert.deepEqual(body.input, { image: 'data:image/png;base64,AA==' });
  assert.equal(calls[0].init?.headers?.Prefer, 'wait=15');
  assert.equal(calls[0].init?.headers?.['Cancel-After'], '30s');
});

test('runReplicatePredictionSync polls when prediction is non-terminal', async () => {
  let callIndex = 0;
  const result = await runReplicatePredictionSync({
    modelOwner: 'google',
    modelName: 'upscaler',
    version: 'ver-2',
    input: { image: 'data:image/png;base64,AA==' },
    apiToken: 'r8_test',
    waitSeconds: 1,
    cancelAfter: '30s',
    stageTimeoutMs: 10000,
    fetchImpl: async (url, init) => {
      callIndex += 1;
      if (callIndex === 1) {
        return new Response(
          JSON.stringify({
            id: 'pred-poll',
            status: 'starting',
            urls: {
              get: 'https://api.replicate.com/v1/predictions/pred-poll',
            },
          }),
          { status: 200 }
        );
      }

      assert.equal(url, 'https://api.replicate.com/v1/predictions/pred-poll');
      assert.equal(init?.method, 'GET');

      return new Response(
        JSON.stringify({
          id: 'pred-poll',
          status: 'succeeded',
          output: 'https://replicate.delivery/output.png',
          urls: {
            get: 'https://api.replicate.com/v1/predictions/pred-poll',
          },
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(result.status, 'succeeded');
  assert.equal(callIndex, 2);
});

test('runReplicatePredictionSync retries once on transient create failure', async () => {
  let createCalls = 0;

  const result = await runReplicatePredictionSync({
    modelOwner: 'bria',
    modelName: 'remove-background',
    version: 'ver-3',
    input: { image: 'data:image/png;base64,AA==' },
    apiToken: 'r8_test',
    waitSeconds: 1,
    cancelAfter: '30s',
    stageTimeoutMs: 5000,
    maxRetries: 1,
    fetchImpl: async () => {
      createCalls += 1;
      if (createCalls === 1) {
        return new Response(JSON.stringify({ detail: 'try again' }), { status: 429 });
      }

      return new Response(
        JSON.stringify({
          id: 'pred-retry',
          status: 'succeeded',
          output: 'https://replicate.delivery/output.png',
          urls: {
            get: 'https://api.replicate.com/v1/predictions/pred-retry',
          },
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(result.status, 'succeeded');
  assert.equal(createCalls, 2);
});

test('extractReplicateOutputUri supports string and array payloads', () => {
  assert.equal(extractReplicateOutputUri('https://example.com/output.png'), 'https://example.com/output.png');
  assert.equal(
    extractReplicateOutputUri(['https://example.com/output.png', 'https://example.com/2.png']),
    'https://example.com/output.png'
  );
  assert.equal(extractReplicateOutputUri({ url: 'https://example.com/output.png' }), 'https://example.com/output.png');
  assert.equal(extractReplicateOutputUri(null), null);
});

test('downloadReplicateOutputUri rejects non-image responses', async () => {
  await assert.rejects(
    () =>
      downloadReplicateOutputUri({
        outputUri: 'https://example.com/output.bin',
        maxOutputBytes: 1024,
        fetchImpl: async () =>
          new Response('hello', {
            status: 200,
            headers: {
              'content-type': 'application/octet-stream',
            },
          }),
      }),
    /not an image/
  );
});
