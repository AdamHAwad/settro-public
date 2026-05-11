import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RESTAURANT_TIMEZONE,
  shouldBackfillMarketplaceTimezone,
} from "../../web/src/lib/clover-marketplace-timezone.mjs";

test("marketplace callback replaces the database default timezone with Clover merchant data", () => {
  assert.equal(
    shouldBackfillMarketplaceTimezone(
      { timezone: DEFAULT_RESTAURANT_TIMEZONE },
      "America/Chicago",
      true
    ),
    "America/Chicago"
  );
});

test("non-marketplace callback does not override the database default timezone", () => {
  assert.equal(
    shouldBackfillMarketplaceTimezone(
      { timezone: DEFAULT_RESTAURANT_TIMEZONE },
      "America/Chicago",
      false
    ),
    null
  );
});

test("missing timezone still backfills outside marketplace flow", () => {
  assert.equal(
    shouldBackfillMarketplaceTimezone({ timezone: null }, "America/Chicago", false),
    "America/Chicago"
  );
});
