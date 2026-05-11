import test from "node:test";
import assert from "node:assert/strict";

import {
  completeOpenRouterJson,
  completeOpenRouterText,
} from "../../web/src/lib/ai-employee/openrouter.ts";

test("completeOpenRouterText uses low reasoning for GPT-5.4 Mini and omits temperature", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const requests = [];

  global.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body || "{}")));
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: "ok",
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";

  try {
    const result = await completeOpenRouterText({
      model: "openai/gpt-5.4-mini",
      messages: [
        {
          role: "user",
          content: "hello",
        },
      ],
      temperature: 0.2,
      maxTokens: 123,
    });

    assert.equal(result, "ok");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].model, "openai/gpt-5.4-mini");
    assert.equal(requests[0].max_tokens, 123);
    assert.deepEqual(requests[0].reasoning, {
      effort: "low",
    });
    assert.equal("temperature" in requests[0], false);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
  }
});

test("completeOpenRouterJson preserves temperature for non-GPT-5.4 Mini models", async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const requests = [];

  global.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body || "{}")));
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: "ok",
              }),
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  process.env.OPENROUTER_API_KEY = "test-openrouter-key";

  try {
    const result = await completeOpenRouterJson({
      model: "openai/gpt-4.1-mini",
      messages: [
        {
          role: "user",
          content: "hello",
        },
      ],
      temperature: 0.3,
      maxTokens: 77,
    });

    assert.deepEqual(result, {
      answer: "ok",
    });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].model, "openai/gpt-4.1-mini");
    assert.equal(requests[0].temperature, 0.3);
    assert.equal("reasoning" in requests[0], false);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = originalApiKey;
    }
  }
});
