const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const authenticatorSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Services/WorkOSAuthenticator.swift'
);

test('CallbackURLAuthenticator retains the web auth session for the full native sign-in flow', async () => {
  const source = await fs.readFile(authenticatorSourcePath, 'utf8');

  assert.match(
    source,
    /private var activeSession: ASWebAuthenticationSession\?/,
    'Expected CallbackURLAuthenticator to keep a strong reference to the active ASWebAuthenticationSession.'
  );
  assert.match(
    source,
    /private var activeAnchorProvider: AuthenticationAnchorProvider\?/,
    'Expected CallbackURLAuthenticator to retain its presentation context provider for the duration of the auth session.'
  );
  assert.match(
    source,
    /activeSession = session/,
    'Expected CallbackURLAuthenticator to store the newly created session before starting it.'
  );
  assert.match(
    source,
    /activeAnchorProvider = anchorProvider/,
    'Expected CallbackURLAuthenticator to store the presentation context provider before starting the session.'
  );
  assert.match(
    source,
    /let didStart = session\.start\(\)/,
    'Expected CallbackURLAuthenticator to check whether ASWebAuthenticationSession actually started.'
  );
  assert.match(
    source,
    /activeSession = nil[\s\S]*activeAnchorProvider = nil/,
    'Expected CallbackURLAuthenticator to clear retained auth-session state when the flow completes or fails to start.'
  );
});
