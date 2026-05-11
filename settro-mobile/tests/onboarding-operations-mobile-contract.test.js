import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mobilePath = (...segments) => path.join(MOBILE_ROOT, ...segments);

const ONBOARDING_VIEWS = mobilePath(
  "SettroStudioMobile",
  "Features",
  "OnboardingViews.swift"
);
const APP_MODEL = mobilePath("SettroStudioMobile", "App", "AppModel.swift");
const API_CLIENT = mobilePath(
  "SettroStudioMobile",
  "Services",
  "SettroAPIClient.swift"
);
const STUDIO_MODELS = mobilePath(
  "SettroStudioMobile",
  "Models",
  "StudioModels.swift"
);
const INFO_PLIST = mobilePath(
  "SettroStudioMobile",
  "Resources",
  "Info.plist"
);
const SQUARE_ASSET = mobilePath(
  "SettroStudioMobile",
  "Resources",
  "Assets.xcassets",
  "POSSquareLogo.imageset",
  "Contents.json"
);
const CLOVER_ASSET = mobilePath(
  "SettroStudioMobile",
  "Resources",
  "Assets.xcassets",
  "POSCloverLogo.imageset",
  "Contents.json"
);

test("mobile Step 5 uses a dedicated place-search state and dropdown instead of a raw Place ID field", async () => {
  const source = await fs.readFile(ONBOARDING_VIEWS, "utf-8");

  assert.match(
    source,
    /struct OnboardingPlaceSearchState: Equatable \{/,
    "Step 5 should centralize Google Place selection state in a dedicated helper."
  );
  assert.match(
    source,
    /@State private var placeSearch = OnboardingPlaceSearchState\(\)/,
    "Step 5 should store Google Place search state separately from the visible text field."
  );
  assert.match(
    source,
    /OnboardingPlaceSearchResultsView\(/,
    "Step 5 should render a native suggestions dropdown below the existing search field."
  );
  assert.match(
    source,
    /placeSearch\.requiresSelection/,
    "Step 5 should reject freeform typed search text that was not selected from the dropdown."
  );
});

test("mobile Step 5 requires a selected Google Place before starting POS connect and persists new selections first", async () => {
  const onboardingSource = await fs.readFile(ONBOARDING_VIEWS, "utf-8");
  const appModelSource = await fs.readFile(APP_MODEL, "utf-8");
  const apiClientSource = await fs.readFile(API_CLIENT, "utf-8");
  const modelsSource = await fs.readFile(STUDIO_MODELS, "utf-8");

  assert.match(
    onboardingSource,
    /guard let resolvedPlaceID = placeSearch\.resolvedPlaceID else \{/,
    "POS connect should not start until Step 5 has a selected or persisted Google Place ID."
  );
  assert.match(
    onboardingSource,
    /if placeSearch\.hasUnpersistedSelection \{[\s\S]*?try await appModel\.saveOnboardingPlaceID\(\s*resolvedPlaceID,/,
    "POS connect should persist a newly selected Place ID before starting the Square or Clover auth flow."
  );
  assert.match(
    modelsSource,
    /struct OnboardingPlaceSearchLocationContext: Codable, Equatable, Hashable \{/,
    "The mobile app should define a typed optional location-bias context for Step 5 place search."
  );
  assert.match(
    appModelSource,
    /func searchOnboardingPlaces\(\s*_ query: String,\s*sessionToken: String,\s*locationContext: OnboardingPlaceSearchLocationContext\?\s*\) async throws -> \[OnboardingPlaceSearchSuggestion\]/,
    "AppModel should expose an authenticated Step 5 place-search method with optional device location bias."
  );
  assert.match(
    apiClientSource,
    /path: "\/api\/onboarding\/place-search"/,
    "The mobile API client should call the dedicated onboarding place-search route."
  );
  assert.match(
    apiClientSource,
    /URLQueryItem\(name: "latitude", value: locationContext\.map \{ String\(\$0\.latitude\) \}\)/,
    "The mobile API client should send latitude when a cached location fix is available."
  );
  assert.match(
    apiClientSource,
    /URLQueryItem\(name: "longitude", value: locationContext\.map \{ String\(\$0\.longitude\) \}\)/,
    "The mobile API client should send longitude when a cached location fix is available."
  );
  assert.match(
    apiClientSource,
    /let accuracyMetersValue = locationContext\.flatMap \{ locationContext in[\s\S]*?locationContext\.accuracyMeters\.map \{ String\(\$0\) \}[\s\S]*?URLQueryItem\(name: "accuracyMeters", value: accuracyMetersValue\)/,
    "The mobile API client should send accuracy when the cached device fix provides it."
  );
});

test("mobile Step 5 requests one-shot location access and declares the in-use location usage string", async () => {
  const onboardingSource = await fs.readFile(ONBOARDING_VIEWS, "utf-8");
  const infoPlist = await fs.readFile(INFO_PLIST, "utf-8");

  assert.match(
    onboardingSource,
    /import CoreLocation/,
    "Step 5 should use Core Location directly for one-shot current-location bias."
  );
  assert.match(
    onboardingSource,
    /final class OnboardingPlaceSearchLocationSession/,
    "Step 5 should encapsulate one-shot location authorization and caching in a dedicated helper."
  );
  assert.match(
    onboardingSource,
    /@State private var placeSearchLocationSession = OnboardingPlaceSearchLocationSession\(\)/,
    "The Step 5 view should keep a dedicated location session alive across renders."
  );
  assert.match(
    onboardingSource,
    /let locationContext = await placeSearchLocationSession\.currentFreshLocationContext\(\)/,
    "Place search should request a current device location once and reuse the cached fix."
  );
  assert.match(
    infoPlist,
    /<key>NSLocationWhenInUseUsageDescription<\/key>/,
    "The iOS app must declare why Step 5 requests location while the user is searching for their restaurant."
  );
});

test("mobile Step 5 POS cards render Square and Clover as vector template assets", async () => {
  const onboardingSource = await fs.readFile(ONBOARDING_VIEWS, "utf-8");
  const squareAsset = await fs.readFile(SQUARE_ASSET, "utf-8");
  const cloverAsset = await fs.readFile(CLOVER_ASSET, "utf-8");

  assert.match(
    onboardingSource,
    /Image\(provider\.logoAssetName\)/,
    "POS cards should render provider logo assets instead of text-only cards."
  );
  assert.ok(
    squareAsset.includes('"preserves-vector-representation" : true') &&
      squareAsset.includes('"template-rendering-intent" : "template"'),
    "Square should ship as a vector template asset in the iOS asset catalog."
  );
  assert.ok(
    cloverAsset.includes('"preserves-vector-representation" : true') &&
      cloverAsset.includes('"template-rendering-intent" : "template"'),
    "Clover should ship as a vector template asset in the iOS asset catalog."
  );
});
