import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const helperModuleUrl = new URL(
  "../../web/src/lib/clover-launch-context.mjs",
  import.meta.url
);

test("shared Clover launch helper detects snake_case and camelCase launch params", async () => {
  const { buildCloverLaunchPathFromSearchParams } = await import(
    helperModuleUrl.href
  );

  assert.equal(
    buildCloverLaunchPathFromSearchParams(
      new URLSearchParams("merchant_id=merchant_123&employee_id=employee_456")
    ),
    "/clover/launch?merchant_id=merchant_123&employee_id=employee_456"
  );

  assert.equal(
    buildCloverLaunchPathFromSearchParams(
      new URLSearchParams("merchantId=merchant_123&employeeId=employee_456")
    ),
    "/clover/launch?merchantId=merchant_123&employeeId=employee_456"
  );

  assert.equal(
    buildCloverLaunchPathFromSearchParams(
      new URLSearchParams("code=oauth_code_123&state=opaque_state_456")
    ),
    null
  );

  assert.equal(
    buildCloverLaunchPathFromSearchParams(
      new URLSearchParams(
        "merchant_id=merchant_123&error=merchant_disconnected"
      )
    ),
    "/clover/launch?merchant_id=merchant_123&error=merchant_disconnected"
  );
});

test("proxy rescue redirects Clover launch context at generic entry points but skips Clover-owned routes", async () => {
  const { getCloverLaunchRescuePath } = await import(helperModuleUrl.href);

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/",
      searchParams: new URLSearchParams(
        "merchant_id=merchant_123&employee_id=employee_456&foo=bar"
      ),
    }),
    "/clover/launch?merchant_id=merchant_123&employee_id=employee_456&foo=bar"
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/clover/launch",
      searchParams: new URLSearchParams(
        "merchant_id=merchant_123&employee_id=employee_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/api/clover/callback",
      searchParams: new URLSearchParams(
        "merchant_id=merchant_123&employee_id=employee_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/clover/auth",
      searchParams: new URLSearchParams(
        "cloverLaunchPath=%2Fclover%2Flaunch%3Fmerchant_id%3Dmerchant_123%26client_id%3Dclient_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/auth/start",
      searchParams: new URLSearchParams(
        "mode=signup&cloverLaunchPath=%2Fclover%2Flaunch%3Fmerchant_id%3Dmerchant_123%26client_id%3Dclient_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/auth/callback",
      searchParams: new URLSearchParams(
        "code=workos_code_123&state=%7B%22cloverLaunchPath%22%3A%22%2Fclover%2Flaunch%3Fmerchant_id%3Dmerchant_123%22%7D"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/api/square/callback",
      searchParams: new URLSearchParams(
        "code=square_code_123&state=square_state_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/api/social/facebook/callback",
      searchParams: new URLSearchParams(
        "error=no_pages_found&state=facebook_state_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/api/social/facebook/callback",
      searchParams: new URLSearchParams(
        "error_description=no_pages_found&state=facebook_state_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/api/social/instagram/callback",
      searchParams: new URLSearchParams(
        "error=access_denied&state=instagram_state_456"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/settings",
      searchParams: new URLSearchParams("tab=social&error=no_pages_found"),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/onboarding",
      searchParams: new URLSearchParams("step=4&error=no_pages_found"),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/onboarding",
      searchParams: new URLSearchParams(
        "step=4&error=instagram_oauth_denied"
      ),
    }),
    null
  );

  assert.equal(
    getCloverLaunchRescuePath({
      method: "GET",
      pathname: "/onboarding",
      searchParams: new URLSearchParams(
        "code=workos_code_123&state=%7B%22flow%22%3A%22signup%22%7D"
      ),
    }),
    null
  );
});

test("auth start can synthesize Clover launch state from raw Clover params when cloverLaunchPath is absent", async () => {
  const { resolveAuthStartCloverLaunchPath } = await import(helperModuleUrl.href);

  assert.equal(
    resolveAuthStartCloverLaunchPath(
      new URLSearchParams("merchant_id=merchant_123&employee_id=employee_456")
    ),
    "/clover/launch?merchant_id=merchant_123&employee_id=employee_456"
  );

  assert.equal(
    resolveAuthStartCloverLaunchPath(
      new URLSearchParams(
        "cloverLaunchPath=%2Fclover%2Flaunch%3Fmerchant_id%3Dmerchant_123"
      )
    ),
    "/clover/launch?merchant_id=merchant_123"
  );

  assert.equal(resolveAuthStartCloverLaunchPath(new URLSearchParams()), null);
});

test("Clover launch context can be recovered from the WorkOS return state after signup", async () => {
  const { recoverCloverLaunchPathFromReturnState } = await import(
    helperModuleUrl.href
  );

  const searchParams = new URLSearchParams(
    "code=01KM2ASY86Q977B6VCWHMBEVQP&state=eyJyZXR1cm5QYXRobmFtZSI6Ii9hdXRoL2Jvb3RzdHJhcCJ9.%7B%22flow%22%3A%22signup%22%2C%22cloverLaunchPath%22%3A%22%2Fclover%2Flaunch%3Fmerchant_id%3DJ2X84356STE81%26client_id%3DM4AR6CC0KA4RE%22%2C%22cloverTraceId%22%3A%2213419b81-9154-4eeb-8b9d-5a6b17b23551%22%7D"
  );

  assert.equal(
    recoverCloverLaunchPathFromReturnState(searchParams),
    "/clover/launch?merchant_id=J2X84356STE81&client_id=M4AR6CC0KA4RE"
  );
});

test("Clover launch path builder merges recovered merchant context with the live WorkOS return code and state", async () => {
  const { buildCloverLaunchPathFromSearchParams } = await import(
    helperModuleUrl.href
  );

  const searchParams = new URLSearchParams(
    "code=01KM2ASY86Q977B6VCWHMBEVQP&state=eyJyZXR1cm5QYXRobmFtZSI6Ii9hdXRoL2Jvb3RzdHJhcCJ9.%7B%22flow%22%3A%22signup%22%2C%22cloverLaunchPath%22%3A%22%2Fclover%2Flaunch%3Fmerchant_id%3DJ2X84356STE81%26client_id%3DM4AR6CC0KA4RE%22%2C%22cloverTraceId%22%3A%2213419b81-9154-4eeb-8b9d-5a6b17b23551%22%7D"
  );

  assert.equal(
    buildCloverLaunchPathFromSearchParams(searchParams),
    "/clover/launch?merchant_id=J2X84356STE81&client_id=M4AR6CC0KA4RE&code=01KM2ASY86Q977B6VCWHMBEVQP&state=eyJyZXR1cm5QYXRobmFtZSI6Ii9hdXRoL2Jvb3RzdHJhcCJ9.%7B%22flow%22%3A%22signup%22%2C%22cloverLaunchPath%22%3A%22%2Fclover%2Flaunch%3Fmerchant_id%3DJ2X84356STE81%26client_id%3DM4AR6CC0KA4RE%22%2C%22cloverTraceId%22%3A%2213419b81-9154-4eeb-8b9d-5a6b17b23551%22%7D"
  );
});

test("Clover launch page reuses recovered merchant context and rebuilds callback state", async () => {
  const pageSource = await fs.readFile("web/src/app/clover/launch/page.tsx", "utf8");

  assert.ok(pageSource.includes("buildCloverLaunchPathFromSearchParams"));
  assert.ok(pageSource.includes("buildCloverCallbackState"));
  assert.ok(pageSource.includes("parsePosConnectState"));
});

test("proxy logs a focused Clover rescue redirect event", async () => {
  const proxySource = await fs.readFile("web/src/proxy.ts", "utf8");

  assert.ok(
    proxySource.includes("proxy_clover_launch_rescue_redirect"),
    "proxy should emit an explicit Clover rescue redirect event for hosted verification"
  );
});

test("auth start logs when Clover launch params are present but no recoverable launch path can be built", async () => {
  const routeSource = await fs.readFile("web/src/app/auth/start/route.ts", "utf8");

  assert.ok(
    routeSource.includes("auth_start_clover_context_missing"),
    "auth/start should emit an explicit warning event when Clover context is present but cannot be recovered"
  );
});
