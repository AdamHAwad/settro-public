import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("auth start persists pending Clover launch state before redirecting to hosted auth", async () => {
  const route = await fs.readFile(
    "web/src/app/auth/start/route.ts",
    "utf8"
  );

  assert.ok(route.includes("persistPendingCloverLaunchCookie"));
  assert.ok(
    route.includes("await persistPendingCloverLaunchCookie(cloverLaunchPath || null);"),
    "auth/start should persist a normalized Clover launch path and clear stale state when absent"
  );
});

test("auth bootstrap falls back to a pending Clover launch when WorkOS callback state is missing", async () => {
  const route = await fs.readFile(
    "web/src/app/auth/bootstrap/route.ts",
    "utf8"
  );

  assert.ok(route.includes("consumePendingCloverLaunchCookie"));
  assert.ok(route.includes("const pendingCloverLaunchPath = await consumePendingCloverLaunchCookie()"));
  assert.ok(
    route.includes("cloverLaunchPath: pendingCloverLaunchPath")
  );
  assert.ok(route.includes("persistPendingCloverLaunchCookie(pendingCloverLaunchPath)"));
});

test("cross-site Clover auth helper cookies use a production-safe SameSite policy for hosted auth returns", async () => {
  const cookieModule = await fs.readFile(
    "web/src/lib/auth/workos-state-cookie.ts",
    "utf8"
  );

  assert.ok(
    cookieModule.includes("process.env.NODE_ENV === \"production\" ? \"none\" : \"lax\""),
    "hosted Clover/WorkOS auth should use SameSite=None in production so launch recovery cookies survive the cross-site return"
  );
});

test("WorkOS bootstrap prioritizes Clover launch continuation before generic register fallback", async () => {
  const bootstrap = await fs.readFile(
    "web/src/lib/auth/workos-bootstrap.ts",
    "utf8"
  );

  const cloverLaunchBranch = bootstrap.indexOf("if (signupState.cloverLaunchPath)");
  const registerFallbackBranch = bootstrap.indexOf("if (!routingState)");

  assert.notEqual(cloverLaunchBranch, -1);
  assert.notEqual(registerFallbackBranch, -1);
  assert.ok(
    cloverLaunchBranch < registerFallbackBranch,
    "Clover launch continuation should happen before generic register fallback"
  );
});

test("WorkOS bootstrap surfaces restaurant routing query errors instead of silently treating them as missing routing state", async () => {
  const bootstrap = await fs.readFile(
    "web/src/lib/auth/workos-bootstrap.ts",
    "utf8"
  );

  assert.ok(
    bootstrap.includes("const { data: membership, error: membershipError }"),
    "routing state lookup should capture Supabase query errors"
  );
  assert.ok(
    bootstrap.includes("if (membershipError) {\n    throw membershipError;\n  }"),
    "routing state lookup should throw when the restaurants relation query fails"
  );
});

test("register recovery sends signed-in Clover launches back into bootstrap instead of trapping them on generic setup", async () => {
  const registerPage = await fs.readFile(
    "web/src/app/(auth)/register/page.tsx",
    "utf8"
  );
  const registerRoute = await fs.readFile(
    "web/src/app/api/register/route.ts",
    "utf8"
  );

  assert.ok(registerPage.includes("peekPendingCloverLaunchCookie"));
  assert.ok(registerPage.includes("initialCloverLaunchPath={cloverLaunchPath}"));
  assert.ok(registerPage.includes("params.set(\"cloverLaunchPath\", cloverLaunchPath)"));
  assert.ok(registerRoute.includes("consumePendingCloverLaunchCookie"));
  assert.ok(registerRoute.includes("normalizeCloverLaunchPath(cloverLaunchPath)"));
  assert.ok(registerRoute.includes("cloverLaunchPath: normalizedCloverLaunchPath || undefined"));
});
