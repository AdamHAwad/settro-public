const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const authenticatorSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/Services/WorkOSAuthenticator.swift"
);

test("WorkOSAuthenticator uses native PKCE code exchange instead of direct access-token callback parsing", async () => {
  const source = await fs.readFile(authenticatorSourcePath, "utf8");
  const workOSAuthenticatorMatch = source.match(
    /final class WorkOSAuthenticator[\s\S]*?^}\n\n@MainActor\nfinal class FacebookNativeAuthenticator/m
  );

  assert.ok(
    workOSAuthenticatorMatch,
    "Expected to find the WorkOSAuthenticator implementation block."
  );

  const workOSAuthenticatorSource = workOSAuthenticatorMatch[0];

  assert.match(workOSAuthenticatorSource, /startNativeAuthorization/);
  assert.match(workOSAuthenticatorSource, /exchangeNativeAuthorizationCode/);
  assert.match(workOSAuthenticatorSource, /codeChallenge/);
  assert.match(workOSAuthenticatorSource, /codeVerifier/);
  assert.match(workOSAuthenticatorSource, /guard let code = callbackPayload\.code/);
  assert.match(workOSAuthenticatorSource, /guard callbackPayload\.state == transaction\.state/);
  assert.doesNotMatch(workOSAuthenticatorSource, /missingAccessToken/);
});
