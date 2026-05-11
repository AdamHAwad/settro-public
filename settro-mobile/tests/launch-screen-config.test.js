const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const infoPlist = path.resolve(__dirname, '../SettroStudioMobile/Resources/Info.plist');

function readInfoPlist() {
  return JSON.parse(
    execFileSync('plutil', ['-convert', 'json', '-o', '-', infoPlist], {
      encoding: 'utf8',
    })
  );
}

test('Info.plist declares a launch screen to avoid letterboxed safe areas on iPhone', () => {
  const plist = readInfoPlist();

  assert.ok(
    plist.UILaunchScreen || plist.UILaunchStoryboardName,
    'Expected Info.plist to declare UILaunchScreen or UILaunchStoryboardName.'
  );
});

test('Info.plist points native auth and API traffic at the deployed Settro app host', () => {
  const plist = readInfoPlist();
  const apiBaseURL = new URL(plist.SETTRO_API_BASE_URL);
  const authStartURL = new URL(plist.SETTRO_AUTH_START_URL);

  assert.equal(
    apiBaseURL.origin,
    'https://app.settro.net',
    'Expected the mobile API base URL to use the deployed Settro app origin.'
  );
  assert.equal(
    authStartURL.origin,
    'https://app.settro.net',
    'Expected the mobile auth start URL to use the deployed Settro app origin.'
  );
  assert.equal(
    authStartURL.pathname,
    '/auth/start',
    'Expected native auth to enter through /auth/start.'
  );
});
