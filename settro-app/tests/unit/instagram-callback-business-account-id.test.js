import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "fs/promises";

describe("Instagram callback webhook id persistence", () => {
  it("captures and stores instagram_business_account_id for webhook matching", async () => {
    const route = await fs.readFile(
      "web/src/app/api/social/instagram/callback/route.ts",
      "utf-8"
    );

    assert.ok(
      route.includes('meUrl.searchParams.set("fields", "id,user_id,username")'),
      "Callback should request id,user_id,username from /me"
    );
    assert.ok(
      route.includes("fetchInstagramBusinessAccountIdFromFacebookPage"),
      "Callback should include fallback resolver via Facebook page"
    );
    assert.ok(
      route.includes("instagram_business_account_id"),
      "Callback should persist instagram_business_account_id"
    );
    assert.ok(
      route.includes("ensureInstagramAppWebhookFields"),
      "Callback should self-heal app-level Instagram webhook field subscriptions"
    );
    assert.ok(
      route.includes("INSTAGRAM_WEBHOOK_FIELDS"),
      "Callback should define required Instagram webhook fields"
    );
    assert.ok(
      route.includes("getInstagramClientId"),
      "Callback should resolve Instagram client id from environment"
    );
    assert.ok(
      route.includes("getInstagramAppSecretForClient"),
      "Callback should resolve the correct app secret for the active client id"
    );
  });
});
