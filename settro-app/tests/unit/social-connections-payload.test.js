import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildRestaurantSocialConnections } from "../../web/src/lib/social-connections.mjs";

describe("restaurant social connection payloads", () => {
  it("builds nested mobile-friendly channel connection summaries", () => {
    const payload = buildRestaurantSocialConnections({
      instagram_account_id: "ig_123",
      instagram_access_token: "token_ig",
      instagram_business_account_id: "biz_123",
      facebook_page_id: "fb_123",
      facebook_page_name: "Big Chungus Diner",
      facebook_page_access_token: "token_fb",
    });

    assert.deepEqual(payload, {
      instagram: {
        connected: true,
        displayName: "ig_123",
        accountId: "ig_123",
        businessAccountId: "biz_123",
        needsReconnect: false,
      },
      facebook: {
        connected: true,
        displayName: "Big Chungus Diner",
        pageId: "fb_123",
        needsReconnect: false,
      },
    });
  });

  it("marks reconnect when a social identity exists but its token is missing", () => {
    const payload = buildRestaurantSocialConnections({
      instagram_account_id: "ig_123",
      instagram_access_token: null,
      instagram_business_account_id: null,
      facebook_page_id: "fb_123",
      facebook_page_name: "Big Chungus Diner",
      facebook_page_access_token: null,
    });

    assert.deepEqual(payload, {
      instagram: {
        connected: false,
        displayName: "ig_123",
        accountId: "ig_123",
        businessAccountId: null,
        needsReconnect: true,
      },
      facebook: {
        connected: false,
        displayName: "Big Chungus Diner",
        pageId: "fb_123",
        needsReconnect: true,
      },
    });
  });
});
