import test from "node:test";
import assert from "node:assert/strict";

import {
  createOnboardingReturnTo,
  getConnectedPosProvider,
  getActivationState,
  mergeActivationState,
  normalizeOnboardingReturnTo,
  resolveOnboardingStep,
} from "../../web/src/lib/onboarding-flow.js";

test("onboarding returnTo stays relative and clamps onboarding step", () => {
  assert.equal(
    normalizeOnboardingReturnTo("https://evil.example/onboarding?step=999", 4),
    "/onboarding?step=4"
  );
  assert.equal(
    normalizeOnboardingReturnTo("/onboarding?step=99&social=facebook_connected", 4),
    "/onboarding?step=8&social=facebook_connected"
  );
  assert.equal(
    createOnboardingReturnTo(5, { source: "pos" }),
    "/onboarding?source=pos&step=5"
  );
});

test("activation state merges additively under scraped_brand_data.activation", () => {
  const merged = mergeActivationState(
    {
      heroImages: ["https://cdn.example/hero.jpg"],
      activation: {
        video_status: "queued",
      },
    },
    {
      selected_image_url: "https://cdn.example/food.jpg",
      publish_status: "skipped",
    }
  );

  assert.deepEqual(merged.heroImages, ["https://cdn.example/hero.jpg"]);
  assert.deepEqual(getActivationState(merged), {
    food_image_candidates: [],
    fallback_image_candidates: [],
    image_scan_summary: {},
    selected_image_url: "https://cdn.example/food.jpg",
    selection_mode: null,
    activation_studio_project_id: null,
    video_status: "queued",
    video_skip_reason: null,
    video_preview_acknowledged: false,
    publish_status: "skipped",
    publish_targets: [],
    publish_completed_channels: [],
    publish_failed_channels: [],
    publish_skip_reason: null,
    menu_preview_acknowledged: false,
    finish_setup_confirmed: false,
  });
});

test("resolveOnboardingStep derives the next step from stored onboarding fields", () => {
  assert.equal(resolveOnboardingStep({}), 1);

  assert.equal(
    resolveOnboardingStep({
      existing_website_url: "https://restaurant.example",
      scraped_brand_data: {
        heroImages: ["https://restaurant.example/hero.jpg"],
      },
    }),
    2
  );

  assert.equal(
    resolveOnboardingStep({
      existing_website_url: "https://restaurant.example",
      scraped_brand_data: {
        heroImages: ["https://restaurant.example/hero.jpg"],
        activation: {
          selected_image_url: "https://restaurant.example/food.jpg",
        },
      },
    }),
    3
  );

  assert.equal(
    resolveOnboardingStep({
      subscription_plan: "growth",
      existing_website_url: "https://restaurant.example",
      scraped_brand_data: {
        heroImages: ["https://restaurant.example/hero.jpg"],
        activation: {
          selected_image_url: "https://restaurant.example/food.jpg",
          video_status: "succeeded",
          publish_status: "skipped",
        },
      },
    }),
    3
  );

  assert.equal(
    resolveOnboardingStep({
      subscription_plan: "growth",
      existing_website_url: "https://restaurant.example",
      scraped_brand_data: {
        heroImages: ["https://restaurant.example/hero.jpg"],
        activation: {
          selected_image_url: "https://restaurant.example/food.jpg",
          video_status: "skipped",
          publish_status: "skipped",
        },
      },
    }),
    5
  );

  assert.equal(
    resolveOnboardingStep({
      subscription_plan: "growth",
      existing_website_url: "https://restaurant.example",
      google_place_id: "place_123",
      primary_forward_number: "+15555550123",
      ordering_site_type: "square",
      ordering_site_config: {
        square_access_token: "token",
      },
      legal_business_name: "Settro Pizza LLC",
      dba_name: "Settro Pizza",
      ein: "12-3456789",
      business_type: "llc",
      company_type: "private",
      rep_first_name: "Ada",
      rep_last_name: "Lovelace",
      rep_email: "ada@example.com",
      rep_phone: "(555) 555-0123",
      rep_job_title: "Owner",
      rep_job_position: "owner",
      street_address: "123 Main St",
      city: "Austin",
      state: "TX",
      zip_code: "78701",
      scraped_brand_data: {
        heroImages: ["https://restaurant.example/hero.jpg"],
        activation: {
          selected_image_url: "https://restaurant.example/food.jpg",
          video_status: "succeeded",
          video_preview_acknowledged: true,
          publish_status: "skipped",
          menu_preview_acknowledged: true,
        },
      },
    }),
    8
  );
});

test("connected POS provider only resolves from persisted provider credentials", () => {
  assert.equal(
    getConnectedPosProvider({
      ordering_site_type: "square",
      ordering_site_config: {},
    }),
    null
  );

  assert.equal(
    getConnectedPosProvider({
      ordering_site_type: "square",
      ordering_site_config: {
        square_access_token: "square-token",
      },
    }),
    "square"
  );

  assert.equal(
    getConnectedPosProvider({
      ordering_site_type: "clover",
      ordering_site_config: {
        clover_merchant_id: "merchant-123",
      },
    }),
    "clover"
  );
});
