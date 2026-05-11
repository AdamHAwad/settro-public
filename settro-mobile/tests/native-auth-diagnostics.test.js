const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const authenticatorSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/Services/WorkOSAuthenticator.swift"
);
const apiClientSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/Services/SettroAPIClient.swift"
);
const appModelSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/App/AppModel.swift"
);

test("native auth flow includes stage-level diagnostics on iOS without logging secrets", async () => {
  const authenticatorSource = await fs.readFile(authenticatorSourcePath, "utf8");
  const apiClientSource = await fs.readFile(apiClientSourcePath, "utf8");
  const appModelSource = await fs.readFile(appModelSourcePath, "utf8");

  assert.match(authenticatorSource, /Native auth stage=authorize_request_start/);
  assert.match(authenticatorSource, /Native auth stage=authorize_request_succeeded/);
  assert.match(authenticatorSource, /Native auth stage=browser_session_start/);
  assert.match(authenticatorSource, /Native auth stage=browser_callback_received/);
  assert.match(authenticatorSource, /Native auth stage=token_exchange_start/);
  assert.match(authenticatorSource, /Native auth stage=token_exchange_succeeded/);
  assert.match(apiClientSource, /API transport failed requestID=/);
  assert.match(apiClientSource, /API request failed requestID=/);
  assert.match(apiClientSource, /API decode failed requestID=/);
  assert.match(appModelSource, /Native auth failed:/);
  assert.match(authenticatorSource, /traceID=/);
  assert.doesNotMatch(authenticatorSource, /privacy: \.public\)\s*.*codeVerifier/);
  assert.doesNotMatch(authenticatorSource, /privacy: \.public\)\s*.*refreshToken/);
});
