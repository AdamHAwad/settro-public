import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "fs/promises";

describe("native Settro Studio mobile support", () => {
  it("adds a shared server auth resolver that accepts bearer tokens", async () => {
    const source = await fs.readFile(
      "web/src/lib/auth/server-auth.ts",
      "utf-8"
    );

    assert.ok(source.includes('source: "bearer"'));
    assert.ok(source.includes('headerStore.get("authorization")'));
    assert.ok(source.includes("jwtVerify(accessToken, getWorkOSJwks())"));
    assert.ok(source.includes("workos.userManagement.getUser"));
  });

  it("routes native auth through a dedicated mobile bootstrap handoff", async () => {
    const authStartRoute = await fs.readFile(
      "web/src/app/auth/start/route.ts",
      "utf-8"
    );
    const mobileBootstrapRoute = await fs.readFile(
      "web/src/app/auth/mobile/bootstrap/route.ts",
      "utf-8"
    );

    assert.ok(authStartRoute.includes("callbackTarget"));
    assert.ok(authStartRoute.includes("buildMobileAuthBootstrapReturnTo"));
    assert.ok(mobileBootstrapRoute.includes("bootstrapWorkOSUser"));
    assert.ok(mobileBootstrapRoute.includes("auth.accessToken"));
    assert.ok(mobileBootstrapRoute.includes("appendMobileAuthCallbackParams"));
  });

  it("bridges bearer-auth mobile requests through the admin Supabase client", async () => {
    const serverClientSource = await fs.readFile(
      "web/src/lib/supabase/server.ts",
      "utf-8"
    );

    assert.ok(serverClientSource.includes('auth.source === "bearer"'));
    assert.ok(serverClientSource.includes("createAdminClient()"));
  });

  it("exposes dedicated mobile session and device registration routes", async () => {
    const sessionRoute = await fs.readFile(
      "web/src/app/api/mobile/session/route.ts",
      "utf-8"
    );
    const deviceRoute = await fs.readFile(
      "web/src/app/api/mobile/device-registrations/route.ts",
      "utf-8"
    );
    const authorizeRoute = await fs.readFile(
      "web/src/app/api/mobile/auth/authorize/route.ts",
      "utf-8"
    );
    const tokenRoute = await fs.readFile(
      "web/src/app/api/mobile/auth/token/route.ts",
      "utf-8"
    );
    const refreshRoute = await fs.readFile(
      "web/src/app/api/mobile/auth/refresh/route.ts",
      "utf-8"
    );
    const logoutRoute = await fs.readFile(
      "web/src/app/api/mobile/auth/logout/route.ts",
      "utf-8"
    );
    const pkceCallbackRoute = await fs.readFile(
      "web/src/app/auth/mobile/pkce-callback/route.ts",
      "utf-8"
    );

    assert.ok(sessionRoute.includes("checkStudioAccess"));
    assert.ok(sessionRoute.includes("channelConnections"));
    assert.ok(sessionRoute.includes("buildRestaurantSocialConnections"));
    assert.ok(deviceRoute.includes("mobile_device_registrations"));
    assert.ok(deviceRoute.includes('platform: "ios"'));
    assert.ok(deviceRoute.includes("deviceToken"));
    assert.ok(authorizeRoute.includes("buildNativeAuthorizationUrl"));
    assert.ok(tokenRoute.includes("exchangeNativeAuthorizationCode"));
    assert.ok(refreshRoute.includes("refreshNativeAuthentication"));
    assert.ok(logoutRoute.includes("resolveServerAuth"));
    assert.ok(logoutRoute.includes("decodeJwt(auth.accessToken)"));
    assert.ok(logoutRoute.includes("revokeSession"));
    assert.ok(pkceCallbackRoute.includes("appendMobileAuthCallbackParams"));
    assert.ok(pkceCallbackRoute.includes("callbackTarget"));
  });

  it("adds native social connection read APIs and pending page selection support", async () => {
    const connectionsRoute = await fs.readFile(
      "web/src/app/api/social/connections/route.ts",
      "utf-8"
    );
    const pendingRoute = await fs.readFile(
      "web/src/app/api/social/facebook/pending/[id]/route.ts",
      "utf-8"
    );
    const selectPageRoute = await fs.readFile(
      "web/src/app/api/social/facebook/select-page/route.ts",
      "utf-8"
    );

    assert.ok(connectionsRoute.includes("instagram"));
    assert.ok(connectionsRoute.includes("facebook"));
    assert.ok(connectionsRoute.includes("buildRestaurantSocialConnections"));
    assert.ok(pendingRoute.includes("candidatePages"));
    assert.ok(selectPageRoute.includes("pendingSessionId"));
    assert.ok(selectPageRoute.includes("getSocialOauthPendingSessionForCallback"));
  });

  it("preserves callback targets for native Meta OAuth flows", async () => {
    const facebookConnect = await fs.readFile(
      "web/src/app/api/social/facebook/connect/route.ts",
      "utf-8"
    );
    const facebookCallback = await fs.readFile(
      "web/src/app/api/social/facebook/callback/route.ts",
      "utf-8"
    );
    const instagramConnect = await fs.readFile(
      "web/src/app/api/social/instagram/connect/route.ts",
      "utf-8"
    );
    const instagramCallback = await fs.readFile(
      "web/src/app/api/social/instagram/callback/route.ts",
      "utf-8"
    );

    assert.ok(facebookConnect.includes("callbackTarget"));
    assert.ok(facebookCallback.includes("pendingSessionId"));
    assert.ok(facebookCallback.includes("normalizeSocialCallbackTarget"));
    assert.ok(instagramConnect.includes("callbackTarget"));
    assert.ok(instagramCallback.includes("appendCallbackTargetParams"));
  });

  it("seeds the studio agent start route with native brief answers", async () => {
    const route = await fs.readFile(
      "web/src/app/api/studio/projects/[id]/agent/start/route.ts",
      "utf-8"
    );
    const startupHelper = await fs.readFile(
      "web/src/lib/studio-agent-start.js",
      "utf-8"
    );

    assert.ok(route.includes("buildSeededQuestionAnswers"));
    assert.ok(route.includes("selectedCreativeMode"));
    assert.ok(route.includes("seededBriefSummary"));
    assert.ok(startupHelper.includes("businessObjective"));
    assert.ok(startupHelper.includes("platformFocus"));
    assert.ok(startupHelper.includes("creativeMode"));
  });

  it("creates the mobile OAuth session and device registration tables", async () => {
    const migration = await fs.readFile(
      "supabase/migrations/20260404093000_add_mobile_social_oauth_sessions.sql",
      "utf-8"
    );

    assert.ok(migration.includes("social_oauth_pending_sessions"));
    assert.ok(migration.includes("encrypted_long_lived_user_token"));
    assert.ok(migration.includes("mobile_device_registrations"));
    assert.ok(migration.includes("device_token"));
  });
});
