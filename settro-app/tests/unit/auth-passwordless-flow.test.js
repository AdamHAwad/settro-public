import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("auth confirm route still supports legacy Supabase recovery/email links", async () => {
  const route = await fs.readFile(
    "web/src/app/auth/confirm/route.ts",
    "utf8"
  );

  assert.ok(route.includes("new Set([\"email\", \"recovery\"])"));
  assert.ok(route.includes("supabase.auth.verifyOtp"));
  assert.ok(route.includes("token_hash: tokenHash"));
  assert.ok(route.includes("return new URL(\"/update-password\", origin)"));
  assert.ok(route.includes("invalid_or_expired_link"));
});

test("auth start route launches WorkOS hosted auth with signup state", async () => {
  const route = await fs.readFile(
    "web/src/app/auth/start/route.ts",
    "utf8"
  );

  assert.ok(route.includes("getSignInUrl"));
  assert.ok(route.includes("getSignUpUrl"));
  assert.ok(route.includes("restaurantName"));
  assert.ok(route.includes("referralCode"));
  assert.ok(route.includes("buildMobileAuthBootstrapReturnTo"));
  assert.ok(route.includes('const returnTo = mobileReturnTo || "/auth/bootstrap";'));
});

test("WorkOS callback persists custom auth state before bootstrap redirect", async () => {
  const route = await fs.readFile(
    "web/src/app/auth/callback/route.ts",
    "utf8"
  );

  assert.ok(route.includes("handleAuth"));
  assert.ok(route.includes("baseURL: getAppBaseUrl()"));
  assert.ok(route.includes("returnPathname: \"/auth/bootstrap\""));
  assert.ok(route.includes("persistWorkOSStateCookie"));
});

test("proxy routing allows forgot password publicly and protects update password", async () => {
  const routing = await fs.readFile(
    "web/src/lib/auth/proxy-routing.ts",
    "utf8"
  );

  assert.ok(routing.includes("\"/forgot-password\""));
  assert.ok(routing.includes("\"/update-password\""));
});

test("proxy routing keeps /demo-request public despite the protected /demo route", async () => {
  const routing = await fs.readFile(
    "web/src/lib/auth/proxy-routing.ts",
    "utf8"
  );

  assert.ok(routing.includes("function matchesPathPrefix(pathname: string, prefix: string)"));
  assert.ok(routing.includes("pathname === prefix || pathname.startsWith(`${prefix}/`)"));
  assert.ok(!routing.includes("pathname.startsWith(path)"));
});

test("login page launches WorkOS hosted sign-in and keeps recovery entry point", async () => {
  const loginPage = await fs.readFile(
    "web/src/app/(auth)/login/page.tsx",
    "utf8"
  );

  assert.ok(loginPage.includes("redirect(\"/auth/start?mode=signin\")"));
  assert.ok(loginPage.includes("href=\"/forgot-password\""));
  assert.ok(loginPage.includes("invalid_or_expired_link"));
  assert.ok(loginPage.includes("password_updated"));
  assert.ok(loginPage.includes("Google, and magic code"));
});

test("register page redirects signed-out users into WorkOS signup and keeps signed-in setup path", async () => {
  const registerPage = await fs.readFile(
    "web/src/app/(auth)/register/page.tsx",
    "utf8"
  );

  assert.ok(registerPage.includes("const auth = await withAuth()"));
  assert.ok(registerPage.includes("if (!auth.user)"));
  assert.ok(registerPage.includes("params.set(\"mode\", \"signup\")"));
  assert.ok(registerPage.includes("redirect(`/auth/start?${params.toString()}`)"));
  assert.ok(registerPage.includes("RegisterSetupForm"));
});

test("signup bootstrap preserves referral codes when it sends users back to register", async () => {
  const bootstrap = await fs.readFile(
    "web/src/lib/auth/workos-bootstrap.ts",
    "utf8"
  );

  assert.ok(bootstrap.includes("function getRegisterRedirectTarget(signUpState: WorkOSAuthState)"));
  assert.ok(bootstrap.includes('params.set("ref", referralCode)'));
  assert.ok(bootstrap.includes('params.set("cloverLaunchPath", cloverLaunchPath)'));
  assert.ok(bootstrap.includes('return query ? `/register?${query}` : "/register"'));
});

test("update-password page updates password and globally signs out", async () => {
  const page = await fs.readFile(
    "web/src/app/(auth)/update-password/page.tsx",
    "utf8"
  );

  assert.ok(page.includes("supabase.auth.updateUser"));
  assert.ok(page.includes("scope: \"global\""));
  assert.ok(page.includes("login?notice=password_updated"));
  assert.ok(page.includes("Use a different password than one you've used before."));
  assert.ok(page.includes("same_password"));
});
