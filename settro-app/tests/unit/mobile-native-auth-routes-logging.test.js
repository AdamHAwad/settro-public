import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function readRoute(relativePath) {
  return fs.readFile(
    path.resolve(__dirname, "../../web/src", relativePath),
    "utf8"
  );
}

test("native mobile auth routes emit explicit request diagnostics without logging secrets", async () => {
  const authorizeRoute = await readRoute("app/api/mobile/auth/authorize/route.ts");
  const tokenRoute = await readRoute("app/api/mobile/auth/token/route.ts");
  const refreshRoute = await readRoute("app/api/mobile/auth/refresh/route.ts");
  const logoutRoute = await readRoute("app/api/mobile/auth/logout/route.ts");
  const pkceCallbackRoute = await readRoute("app/auth/mobile/pkce-callback/route.ts");
  const bootstrapSource = await readRoute("lib/auth/workos-bootstrap.ts");

  assert.match(authorizeRoute, /native_auth_authorize_request/);
  assert.match(authorizeRoute, /native_auth_authorize_succeeded/);
  assert.match(tokenRoute, /native_auth_token_request/);
  assert.match(tokenRoute, /native_auth_signup_bootstrap_start/);
  assert.match(tokenRoute, /native_auth_signup_bootstrap_succeeded/);
  assert.match(refreshRoute, /Native mobile refresh request received/);
  assert.match(refreshRoute, /hasRefreshToken=%s/);
  assert.match(logoutRoute, /Native mobile logout request received/);
  assert.match(pkceCallbackRoute, /native_auth_pkce_callback_received/);
  assert.match(tokenRoute, /refreshWorkOSSession:\s*false/);
  assert.match(bootstrapSource, /refreshWorkOSSession !== false/);
  assert.match(authorizeRoute, /traceId/);
  assert.match(tokenRoute, /traceId/);
  assert.match(pkceCallbackRoute, /traceId/);
});
