import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractGeminiInlineImage,
  getGeminiNanoBananaConfig,
  NANO_BANANA_UPSCALE_PROMPT,
  upscaleWithNanoBananaImage,
} from '../../src/services/gemini-image-service.js';

function buildConfig(overrides = {}) {
  return {
    openRouterApiKey: 'openrouter-test-key',
    googleApiKey: 'google-test-key',
    googleApiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    googleModel: 'gemini-3-pro-image-preview',
    imageSize: '2K',
    openRouterStageTimeoutMs: 3000,
    googleStageTimeoutMs: 3000,
    stageTimeoutMs: 3000,
    maxInputBytes: 1024 * 1024,
    maxOutputBytes: 1024 * 1024,
    maxRetries: 0,
    httpReferer: 'https://settro.test',
    openRouterAppTitle: 'Settro Brand Logo Processor',
    ...overrides,
  };
}

test('getGeminiNanoBananaConfig defaults the Google image model to Nano Banana Pro', () => {
  const originalModel = process.env.GEMINI_NANO_BANANA_MODEL;

  try {
    delete process.env.GEMINI_NANO_BANANA_MODEL;
    const config = getGeminiNanoBananaConfig();
    assert.equal(config.googleModel, 'gemini-3-pro-image-preview');
    assert.equal(config.model, 'gemini-3-pro-image-preview');
  } finally {
    if (originalModel === undefined) {
      delete process.env.GEMINI_NANO_BANANA_MODEL;
    } else {
      process.env.GEMINI_NANO_BANANA_MODEL = originalModel;
    }
  }
});

test('extractGeminiInlineImage supports inlineData payloads', () => {
  const payload = {
    candidates: [
      {
        content: {
          parts: [
            {
              inlineData: {
                mimeType: 'image/png',
                data: Buffer.from('nano').toString('base64'),
              },
            },
          ],
        },
      },
    ],
  };

  const result = extractGeminiInlineImage(payload);
  assert.ok(result);
  assert.equal(result.contentType, 'image/png');
  assert.equal(result.buffer.toString(), 'nano');
});

test('upscaleWithNanoBananaImage returns decoded image output', async () => {
  const imageBuffer = Buffer.from('input');
  const outputBuffer = Buffer.from('output');

  const result = await upscaleWithNanoBananaImage({
    imageBuffer,
    mimeType: 'image/png',
    prompt: NANO_BANANA_UPSCALE_PROMPT,
    config: buildConfig(),
    fetchImpl: async (url, init) => {
      assert.equal(String(url), 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(init?.method, 'POST');
      assert.equal(init?.headers?.Authorization, 'Bearer openrouter-test-key');
      assert.equal(init?.headers?.['HTTP-Referer'], 'https://settro.test');
      assert.equal(init?.headers?.['X-Title'], 'Settro Brand Logo Processor');
      const body = JSON.parse(String(init?.body || '{}'));
      assert.equal(body?.model, 'google/gemini-3-pro-image-preview');
      assert.deepEqual(body?.modalities, ['image', 'text']);
      assert.equal(body?.stream, false);
      assert.equal(body?.provider?.allowFallbacks, false);
      assert.equal(body?.messages?.[0]?.role, 'user');
      assert.equal(body?.messages?.[0]?.content?.[0]?.type, 'text');
      assert.equal(body?.messages?.[0]?.content?.[0]?.text, NANO_BANANA_UPSCALE_PROMPT);
      assert.equal(body?.messages?.[0]?.content?.[1]?.type, 'image_url');
      assert.match(
        String(body?.messages?.[0]?.content?.[1]?.image_url?.url || ''),
        /^data:image\/png;base64,/
      );
      assert.equal(body?.image_config?.image_size, '2K');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                images: [
                  {
                    image_url: {
                      url: `data:image/png;base64,${outputBuffer.toString('base64')}`,
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(result.contentType, 'image/png');
  assert.equal(result.buffer.toString(), 'output');
});

test('upscaleWithNanoBananaImage sends ordered multiple images to OpenRouter with text first', async () => {
  const outputBuffer = Buffer.from('multi-output');

  const result = await upscaleWithNanoBananaImage({
    inputImages: [
      {
        imageBuffer: Buffer.from('primary'),
        mimeType: 'image/png',
      },
      {
        imageBuffer: Buffer.from('interior'),
        mimeType: 'image/jpeg',
      },
    ],
    prompt: 'Use image one as subject and image two as location',
    config: buildConfig(),
    fetchImpl: async (url, init) => {
      assert.equal(String(url), 'https://openrouter.ai/api/v1/chat/completions');
      const body = JSON.parse(String(init?.body || '{}'));
      const content = body?.messages?.[0]?.content || [];
      assert.equal(content?.[0]?.type, 'text');
      assert.equal(content?.[0]?.text, 'Use image one as subject and image two as location');
      assert.equal(content?.[1]?.type, 'image_url');
      assert.equal(content?.[2]?.type, 'image_url');
      assert.match(String(content?.[1]?.image_url?.url || ''), /^data:image\/png;base64,/);
      assert.match(String(content?.[2]?.image_url?.url || ''), /^data:image\/jpeg;base64,/);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                images: [
                  {
                    image_url: {
                      url: `data:image/png;base64,${outputBuffer.toString('base64')}`,
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(result.buffer.toString(), 'multi-output');
});

test('upscaleWithNanoBananaImage falls back to Google when OpenRouter returns no image', async () => {
  const requests = [];
  const outputBuffer = Buffer.from('google-output');

  const result = await upscaleWithNanoBananaImage({
    imageBuffer: Buffer.from('input'),
    mimeType: 'image/png',
    config: buildConfig(),
    fetchImpl: async (url) => {
      requests.push(String(url));
      if (String(url) === 'https://openrouter.ai/api/v1/chat/completions') {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: 'No image generated',
                },
              },
            ],
          }),
          { status: 200 }
        );
      }

      assert.ok(String(url).includes(':generateContent'));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inline_data: {
                      mime_type: 'image/png',
                      data: outputBuffer.toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.deepEqual(requests, [
    'https://openrouter.ai/api/v1/chat/completions',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image-preview:generateContent',
  ]);
  assert.equal(result.contentType, 'image/png');
  assert.equal(result.buffer.toString(), 'google-output');
});

test('upscaleWithNanoBananaImage forwards optional aspect ratio to Gemini imageConfig', async () => {
  const outputBuffer = Buffer.from('portrait-output');

  const result = await upscaleWithNanoBananaImage({
    imageBuffer: Buffer.from('input'),
    mimeType: 'image/jpeg',
    prompt: 'Expand to portrait',
    aspectRatio: '9:16',
    config: buildConfig({
      openRouterApiKey: '',
    }),
    fetchImpl: async (url, init) => {
      assert.ok(String(url).includes(':generateContent'));
      const body = JSON.parse(String(init?.body || '{}'));
      assert.equal(body?.generationConfig?.imageConfig?.aspectRatio, '9:16');
      assert.equal(body?.generationConfig?.imageConfig?.imageSize, '2K');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inline_data: {
                      mime_type: 'image/png',
                      data: outputBuffer.toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(result.buffer.toString(), 'portrait-output');
});

test('upscaleWithNanoBananaImage sends multiple inline image parts to Gemini', async () => {
  const outputBuffer = Buffer.from('gemini-multi-output');

  const result = await upscaleWithNanoBananaImage({
    inputImages: [
      {
        imageBuffer: Buffer.from('primary'),
        mimeType: 'image/png',
      },
      {
        imageBuffer: Buffer.from('interior'),
        mimeType: 'image/jpeg',
      },
    ],
    prompt: 'Use image one as the dish and image two as the restaurant interior',
    aspectRatio: '9:16',
    config: buildConfig({
      openRouterApiKey: '',
    }),
    fetchImpl: async (url, init) => {
      assert.ok(String(url).includes(':generateContent'));
      const body = JSON.parse(String(init?.body || '{}'));
      const parts = body?.contents?.[0]?.parts || [];
      assert.equal(parts?.[0]?.text, 'Use image one as the dish and image two as the restaurant interior');
      assert.equal(parts?.[1]?.inline_data?.mime_type, 'image/png');
      assert.equal(parts?.[2]?.inline_data?.mime_type, 'image/jpeg');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inline_data: {
                      mime_type: 'image/png',
                      data: outputBuffer.toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(result.buffer.toString(), 'gemini-multi-output');
});

test('upscaleWithNanoBananaImage fails when response has no image part', async () => {
  await assert.rejects(
    () =>
      upscaleWithNanoBananaImage({
        imageBuffer: Buffer.from('input'),
        mimeType: 'image/png',
        config: buildConfig({
          openRouterApiKey: '',
        }),
        fetchImpl: async (url) => {
          assert.ok(String(url).includes(':generateContent'));
          return new Response(JSON.stringify({ candidates: [] }), { status: 200 });
        },
      }),
    /did not include image output/
  );
});

test('upscaleWithNanoBananaImage retries once when Google fallback returns finishReason NO_IMAGE', async () => {
  let attempts = 0;
  const outputBuffer = Buffer.from('retry-image');

  const result = await upscaleWithNanoBananaImage({
    imageBuffer: Buffer.from('input'),
    mimeType: 'image/png',
    config: buildConfig({
      openRouterApiKey: '',
      maxRetries: 1,
    }),
    fetchImpl: async (url) => {
      attempts += 1;
      assert.ok(String(url).includes(':generateContent'));
      if (attempts === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'NO_IMAGE',
                finishMessage: 'No image generated',
                content: {
                  parts: [{ text: 'Unable to generate image in this attempt.' }],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inline_data: {
                      mime_type: 'image/png',
                      data: outputBuffer.toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(attempts, 2);
  assert.equal(result.buffer.toString(), 'retry-image');
});

test('upscaleWithNanoBananaImage does not retry when Google fallback prompt feedback blocks the request', async () => {
  let attempts = 0;

  await assert.rejects(
    () =>
      upscaleWithNanoBananaImage({
        imageBuffer: Buffer.from('input'),
        mimeType: 'image/png',
        config: buildConfig({
          openRouterApiKey: '',
          maxRetries: 1,
        }),
        fetchImpl: async (url) => {
          attempts += 1;
          assert.ok(String(url).includes(':generateContent'));
          return new Response(
            JSON.stringify({
              promptFeedback: {
                blockReason: 'SAFETY',
                blockReasonMessage: 'Blocked by policy',
              },
              candidates: [],
            }),
            { status: 200 }
          );
        },
      }),
    /promptBlockReason=SAFETY/
  );

  assert.equal(attempts, 1);
});

test('upscaleWithNanoBananaImage fails explicitly when combined inputs exceed the supported total limit', async () => {
  await assert.rejects(
    () =>
      upscaleWithNanoBananaImage({
        inputImages: [
          {
            imageBuffer: Buffer.alloc(700_000, 1),
            mimeType: 'image/png',
          },
          {
            imageBuffer: Buffer.alloc(500_000, 2),
            mimeType: 'image/jpeg',
          },
        ],
        config: buildConfig({
          maxInputBytes: 800_000,
          maxTotalInputBytes: 1_000_000,
        }),
      }),
    /combined input images exceed size limit/
  );
});

test('upscaleWithNanoBananaImage retries OpenRouter 429 then falls back to Google', async () => {
  let openRouterAttempts = 0;
  let googleAttempts = 0;
  const outputBuffer = Buffer.from('google-fallback-ok');

  const result = await upscaleWithNanoBananaImage({
    imageBuffer: Buffer.from('input'),
    mimeType: 'image/png',
    config: buildConfig({
      maxRetries: 1,
    }),
    fetchImpl: async (url) => {
      if (String(url) === 'https://openrouter.ai/api/v1/chat/completions') {
        openRouterAttempts += 1;
        return new Response(
          JSON.stringify({ error: { message: 'rate limited' } }),
          { status: 429 }
        );
      }

      googleAttempts += 1;
      assert.ok(String(url).includes(':generateContent'));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inline_data: {
                      mime_type: 'image/png',
                      data: outputBuffer.toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(openRouterAttempts, 2);
  assert.equal(googleAttempts, 1);
  assert.equal(result.buffer.toString(), 'google-fallback-ok');
});

test('upscaleWithNanoBananaImage enforces output byte cap from config', async () => {
  const outputBuffer = Buffer.from('123456');

  await assert.rejects(
    () =>
      upscaleWithNanoBananaImage({
        imageBuffer: Buffer.from('input'),
        mimeType: 'image/png',
        config: buildConfig({
          openRouterApiKey: '',
          maxOutputBytes: 5,
        }),
        fetchImpl: async (url) => {
          assert.ok(String(url).includes(':generateContent'));
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        inline_data: {
                          mime_type: 'image/png',
                          data: outputBuffer.toString('base64'),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 }
          );
        },
      }),
    /Nano Banana output exceeds size limit/
  );
});

test('upscaleWithNanoBananaImage skips OpenRouter when API key is missing and uses Google directly', async () => {
  let openRouterAttempts = 0;
  let googleAttempts = 0;

  const result = await upscaleWithNanoBananaImage({
    imageBuffer: Buffer.from('input'),
    mimeType: 'image/png',
    config: buildConfig({
      openRouterApiKey: '',
    }),
    fetchImpl: async (url) => {
      if (String(url) === 'https://openrouter.ai/api/v1/chat/completions') {
        openRouterAttempts += 1;
        throw new Error('OpenRouter should not be called');
      }
      googleAttempts += 1;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'image/png',
                      data: Buffer.from('google-only').toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(openRouterAttempts, 0);
  assert.equal(googleAttempts, 1);
  assert.equal(result.buffer.toString(), 'google-only');
});

test('upscaleWithNanoBananaImage reports combined provider errors when both providers fail', async () => {
  await assert.rejects(
    () =>
      upscaleWithNanoBananaImage({
        imageBuffer: Buffer.from('input'),
        mimeType: 'image/png',
        config: buildConfig(),
        fetchImpl: async (url) => {
          if (String(url) === 'https://openrouter.ai/api/v1/chat/completions') {
            return new Response(
              JSON.stringify({ error: { message: 'openrouter failed hard' } }),
              { status: 500 }
            );
          }
          return new Response(
            JSON.stringify({ error: { message: 'google failed hard' } }),
            { status: 500 }
          );
        },
      }),
    /OpenRouter primary failed: openrouter failed hard; Google fallback failed: google failed hard/
  );
});

test('upscaleWithNanoBananaImage validates input before any provider call', async () => {
  let attempts = 0;

  await assert.rejects(
    () =>
      upscaleWithNanoBananaImage({
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        config: buildConfig(),
        fetchImpl: async () => {
          attempts += 1;
          throw new Error('should not be called');
        },
      }),
    /Nano Banana input image is empty/
  );

  assert.equal(attempts, 0);
});
