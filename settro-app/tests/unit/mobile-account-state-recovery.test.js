import test from "node:test";
import assert from "node:assert/strict";

import { backfillRestaurantActivationFromLatestWebsiteCrawl } from "../../web/src/lib/mobile-account-state.mjs";

test("backfillRestaurantActivationFromLatestWebsiteCrawl restores activation candidates from the latest succeeded crawl payload", () => {
  const restaurant = {
    id: "rest_123",
    scraped_brand_data: {
      activation: {
        selected_image_url: "https://images.example.com/selected.jpg",
      },
    },
  };

  const recovered = backfillRestaurantActivationFromLatestWebsiteCrawl({
    restaurant,
    latestWebsiteCrawl: {
      status: "succeeded",
      brandData: {
        activation: {
          food_image_candidates: [
            "https://images.example.com/food-1.jpg",
            "https://images.example.com/food-2.jpg",
          ],
          fallback_image_candidates: [
            "https://images.example.com/fallback-1.jpg",
          ],
          image_scan_summary: {
            provider: "crawlee_playwright_v1",
            food_candidate_count: 2,
          },
        },
      },
    },
  });

  assert.deepEqual(recovered.scraped_brand_data.activation.food_image_candidates, [
    "https://images.example.com/food-1.jpg",
    "https://images.example.com/food-2.jpg",
  ]);
  assert.deepEqual(recovered.scraped_brand_data.activation.fallback_image_candidates, [
    "https://images.example.com/fallback-1.jpg",
  ]);
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      recovered.scraped_brand_data.activation,
      "interior_image_candidates"
    ),
    false
  );
  assert.equal(
    recovered.scraped_brand_data.activation.selected_image_url,
    "https://images.example.com/selected.jpg"
  );
});
