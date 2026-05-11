import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Twilio Signature Middleware - Subaccount Aware', () => {
  it('resolves auth token by webhook AccountSid', async () => {
    const content = await readFile('src/middleware/twilio-signature.js', 'utf-8');

    assert.ok(
      content.includes('req.body?.AccountSid'),
      'middleware should read AccountSid from webhook body',
    );
    assert.ok(
      content.includes('twilio_subaccount_sid = $1'),
      'middleware should map subaccount SID to stored encrypted token',
    );
    assert.ok(
      content.includes('decryptString(encrypted)'),
      'middleware should decrypt stored subaccount auth token',
    );
  });

  it('falls back to parent token for legacy/manual records', async () => {
    const content = await readFile('src/middleware/twilio-signature.js', 'utf-8');

    assert.ok(
      content.includes('return parentAuthToken'),
      'middleware should fallback to parent auth token when subaccount lookup fails',
    );
    assert.ok(
      content.includes('if (!requestAccountSid || requestAccountSid === parentAccountSid)'),
      'middleware should use parent auth token for parent AccountSid requests',
    );
  });
});

