const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const appModelSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/App/AppModel.swift"
);
const apiClientSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/Services/SettroAPIClient.swift"
);
const workOSAuthenticatorSourcePath = path.resolve(
  __dirname,
  "../SettroStudioMobile/Services/WorkOSAuthenticator.swift"
);

test("mobile Clover POS flow reuses the shared callback-target connect branch", async () => {
  const [appModelSource, workOSAuthenticatorSource, apiClientSource] = await Promise.all([
    fs.readFile(appModelSourcePath, "utf8"),
    fs.readFile(workOSAuthenticatorSourcePath, "utf8"),
    fs.readFile(apiClientSourcePath, "utf8"),
  ]);

  assert.doesNotMatch(
    appModelSource,
    /if provider == \.clover \{[\s\S]*?connectCloverPOS\(/,
    "AppModel should not special-case Clover into a separate native POS branch."
  );
  assert.match(
    appModelSource,
    /requestPOSConnectURL\(\s*provider: provider,/,
    "AppModel should request the shared POS connect URL for Clover as well as Square."
  );
  assert.match(
    apiClientSource,
    /path: "\/api\/mobile\/pos\/connect-url"/,
    "The mobile client should keep Clover on the shared mobile POS connect-url route."
  );
  assert.match(
    workOSAuthenticatorSource,
    /connect\.example\.com\/clover[\s\S]*?:\/\/pos\/clover\?provider=clover&flow=onboarding/,
    "The shared callback authenticator should continue to return Clover to the app through the standard POS callback target."
  );
});
