import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("order matcher does not keep the dead HTML menu crawl fallback for non-POS providers", async () => {
  const content = await readFile("src/services/order-matcher.js", "utf-8");

  assert.equal(
    content.includes("ordering-menu-scraper"),
    false,
    "order matcher should not import the deleted HTML menu scraper"
  );
  assert.ok(
    content.includes("Only Square/Clover support AI ordering/cart building"),
    "order matcher should explicitly gate ordering to official Square/Clover sync"
  );
  assert.ok(
    content.includes("return { normalized_items: [], unavailable_items: [] };"),
    "order matcher should return no crawl-based menu match results for non-POS providers"
  );
});
