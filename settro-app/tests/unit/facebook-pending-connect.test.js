import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert";
import {
  buildPendingFacebookConnectCookie,
  encodePendingFacebookConnectState,
  FACEBOOK_PENDING_CONNECT_COOKIE,
  FACEBOOK_PENDING_CONNECT_TTL_SECONDS,
  parsePendingFacebookConnectState,
} from "../../web/src/lib/facebook-pending-connect.js";

describe("Facebook pending connect cookie helper", () => {
  let originalEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
    process.env.SUPABASE_SERVICE_ROLE_KEY =
      "test-service-role-key-for-facebook-pending-state";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("round-trips an encrypted pending state payload", () => {
    const encoded = encodePendingFacebookConnectState({
      restaurantId: "restaurant-123",
      longLivedUserToken: "token-abc",
      facebookOauthUserId: "user-789",
    });

    const decoded = parsePendingFacebookConnectState(encoded, {
      restaurantId: "restaurant-123",
    });

    assert.equal(decoded.restaurantId, "restaurant-123");
    assert.equal(decoded.longLivedUserToken, "token-abc");
    assert.equal(decoded.facebookOauthUserId, "user-789");
    assert.ok(decoded.expiresAt > Date.now());

    const cookie = buildPendingFacebookConnectCookie(encoded);
    assert.equal(cookie.name, FACEBOOK_PENDING_CONNECT_COOKIE);
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.secure, true);
    assert.equal(cookie.sameSite, "strict");
    assert.equal(cookie.maxAge, FACEBOOK_PENDING_CONNECT_TTL_SECONDS);
    assert.equal(cookie.path, "/");
  });

  it("rejects expired pending state payloads", () => {
    const encoded = encodePendingFacebookConnectState({
      restaurantId: "restaurant-123",
      longLivedUserToken: "token-abc",
      expiresAt: Date.now() - 1_000,
    });

    assert.throws(
      () =>
        parsePendingFacebookConnectState(encoded, {
          restaurantId: "restaurant-123",
        }),
      /expired/i
    );
  });

  it("rejects pending state for a different restaurant", () => {
    const encoded = encodePendingFacebookConnectState({
      restaurantId: "restaurant-123",
      longLivedUserToken: "token-abc",
    });

    assert.throws(
      () =>
        parsePendingFacebookConnectState(encoded, {
          restaurantId: "restaurant-456",
        }),
      /does not match this restaurant/i
    );
  });
});
