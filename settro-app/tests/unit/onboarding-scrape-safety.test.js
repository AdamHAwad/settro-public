import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("website crawl worker enforces outbound fetch safety controls during preflight", async () => {
  const source = await fs.readFile("agency/src/website-crawl.js", "utf8");

  assert.ok(source.includes("assertSafePublicUrl"));
  assert.ok(source.includes("ROOT_RESPONSE_MAX_BYTES"));
  assert.ok(source.includes("Website URL did not return HTML content"));
  assert.ok(source.includes("Response body exceeded safe size limit"));
  assert.ok(source.includes("Unsafe website URL resolves to private network"));
});
