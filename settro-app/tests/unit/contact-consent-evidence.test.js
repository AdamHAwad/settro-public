import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Contact consent evidence persistence', () => {
  it('persists canonical consent metadata in contact submissions', async () => {
    const contactRoute = await readFile('web/src/app/api/contact/route.ts', 'utf-8');

    assert.ok(
      contactRoute.includes('consent_version'),
      'contact route should persist consent_version',
    );
    assert.ok(
      contactRoute.includes('consent_source'),
      'contact route should persist consent_source',
    );
    assert.ok(
      contactRoute.includes('sms_consent_text'),
      'contact route should persist canonical sms consent text',
    );
    assert.ok(
      contactRoute.includes('marketing_consent_text'),
      'contact route should persist canonical marketing consent text',
    );
    assert.ok(
      contactRoute.includes('privacy_policy_url'),
      'contact route should persist privacy policy URL evidence',
    );
    assert.ok(
      contactRoute.includes('terms_url'),
      'contact route should persist terms URL evidence',
    );
  });

  it('enforces explicit sms consent rules when phone enrollment is used', async () => {
    const contactRoute = await readFile('web/src/app/api/contact/route.ts', 'utf-8');

    assert.ok(
      contactRoute.includes('Phone number is required when SMS consent is selected'),
      'contact route should reject sms consent without a phone number',
    );
    assert.ok(
      contactRoute.includes('SMS consent is required when submitting a phone number'),
      'contact route should reject phone submissions without sms consent',
    );
    assert.ok(
      contactRoute.includes('Marketing consent requires a phone number and SMS consent'),
      'contact route should reject marketing consent without sms enrollment prerequisites',
    );
    assert.ok(
      contactRoute.includes('safeEarlyFormRedirectUrl'),
      'contact route should compute safe early redirect targets for form-mode errors',
    );
    assert.ok(
      contactRoute.includes('origin'),
      'contact route should use request origin for safe early redirect allowlisting',
    );
    assert.ok(
      contactRoute.includes('Restaurant not found", 404, earlyRedirectUrl'),
      'contact route should redirect missing-restaurant form submissions back to the caller when safe',
    );
    assert.ok(
      contactRoute.includes("endsWith(\".vercel.app\")"),
      'contact route should avoid redirecting form users to protected vercel deployment hosts',
    );
    assert.ok(
      contactRoute.includes("new URL(`/r/${restaurant.website_slug}/contact`, APP_BASE_URL)"),
      'contact route should provide app-hosted fallback redirects for hosted contact forms',
    );
  });

  it('includes consent evidence fields in customer data export', async () => {
    const exportRoute = await readFile('web/src/app/api/customer/data-export/route.ts', 'utf-8');

    assert.ok(
      exportRoute.includes('consentVersion'),
      'data export should include consent version',
    );
    assert.ok(
      exportRoute.includes('consentSource'),
      'data export should include consent source',
    );
    assert.ok(
      exportRoute.includes('smsConsentText'),
      'data export should include sms consent text',
    );
    assert.ok(
      exportRoute.includes('marketingConsentText'),
      'data export should include marketing consent text',
    );
  });
});
