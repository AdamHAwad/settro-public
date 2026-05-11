import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

describe("native mobile auth handoff", () => {
  it("routes auth start requests with a callback target through mobile bootstrap", async () => {
    const source = await fs.readFile(
      "web/src/app/auth/start/route.ts",
      "utf8"
    );

    assert.ok(source.includes('request.nextUrl.searchParams.get("callbackTarget")'));
    assert.ok(source.includes("buildMobileAuthBootstrapReturnTo"));
    assert.ok(source.includes('const returnTo = mobileReturnTo || "/auth/bootstrap";'));
  });

  it("defines the mobile callback helper module for custom schemes", async () => {
    const source = await fs.readFile(
      "web/src/lib/auth/mobile-callback-target.mjs",
      "utf8"
    );

    assert.ok(source.includes('"settrostudio"'));
    assert.ok(source.includes('new URL("/auth/mobile/bootstrap", APP_URL_FALLBACK)'));
    assert.ok(source.includes("appendMobileAuthCallbackParams"));
  });

  it("provides a mobile bootstrap route that returns the access token to the app", async () => {
    const source = await fs.readFile(
      "web/src/app/auth/mobile/bootstrap/route.ts",
      "utf8"
    );

    assert.ok(source.includes("withAuth({ ensureSignedIn: true })"));
    assert.ok(source.includes("consumeWorkOSStateCookie"));
    assert.ok(source.includes("appendMobileAuthCallbackParams"));
    assert.ok(source.includes("access_token"));
  });

  it("accepts bearer-auth mobile requests when bootstrapping the native session", async () => {
    const authSource = await fs.readFile(
      "web/src/lib/auth/server-auth.ts",
      "utf8"
    );
    const sessionRoute = await fs.readFile(
      "web/src/app/api/mobile/session/route.ts",
      "utf8"
    );
    const serverClient = await fs.readFile(
      "web/src/lib/supabase/server.ts",
      "utf8"
    );

    assert.ok(authSource.includes('source: "bearer"'));
    assert.ok(authSource.includes('headerStore.get("authorization")'));
    assert.ok(serverClient.includes('auth.source === "bearer"'));
    assert.ok(sessionRoute.includes("checkStudioAccess"));
  });
});
