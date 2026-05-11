/**
 * Unit Tests: Square -> Settro business hours conversion
 *
 * Ensures Square Location.businessHours periods are converted into Settro's
 * `restaurants.open_hours` schema (`HH:MM` strings, open days only).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __squareMenuTest } from '../../src/services/square-menu-sync.js';

describe('Square Business Hours -> open_hours', () => {
  it('should convert RFC3339 partial times to HH:MM and map days', () => {
    const input = {
      periods: [
        { dayOfWeek: 'MON', startLocalTime: '8:30:00', endLocalTime: '21:00:00' },
        { dayOfWeek: 'TUE', startLocalTime: '11:00:00', endLocalTime: '20:00:00' },
      ],
    };

    const { open_hours, open_hours_meta } = __squareMenuTest.squareBusinessHoursToOpenHours(input);
    assert.deepStrictEqual(open_hours.mon, { open: '08:30', close: '21:00' });
    assert.deepStrictEqual(open_hours.tue, { open: '11:00', close: '20:00' });
    assert.strictEqual(open_hours_meta.source, 'square');
    assert.strictEqual(open_hours_meta.days_seen, 2);
    assert.strictEqual(open_hours_meta.days_covered, 7);
    assert.strictEqual(open_hours_meta.coverage_complete, true);
    assert.ok(Array.isArray(open_hours_meta.missing_days));
    assert.ok(open_hours_meta.missing_days.includes('wed'));
  });

  it('should pick the longest period for split hours (conservative, no union)', () => {
    const input = {
      periods: [
        { dayOfWeek: 'MON', startLocalTime: '09:00:00', endLocalTime: '12:00:00' },
        { dayOfWeek: 'MON', startLocalTime: '13:00:00', endLocalTime: '20:00:00' },
      ],
    };

    const { open_hours, open_hours_meta } = __squareMenuTest.squareBusinessHoursToOpenHours(input);
    assert.deepStrictEqual(open_hours.mon, { open: '13:00', close: '20:00' });
    assert.strictEqual(open_hours_meta.has_split_hours, true);
    assert.ok(Array.isArray(open_hours_meta.split_hours_days));
    assert.ok(open_hours_meta.split_hours_days.includes('mon'));
  });

  it('should preserve overnight close times (close < open) for Settro overnight handling', () => {
    const input = {
      periods: [
        { dayOfWeek: 'SAT', startLocalTime: '20:00:00', endLocalTime: '02:00:00' },
      ],
    };

    const { open_hours } = __squareMenuTest.squareBusinessHoursToOpenHours(input);
    assert.deepStrictEqual(open_hours.sat, { open: '20:00', close: '02:00' });
  });

  it('should omit missing days (closed days) from open_hours', () => {
    const input = {
      periods: [
        { dayOfWeek: 'MON', startLocalTime: '10:00:00', endLocalTime: '18:00:00' },
      ],
    };

    const { open_hours, open_hours_meta } = __squareMenuTest.squareBusinessHoursToOpenHours(input);
    assert.strictEqual(open_hours_meta.days_seen, 1);
    assert.strictEqual(open_hours_meta.days_covered, 7);
    assert.strictEqual(open_hours_meta.coverage_complete, true);
    assert.deepStrictEqual(open_hours.mon, { open: '10:00', close: '18:00' });
    assert.strictEqual(open_hours.tue, undefined);
    assert.ok(Array.isArray(open_hours_meta.missing_days));
    assert.ok(open_hours_meta.missing_days.includes('tue'));
  });
});
