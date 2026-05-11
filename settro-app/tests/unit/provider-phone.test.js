import { describe, it } from 'node:test';
import assert from 'node:assert';
import { normalizeProviderPhone } from '../../src/services/provider-phone.js';

describe('Provider Phone Normalization', () => {
  it('keeps valid +country numbers in normalized form', () => {
    assert.strictEqual(normalizeProviderPhone('+1 (585) 434-5533'), '+15854345533');
  });

  it('normalizes 10-digit US numbers to +1', () => {
    assert.strictEqual(normalizeProviderPhone('585-434-5533'), '+15854345533');
  });

  it('normalizes 11-digit US numbers with leading 1', () => {
    assert.strictEqual(normalizeProviderPhone('15854345533'), '+15854345533');
  });

  it('normalizes international digits when no + is provided', () => {
    assert.strictEqual(normalizeProviderPhone('44 7700 900123'), '+447700900123');
  });

  it('rejects placeholder identifiers that include letters', () => {
    assert.strictEqual(normalizeProviderPhone('facebook:25574228775541933'), null);
  });

  it('rejects invalid lengths', () => {
    assert.strictEqual(normalizeProviderPhone('12345678'), null);
    assert.strictEqual(normalizeProviderPhone('+12345678901234567'), null);
  });
});
