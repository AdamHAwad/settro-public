import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("Clover reviewer diagnostics are wired through the full reviewer redirect path", async () => {
  const [
    loggingModule,
    traceModule,
    authPaths,
    launchPage,
    authStart,
    authCallback,
    authBootstrap,
    registerRoute,
    workosBootstrap,
    proxy,
    cloverCallback,
  ] = await Promise.all([
    fs.readFile("web/src/lib/clover-review-logging.ts", "utf8"),
    fs.readFile("web/src/lib/clover-review-trace.ts", "utf8"),
    fs.readFile("web/src/lib/clover-auth-paths.ts", "utf8"),
    fs.readFile("web/src/app/clover/launch/page.tsx", "utf8"),
    fs.readFile("web/src/app/auth/start/route.ts", "utf8"),
    fs.readFile("web/src/app/auth/callback/route.ts", "utf8"),
    fs.readFile("web/src/app/auth/bootstrap/route.ts", "utf8"),
    fs.readFile("web/src/app/api/register/route.ts", "utf8"),
    fs.readFile("web/src/lib/auth/workos-bootstrap.ts", "utf8"),
    fs.readFile("web/src/proxy.ts", "utf8"),
    fs.readFile("web/src/app/api/clover/callback/route.ts", "utf8"),
  ]);

  assert.ok(loggingModule.includes("export function logCloverReviewEvent"));
  assert.ok(loggingModule.includes("CLOVER_REVIEW_TRACE_QUERY_PARAM"));
  assert.ok(traceModule.includes("export async function persistCloverReviewTraceCookie"));
  assert.ok(traceModule.includes("export async function getOrCreateCloverReviewTraceId"));

  assert.ok(authPaths.includes("cloverTrace"));

  assert.ok(launchPage.includes("launch_entry"));
  assert.ok(launchPage.includes("launch_redirect_auth_gate"));
  assert.ok(launchPage.includes("launch_redirect_connect"));
  assert.ok(launchPage.includes("launch_redirect_dashboard"));

  assert.ok(authStart.includes("auth_start_redirect"));
  assert.ok(authStart.includes("persistCloverReviewTraceCookie"));
  assert.ok(authStart.includes("cloverTraceId"));

  assert.ok(authCallback.includes("auth_callback_success"));
  assert.ok(authCallback.includes("persistCloverReviewTraceCookie"));

  assert.ok(authBootstrap.includes("auth_bootstrap_entry"));
  assert.ok(authBootstrap.includes("auth_bootstrap_result"));

  assert.ok(registerRoute.includes("register_request"));
  assert.ok(registerRoute.includes("register_result"));

  assert.ok(workosBootstrap.includes("workos_bootstrap_redirect_decision"));
  assert.ok(workosBootstrap.includes("workos_routing_state_loaded"));

  assert.ok(proxy.includes("proxy_access_decision"));

  assert.ok(cloverCallback.includes("callback_state_parsed"));
  assert.ok(cloverCallback.includes("callback_redirect"));
});
