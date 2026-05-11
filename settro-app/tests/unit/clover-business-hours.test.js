/**
 * Unit Tests: Clover -> Settro business hours conversion
 *
 * Ensures Clover Merchant Opening Hours are converted into Settro's
 * `restaurants.open_hours` schema (`HH:MM` strings, open days only).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __cloverMenuTest } from '../../src/services/clover-menu-sync.js';

describe('Clover Opening Hours -> open_hours', () => {
  it('should map day arrays into mon..sun keys and omit closed days', () => {
    const input = [
      {
        id: 'H1',
        name: 'Business Hours',
        monday: [{ startTime: '8:30', endTime: '21:00' }],
        tuesday: [{ startTime: '11:00', endTime: '20:00' }],
        // other days omitted => closed
      },
    ];

    const { open_hours, open_hours_meta } = __cloverMenuTest.cloverOpeningHoursToOpenHours(input);
    assert.deepStrictEqual(open_hours.mon, { open: '08:30', close: '21:00' });
    assert.deepStrictEqual(open_hours.tue, { open: '11:00', close: '20:00' });
    assert.strictEqual(open_hours.wed, undefined);
    assert.strictEqual(open_hours_meta.source, 'clover');
    assert.strictEqual(open_hours_meta.days_seen, 2);
    assert.strictEqual(open_hours_meta.days_covered, 7);
    assert.strictEqual(open_hours_meta.coverage_complete, true);
    assert.ok(Array.isArray(open_hours_meta.missing_days));
    assert.ok(open_hours_meta.missing_days.includes('wed'));
  });

  it('should pick the longest period for split hours (conservative, no union)', () => {
    const input = [
      {
        id: 'H1',
        name: 'Business Hours',
        monday: [
          { startTime: '09:00', endTime: '12:00' },
          { startTime: '13:00', endTime: '20:00' },
        ],
      },
    ];

    const { open_hours, open_hours_meta } = __cloverMenuTest.cloverOpeningHoursToOpenHours(input);
    assert.deepStrictEqual(open_hours.mon, { open: '13:00', close: '20:00' });
    assert.strictEqual(open_hours_meta.has_split_hours, true);
    assert.ok(Array.isArray(open_hours_meta.split_hours_days));
    assert.ok(open_hours_meta.split_hours_days.includes('mon'));
  });

  it('should preserve overnight close times (close < open) for Settro overnight handling', () => {
    const input = [
      {
        id: 'H1',
        name: 'Business Hours',
        saturday: [
          { startTime: 20 * 60 * 60 * 1000, endTime: 2 * 60 * 60 * 1000 }, // ms since midnight
        ],
      },
    ];

    const { open_hours } = __cloverMenuTest.cloverOpeningHoursToOpenHours(input);
    assert.deepStrictEqual(open_hours.sat, { open: '20:00', close: '02:00' });
  });

  it('should prefer the most complete hours set when multiple sets exist', () => {
    const input = [
      {
        id: 'H_sparse',
        name: 'Alt Hours',
        monday: [{ startTime: '09:00', endTime: '12:00' }],
      },
      {
        id: 'H_full',
        name: 'Business Hours',
        monday: [{ startTime: '10:00', endTime: '18:00' }],
        tuesday: [{ startTime: '10:00', endTime: '18:00' }],
        wednesday: [{ startTime: '10:00', endTime: '18:00' }],
      },
    ];

    const { open_hours, open_hours_meta } = __cloverMenuTest.cloverOpeningHoursToOpenHours(input);
    assert.deepStrictEqual(open_hours.mon, { open: '10:00', close: '18:00' });
    assert.strictEqual(open_hours_meta.opening_hours_id, 'H_full');
  });
});
