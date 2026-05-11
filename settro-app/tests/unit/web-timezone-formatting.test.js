import test from "node:test";
import assert from "node:assert/strict";

import {
  formatDate,
  formatDateTime,
  formatTime,
} from "../../web/src/lib/date-time.mjs";

test("formatDateTime uses the provided timezone instead of the runtime timezone", () => {
  const iso = "2026-01-15T01:30:00.000Z";

  assert.equal(formatDateTime(iso, "UTC"), "Jan 15, 1:30 AM");
  assert.equal(formatDateTime(iso, "America/New_York"), "Jan 14, 8:30 PM");
});

test("formatDate uses the provided timezone when the local date changes", () => {
  const iso = "2026-01-01T01:30:00.000Z";

  assert.equal(formatDate(iso, "UTC"), "Jan 1, 2026");
  assert.equal(formatDate(iso, "America/Los_Angeles"), "Dec 31, 2025");
});

test("formatTime uses the provided timezone for clock time", () => {
  const iso = "2026-01-15T13:05:00.000Z";

  assert.equal(formatTime(iso, "UTC"), "1:05 PM");
  assert.equal(formatTime(iso, "America/Chicago"), "7:05 AM");
});
