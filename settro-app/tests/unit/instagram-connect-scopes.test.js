import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "fs/promises";

describe("Instagram connect OAuth scopes", () => {
  it("requests only the approved Instagram scopes", async () => {
    const route = await fs.readFile(
      "web/src/app/api/social/instagram/connect/route.ts",
      "utf-8"
    );

    assert.ok(route.includes('"instagram_business_basic"'));
    assert.ok(route.includes('"instagram_business_manage_messages"'));
    assert.ok(route.includes('"instagram_business_content_publish"'));
    assert.ok(!route.includes("instagram_business_manage_comments"));
    assert.ok(!route.includes("instagram_business_manage_insights"));
  });
});
