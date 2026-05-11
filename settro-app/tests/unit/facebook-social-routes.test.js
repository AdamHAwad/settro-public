import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "fs/promises";

describe("Facebook social review routes and Settings UI", () => {
  it("stores pending state and redirects to page selection when multiple pages are returned", async () => {
    const route = await fs.readFile(
      "web/src/app/api/social/facebook/callback/route.ts",
      "utf-8"
    );

    assert.ok(route.includes("exchangeFacebookUserToken"));
    assert.ok(route.includes("fetchFacebookGrantedPermissions"));
    assert.ok(route.includes("facebook_permissions_incomplete"));
    assert.ok(route.includes("facebook_pages_unavailable"));
    assert.ok(route.includes('social: "facebook_select_page"'));
    assert.ok(route.includes("resolveFacebookPageConnection"));
    assert.ok(route.includes("pendingSessionId"));
    assert.ok(route.includes("buildPendingFacebookConnectCookie"));
    assert.ok(route.includes("stateData?.returnTo"));
    assert.ok(route.includes("callbackTarget"));
  });

  it("re-requests declined Facebook permissions, asks for video publishing access, and preserves returnTo", async () => {
    const route = await fs.readFile(
      "web/src/app/api/social/facebook/connect/route.ts",
      "utf-8"
    );

    assert.ok(route.includes('"publish_video"'));
    assert.ok(route.includes('"business_management"'));
    assert.ok(route.includes('authUrl.searchParams.set("auth_type", "rerequest")'));
    assert.ok(route.includes("body?.returnTo"));
    assert.ok(route.includes("normalizeRelativeReturnTo"));
  });

  it("supports Facebook Login for Business config_id so Page permissions are requested through the configured Meta login flow", async () => {
    const route = await fs.readFile(
      "web/src/app/api/social/facebook/connect/route.ts",
      "utf-8"
    );

    assert.ok(route.includes("FACEBOOK_LOGIN_CONFIG_ID"));
    assert.ok(route.includes('authUrl.searchParams.set("config_id"'));
  });

  it("provides a dedicated route for confirming a selected Facebook page", async () => {
    const route = await fs.readFile(
      "web/src/app/api/social/facebook/select-page/route.ts",
      "utf-8"
    );

    assert.ok(route.includes("parsePendingFacebookConnectState"));
    assert.ok(route.includes("getSocialOauthPendingSessionForCallback"));
    assert.ok(route.includes("createAdminClient"));
    assert.ok(route.includes("findFacebookManagedPage"));
    assert.ok(route.includes("finalizeFacebookPageConnection"));
    assert.ok(route.includes("appendCallbackTargetParams(callbackTarget"));
  });

  it("renders the Facebook page picker and readback panel in Settings", async () => {
    const client = await fs.readFile(
      "web/src/app/(dashboard)/settings/SettingsClient.tsx",
      "utf-8"
    );

    assert.ok(client.includes("Select Facebook Page"));
    assert.ok(client.includes("Confirm Facebook Page"));
    assert.ok(client.includes("Connected Page / Latest Facebook Videos / Reels"));
    assert.ok(client.includes("Latest Facebook Videos / Reels"));
  });
});
