import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

function createJsonResponse({
  ok,
  status = ok ? 200 : 400,
  headers = {},
  body,
  jsonError,
}) {
  const normalizedHeaders = new Map(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    ok,
    status,
    headers: {
      get(name) {
        return normalizedHeaders.get(String(name).toLowerCase()) ?? null;
      },
    },
    json: async () => {
      if (jsonError) throw jsonError;
      return body;
    },
  };
}

async function loadInstagramLongLivedTokenHelpers(fetchImpl) {
  const routeContent = await fs.readFile(
    "web/src/app/api/social/instagram/callback/route.ts",
    "utf-8"
  );

  const normalizeMatch = routeContent.match(
    /function normalizeNonEmptyString\(value: unknown\): string \| null \{[\s\S]*?\n\}/
  );
  const retryMatch = routeContent.match(
    /function shouldRetryInstagramLongLivedTokenAsGet\(data: unknown\): boolean \{[\s\S]*?\n\}/
  );
  const exchangeMatch = routeContent.match(
    /async function exchangeInstagramLongLivedToken\([\s\S]*?\n\}(?=\n\nasync function ensureInstagramAppWebhookFields)/
  );

  assert.ok(
    normalizeMatch,
    "Expected normalizeNonEmptyString to exist in the callback route"
  );
  assert.ok(
    retryMatch,
    "Expected shouldRetryInstagramLongLivedTokenAsGet to exist in the callback route"
  );
  assert.ok(
    exchangeMatch,
    "Expected exchangeInstagramLongLivedToken to exist in the callback route"
  );

  const executableSource = [
    normalizeMatch[0],
    retryMatch[0],
    exchangeMatch[0],
  ]
    .join("\n\n")
    .replace(
      /function normalizeNonEmptyString\(value: unknown\): string \| null \{/,
      "function normalizeNonEmptyString(value) {"
    )
    .replace(
      /function shouldRetryInstagramLongLivedTokenAsGet\(data: unknown\): boolean \{/,
      "function shouldRetryInstagramLongLivedTokenAsGet(data) {"
    )
    .replace(
      /async function exchangeInstagramLongLivedToken\(\s*shortLivedToken: string,\s*instagramAppSecret: string\s*\): Promise<\{[\s\S]*?\}> \{/,
      "async function exchangeInstagramLongLivedToken(shortLivedToken, instagramAppSecret) {"
    )
    .replace(
      /const readJsonBody = async \(\s*response: Response\s*\): Promise<\{[\s\S]*?\}> => \{/,
      "const readJsonBody = async (response) => {"
    )
    .replace(
      /return \(await response\.json\(\)\) as \{[\s\S]*?\};/,
      "return await response.json();"
    )
    .replace(
      /const longLivedData = \(await longLivedResponse\.json\(\)\) as \{[\s\S]*?\};/,
      "const longLivedData = await longLivedResponse.json();"
    )
    .replace(
      /const fallbackGetData = \(await fallbackGetResponse\.json\(\)\) as \{[\s\S]*?\};/,
      "const fallbackGetData = await fallbackGetResponse.json();"
    );

  const context = {
    fetch: fetchImpl,
    URL,
    URLSearchParams,
    module: { exports: {} },
    exports: {},
  };
  context.exports = context.module.exports;

  vm.runInNewContext(
    `${executableSource}
module.exports = {
  exchangeInstagramLongLivedToken,
  shouldRetryInstagramLongLivedTokenAsGet,
};`,
    context
  );

  return context.module.exports;
}

describe("Instagram callback long-lived token exchange", () => {
  it("retries with a form-encoded POST when Meta rejects the documented GET exchange", async () => {
    const calls = [];
    const { exchangeInstagramLongLivedToken } =
      await loadInstagramLongLivedTokenHelpers(async (url, options = {}) => {
        calls.push({ url, options });

        if (calls.length === 1) {
          return createJsonResponse({
            ok: false,
            body: {
              error: {
                message: "Unsupported request - method type: get",
              },
            },
          });
        }

        return createJsonResponse({
          ok: true,
          body: {
            access_token: "long-lived-token",
          },
        });
      });

    const result = await exchangeInstagramLongLivedToken(
      "short-lived-token",
      "instagram-secret"
    );

    assert.equal(result.longLivedData.access_token, "long-lived-token");
    assert.equal(calls.length, 2);

    assert.match(
      calls[0].url,
      /https:\/\/graph\.instagram\.com\/access_token\?/,
      "The first exchange attempt should use Meta's documented GET endpoint"
    );
    assert.equal(
      calls[0].options.method ?? "GET",
      "GET",
      "The first exchange attempt should use GET"
    );

    assert.equal(
      calls[1].options.method,
      "POST",
      "The fallback exchange attempt should use POST"
    );
    assert.equal(
      calls[1].options.headers["Content-Type"],
      "application/x-www-form-urlencoded"
    );
    assert.equal(
      String(calls[1].options.body),
      new URLSearchParams({
        grant_type: "ig_exchange_token",
        client_secret: "instagram-secret",
        access_token: "short-lived-token",
      }).toString()
    );
  });

  it("replays POST redirects manually so the exchange method cannot be downgraded to GET", async () => {
    const calls = [];
    const { exchangeInstagramLongLivedToken } =
      await loadInstagramLongLivedTokenHelpers(async (url, options = {}) => {
        calls.push({ url, options });

        if (calls.length === 1) {
          return createJsonResponse({
            ok: false,
            body: {
              error: {
                message: "Unsupported request - method type: get",
              },
            },
          });
        }

        if (calls.length === 2) {
          return createJsonResponse({
            ok: false,
            status: 302,
            headers: {
              location: "https://graph.instagram.com/access_token/redirected",
            },
            jsonError: new SyntaxError("Unexpected end of JSON input"),
          });
        }

        return createJsonResponse({
          ok: true,
          body: {
            access_token: "redirect-proof-token",
          },
        });
      });

    const result = await exchangeInstagramLongLivedToken(
      "short-lived-token",
      "instagram-secret"
    );

    assert.equal(result.longLivedData.access_token, "redirect-proof-token");
    assert.equal(calls.length, 3);
    assert.equal(
      calls[1].options.redirect,
      "manual",
      "POST retries should inspect redirect responses instead of auto-following them"
    );
    assert.equal(calls[2].url, "https://graph.instagram.com/access_token/redirected");
    assert.equal(calls[2].options.method, "POST");
    assert.equal(
      String(calls[2].options.body),
      new URLSearchParams({
        grant_type: "ig_exchange_token",
        client_secret: "instagram-secret",
        access_token: "short-lived-token",
      }).toString()
    );
  });
});
