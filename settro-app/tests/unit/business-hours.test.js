/**
 * Unit Tests: Business Hours Service
 */

import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import { DateTime, Settings } from 'luxon';
import { isRestaurantOpen, getClosureMessage, getChatClosureMessage } from '../../src/services/business-hours.js';

describe('Business Hours Service', () => {
  const REAL_NOW = Settings.now;

  function freezeNow(dt) {
    Settings.now = () => dt.toMillis();
  }

  afterEach(() => {
    Settings.now = REAL_NOW;
  });

  describe('isRestaurantOpen', () => {
    it('should return open during business hours (non-overnight)', () => {
      // Monday 3:00 PM in New York
      freezeNow(
        DateTime.fromObject(
          { year: 2026, month: 2, day: 2, hour: 15, minute: 0 },
          { zone: 'America/New_York' }
        )
      );

      const result = isRestaurantOpen('America/New_York');
      assert.strictEqual(result.isOpen, true);
      assert.strictEqual(result.reason, 'within_hours');
      assert.strictEqual(result.dayOfWeek, 'mon');
    });

    it('should return closed for invalid timezone', () => {
      const result = isRestaurantOpen('Invalid/Timezone');

      assert.strictEqual(result.isOpen, false);
      assert.strictEqual(result.reason, 'invalid_timezone');
    });

    it('should handle missing hours configuration', () => {
      freezeNow(
        DateTime.fromObject(
          { year: 2026, month: 2, day: 2, hour: 15, minute: 0 },
          { zone: 'America/New_York' }
        )
      );

      const result = isRestaurantOpen('America/New_York', {});

      assert.strictEqual(result.isOpen, false);
      assert.strictEqual(result.reason, 'no_hours_configured');
    });

    it('should handle overnight hours spanning midnight', () => {
      const overnightHours = {
        mon: { open: '20:00', close: '02:00' },
        tue: { open: '20:00', close: '02:00' },
      };

      // Monday 9:00 PM (open)
      freezeNow(
        DateTime.fromObject(
          { year: 2026, month: 2, day: 2, hour: 21, minute: 0 },
          { zone: 'America/New_York' }
        )
      );
      let result = isRestaurantOpen('America/New_York', overnightHours);
      assert.strictEqual(result.isOpen, true);
      assert.strictEqual(result.reason, 'within_hours');

      // Tuesday 1:00 AM (still open due to Monday overnight window)
      freezeNow(
        DateTime.fromObject(
          { year: 2026, month: 2, day: 3, hour: 1, minute: 0 },
          { zone: 'America/New_York' }
        )
      );
      result = isRestaurantOpen('America/New_York', overnightHours);
      assert.strictEqual(result.isOpen, true);
      assert.strictEqual(result.reason, 'within_hours');
      assert.strictEqual(result.scheduleDayOfWeek, 'mon');

      // Tuesday 3:00 AM (closed)
      freezeNow(
        DateTime.fromObject(
          { year: 2026, month: 2, day: 3, hour: 3, minute: 0 },
          { zone: 'America/New_York' }
        )
      );
      result = isRestaurantOpen('America/New_York', overnightHours);
      assert.strictEqual(result.isOpen, false);
      assert.strictEqual(result.reason, 'outside_hours');
    });

    it('should treat open==close as closed all day (sentinel)', () => {
      const hours = {
        mon: { open: '00:00', close: '00:00' },
      };

      // Monday noon should be closed if sentinel is used.
      freezeNow(
        DateTime.fromObject(
          { year: 2026, month: 2, day: 2, hour: 12, minute: 0 },
          { zone: 'America/New_York' }
        )
      );

      const result = isRestaurantOpen('America/New_York', hours);
      assert.strictEqual(result.isOpen, false);
      assert.strictEqual(result.reason, 'closed_all_day');
      assert.strictEqual(result.dayOfWeek, 'mon');
    });
  });

  describe('getClosureMessage', () => {
    it('should return the correct closure message', () => {
      const message = getClosureMessage();

      assert.strictEqual(
        message,
        "Thanks for reaching out! We're currently closed. Please text us again during business hours and we'll help you place an order."
      );
    });
  });

  describe('getChatClosureMessage', () => {
    it('should return the correct chat closure message', () => {
      const message = getChatClosureMessage();

      assert.strictEqual(
        message,
        "Thanks for reaching out! We're currently closed. Please message us again during business hours and we'll help you place an order."
      );
    });
  });
});
