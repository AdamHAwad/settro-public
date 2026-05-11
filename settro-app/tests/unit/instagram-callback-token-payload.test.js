import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

async function loadInstagramTokenHelpers() {
  const routeContent = await fs.readFile(
    "web/src/app/api/social/instagram/callback/route.ts",
    "utf-8"
  );

  const start = routeContent.indexOf("type InstagramTokenPayload");
  const end = routeContent.indexOf(
    "function shouldRetryInstagramLongLivedTokenAsGet"
  );

  assert.notEqual(
    start,
    -1,
    "Expected Instagram token payload helpers to exist in the callback route"
  );
  assert.notEqual(
    end,
    -1,
    "Expected Instagram token payload helpers to exist before long-lived token logic"
  );

  const helperSource = routeContent.slice(start, end);
  const executableSource = helperSource
    .replace(/type InstagramTokenPayload = \{[\s\S]*?\};\n\n/, "")
    .replace(
      /function normalizeNonEmptyString\(value: unknown\): string \| null \{/,
      "function normalizeNonEmptyString(value) {"
    )
    .replace(
      /function normalizeInstagramUserId\(value: unknown\): string \| null \{/,
      "function normalizeInstagramUserId(value) {"
    )
    .replace(
      /function extractInstagramTokenPayload\(tokenData: unknown\): \{[\s\S]*?\} \{/,
      "function extractInstagramTokenPayload(tokenData) {"
    )
    .replace(
      /const directPayload = tokenData as InstagramTokenPayload & \{\s*data\?: unknown;\s*\};/,
      "const directPayload = tokenData;"
    )
    .replace(
      /const nestedPayload = entry as InstagramTokenPayload;/,
      "const nestedPayload = entry;"
    );

  const context = {
    module: { exports: {} },
    exports: {},
  };
  context.exports = context.module.exports;

  vm.runInNewContext(
    `${executableSource}
module.exports = { normalizeNonEmptyString, extractInstagramTokenPayload };`,
    context
  );
  return context.module.exports;
}

describe("Instagram callback token payload extraction", () => {
  it("accepts a numeric top-level user_id from Instagram's token exchange response", async () => {
    const { extractInstagramTokenPayload } =
      await loadInstagramTokenHelpers();

    const payload = extractInstagramTokenPayload({
      access_token: "short-lived-token",
      permissions: "instagram_business_basic",
      user_id: 123456789,
    });

    assert.equal(payload.shortLivedToken, "short-lived-token");
    assert.equal(payload.instagramUserId, "123456789");
  });
});
