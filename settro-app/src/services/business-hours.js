/**
 * Business Hours Service
 *
 * Determines if a restaurant is currently open based on timezone and schedule.
 */

import { DateTime } from 'luxon';

/**
 * Default business hours per the spec:
 * - Monday-Saturday: 11:00 AM - 8:00 PM
 * - Sunday: 11:00 AM - 7:00 PM
 */
const DEFAULT_HOURS = {
  mon: { open: '11:00', close: '20:00' },
  tue: { open: '11:00', close: '20:00' },
  wed: { open: '11:00', close: '20:00' },
  thu: { open: '11:00', close: '20:00' },
  fri: { open: '11:00', close: '20:00' },
  sat: { open: '11:00', close: '20:00' },
  sun: { open: '11:00', close: '19:00' },
};

const DAY_MAP = {
  1: 'mon',
  2: 'tue',
  3: 'wed',
  4: 'thu',
  5: 'fri',
  6: 'sat',
  7: 'sun',
};

/**
 * Check if the restaurant is currently open.
 *
 * @param {string} timezone - IANA timezone (e.g., 'America/New_York')
 * @param {object} openHours - Hours configuration object
 * @returns {{ isOpen: boolean, reason: string, currentTime: string }}
 */
export function isRestaurantOpen(timezone, openHours = DEFAULT_HOURS) {
  try {
    // Get current time in restaurant's timezone
    const now = DateTime.now().setZone(timezone);

    if (!now.isValid) {
      return {
        isOpen: false,
        reason: 'invalid_timezone',
        error: `Invalid timezone: ${timezone}`,
        currentTime: null,
      };
    }

    const dayKeyToday = DAY_MAP[now.weekday];

    function parseHHMM(value) {
      const [h, m] = String(value || '').split(':').map(Number);
      if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
      if (h < 0 || h > 23 || m < 0 || m > 59) return null;
      return { h, m };
    }

    function buildWindow(referenceDate, hours) {
      const open = parseHHMM(hours?.open);
      const close = parseHHMM(hours?.close);
      if (!open || !close) return null;

      // Sentinel: treat open==close as "closed all day". This is used by provider syncs
      // that cannot represent closed days in Settro's fixed 7-day open_hours map.
      if (open.h === close.h && open.m === close.m) {
        return { openTime: null, closeTime: null, isOvernight: false, isClosedAllDay: true };
      }

      const openTime = referenceDate.set({
        hour: open.h,
        minute: open.m,
        second: 0,
        millisecond: 0,
      });

      let closeTime = referenceDate.set({
        hour: close.h,
        minute: close.m,
        second: 0,
        millisecond: 0,
      });

      // Overnight range (e.g., 20:00 - 02:00): close is on the next day.
      const isOvernight = closeTime <= openTime;
      if (isOvernight) {
        closeTime = closeTime.plus({ days: 1 });
      }

      return { openTime, closeTime, isOvernight, isClosedAllDay: false };
    }

    // 1) Handle overnight hours spilling past midnight by checking yesterday's window first.
    const yesterday = now.minus({ days: 1 });
    const dayKeyYesterday = DAY_MAP[yesterday.weekday];
    const hoursYesterday = openHours[dayKeyYesterday];
    const yesterdayWindow = buildWindow(yesterday, hoursYesterday);
    if (yesterdayWindow?.isOvernight) {
      const inYesterdayOvernightWindow =
        now >= yesterdayWindow.openTime && now < yesterdayWindow.closeTime;
      if (inYesterdayOvernightWindow) {
        return {
          isOpen: true,
          reason: 'within_hours',
          currentTime: now.toISO(),
          dayOfWeek: dayKeyToday,
          scheduleDayOfWeek: dayKeyYesterday,
          openTime: hoursYesterday.open,
          closeTime: hoursYesterday.close,
        };
      }
    }

    // 2) Check today's configured window.
    const hoursToday = openHours[dayKeyToday];
    if (!hoursToday || !hoursToday.open || !hoursToday.close) {
      return {
        isOpen: false,
        reason: 'no_hours_configured',
        error: `No hours configured for ${dayKeyToday}`,
        currentTime: now.toISO(),
      };
    }

    const todayWindow = buildWindow(now, hoursToday);
    if (!todayWindow) {
      return {
        isOpen: false,
        reason: 'no_hours_configured',
        error: `Invalid hours configured for ${dayKeyToday}`,
        currentTime: now.toISO(),
      };
    }

    if (todayWindow.isClosedAllDay) {
      return {
        isOpen: false,
        reason: 'closed_all_day',
        currentTime: now.toISO(),
        dayOfWeek: dayKeyToday,
        scheduleDayOfWeek: dayKeyToday,
        openTime: hoursToday.open,
        closeTime: hoursToday.close,
      };
    }

    const isOpen = now >= todayWindow.openTime && now < todayWindow.closeTime;

    return {
      isOpen,
      reason: isOpen ? 'within_hours' : 'outside_hours',
      currentTime: now.toISO(),
      dayOfWeek: dayKeyToday,
      scheduleDayOfWeek: dayKeyToday,
      openTime: hoursToday.open,
      closeTime: hoursToday.close,
      isOvernight: todayWindow.isOvernight,
    };
  } catch (error) {
    return {
      isOpen: false,
      reason: 'error',
      error: error.message,
      currentTime: null,
    };
  }
}

/**
 * Get the closure message for when the restaurant is closed.
 */
export function getClosureMessage() {
  return "Thanks for reaching out! We're currently closed. Please text us again during business hours and we'll help you place an order.";
}

/**
 * Get the universal chat closure message.
 */
export function getChatClosureMessage() {
  return "Thanks for reaching out! We're currently closed. Please message us again during business hours and we'll help you place an order.";
}

export default {
  isRestaurantOpen,
  getClosureMessage,
  getChatClosureMessage,
};
