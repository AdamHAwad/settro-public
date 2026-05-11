import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('A2P website contact template fields', () => {
  it('includes expected consent form fields and legal links', async () => {
    const content = await readFile('agency/src/templates/website-v2/contact.html', 'utf-8');

    assert.ok(content.includes('name="first_name"'), 'contact form should include first_name');
    assert.ok(content.includes('name="last_name"'), 'contact form should include last_name');
    assert.ok(content.includes('name="phone"'), 'contact form should include phone');
    assert.ok(content.includes('name="email"'), 'contact form should include email');
    assert.ok(content.includes('name="sms_consent"'), 'contact form should include sms consent checkbox');
    assert.ok(content.includes('name="marketing_consent"'), 'contact form should include marketing consent checkbox');
    assert.ok(content.includes('{{SMS_CONSENT_TEXT}}'), 'contact form should render canonical sms consent copy');
    assert.ok(content.includes('{{MARKETING_CONSENT_TEXT}}'), 'contact form should render canonical marketing consent copy');
    assert.ok(content.includes('<a href="{{NAV_PRIVACY}}">Privacy Policy</a>'), 'contact form should link privacy policy');
    assert.ok(content.includes('<a href="{{NAV_TERMS}}">Terms of Service</a>'), 'contact form should link terms');
  });

  it('keeps duplicate template copies synchronized', async () => {
    const agencyTemplate = await readFile('agency/src/templates/website-v2/contact.html', 'utf-8');
    const appTemplate = await readFile('src/templates/website-v2/contact.html', 'utf-8');

    assert.strictEqual(
      agencyTemplate,
      appTemplate,
      'agency and src contact templates should remain identical',
    );
  });
});
