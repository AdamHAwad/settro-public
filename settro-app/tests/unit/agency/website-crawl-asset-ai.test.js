import test from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ||= "postgresql://user:pass@localhost:5432/settro_test";

const crawlModule = await import(
  new URL("../../../agency/src/website-crawl.js", import.meta.url)
);

test("getWebsiteCrawlAssetAiConfig defaults to Gemini 3.1 Flash Lite Preview with no fallback models", () => {
  const originalVisionModel = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
  const originalAssetModel = process.env.AGENCY_WEBSITE_ASSET_AI_MODEL;
  const originalOpenRouterModel = process.env.OPENROUTER_MODEL;
  const originalFallbackModels = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;
  const originalGalleryMaxAttempts = process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS;
  const originalGalleryMaxMatches = process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES;

  try {
    delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    delete process.env.AGENCY_WEBSITE_ASSET_AI_MODEL;
    delete process.env.OPENROUTER_MODEL;
    delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;
    delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS;
    delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES;

    const config = crawlModule.getWebsiteCrawlAssetAiConfig();
    assert.equal(config.primaryModel, "google/gemini-3.1-flash-lite-preview");
    assert.deepEqual(config.fallbackModels, []);
    assert.equal(config.galleryMaxAttempts, 25);
    assert.equal(config.galleryMaxMatches, 25);
  } finally {
    if (originalVisionModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = originalVisionModel;

    if (originalAssetModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_MODEL = originalAssetModel;

    if (originalOpenRouterModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = originalOpenRouterModel;

    if (originalFallbackModels === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS = originalFallbackModels;

    if (originalGalleryMaxAttempts === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS;
    else process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS = originalGalleryMaxAttempts;

    if (originalGalleryMaxMatches === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES;
    else process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES = originalGalleryMaxMatches;
  }
});

test("buildWebsiteCrawlImageVerificationPayload keeps text first, image second, and uses strict binary instructions", () => {
  const originalVisionModel = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
  const originalFallbackModels = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;

  try {
    process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = "google/gemini-3.1-flash-lite-preview";
    delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;

    const payload = crawlModule.buildWebsiteCrawlImageVerificationPayload({
      imageUrl: "https://example.com/interior.jpg",
      role: "restaurant_interior",
      restaurant: { dba_name: "Asevi" },
    });

    assert.equal(payload.model, "google/gemini-3.1-flash-lite-preview");
    assert.equal("models" in payload, false);
    assert.equal(payload.messages[1].content[0].type, "text");
    assert.equal(payload.messages[1].content[1].type, "image_url");
    assert.match(payload.messages[0].content, /sole primary subject/i);
    assert.match(payload.messages[1].content[0].text, /primary subject of this image is an indoor, customer-visible restaurant interior/i);
    assert.deepEqual(
      payload.response_format.json_schema.schema.properties.primary_subject.enum,
      [
        "food",
        "restaurant_interior",
        "logo_or_wordmark",
        "exterior_or_storefront",
        "menu_or_text",
        "mixed_or_ambiguous",
      ]
    );
  } finally {
    if (originalVisionModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = originalVisionModel;

    if (originalFallbackModels === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS = originalFallbackModels;
  }
});

test("buildWebsiteCrawlImageVerificationPayload narrows food matches to hero menu-item photos", () => {
  const payload = crawlModule.buildWebsiteCrawlImageVerificationPayload({
    imageUrl: "https://example.com/food.jpg",
    role: "food_hero",
    restaurant: { dba_name: "Asevi" },
  });

  const prompt = payload.messages[1].content[0].text;
  assert.match(prompt, /prepared restaurant menu item shown as the clear hero subject/i);
  assert.match(prompt, /Accept plated dishes, pastries, desserts, or prepared drinks only when the menu item itself is the sole visual focus/i);
  assert.match(prompt, /Return false for packaged or branded beverage\/product shots, display-case or buffet\/tray scenes, documentary snapshots/i);
});

test("getWebsiteCrawlAssetAiConfig preserves explicit OpenRouter Gemini fallback models and removes duplicates", () => {
  const originalVisionModel = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
  const originalFallbackModels = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;

  try {
    process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = "google/gemini-3.1-flash-lite-preview";
    process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS =
      "google/gemini-3.1-flash-lite-preview,google/gemini-2.5-flash,google/gemini-2.5-flash";

    const config = crawlModule.getWebsiteCrawlAssetAiConfig();
    assert.deepEqual(config.fallbackModels, [
      "google/gemini-2.5-flash",
    ]);
  } finally {
    if (originalVisionModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = originalVisionModel;

    if (originalFallbackModels === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_FALLBACK_MODELS = originalFallbackModels;
  }
});

test("verifyWebsiteCrawlImageRoleWithAi posts the request payload and accepts a verified interior match", async () => {
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalVisionModel = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
  const originalFetch = global.fetch;

  try {
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = "google/gemini-3.1-flash-lite-preview";

    let capturedRequest = null;
    global.fetch = async (url, options = {}) => {
      capturedRequest = {
        url,
        headers: options.headers,
        body: JSON.parse(String(options.body || "{}")),
      };
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
              content: JSON.stringify({
                is_match: true,
                confidence: 0.93,
                primary_subject: "restaurant_interior",
                has_incidental_text_or_branding: false,
                reason: "Indoor dining room scene",
              }),
            },
            },
          ],
        }),
      };
    };

    const verdict = await crawlModule.verifyWebsiteCrawlImageRoleWithAi(
      "https://example.com/interior.jpg",
      "restaurant_interior",
      { dba_name: "Asevi" }
    );

    assert.equal(verdict.isMatch, true);
    assert.equal(verdict.confidence, 0.93);
    assert.equal(verdict.primarySubject, "restaurant_interior");
    assert.equal(capturedRequest.url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(capturedRequest.body.model, "google/gemini-3.1-flash-lite-preview");
    assert.equal(
      capturedRequest.body.messages[1].content[1].image_url.url,
      "https://example.com/interior.jpg"
    );
  } finally {
    if (originalApiKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalApiKey;

    if (originalVisionModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = originalVisionModel;

    global.fetch = originalFetch;
  }
});

test("verifyWebsiteCrawlImageRoleWithAi accepts a restaurant interior when branding is only incidental", async () => {
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalVisionModel = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
  const originalFetch = global.fetch;

  try {
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = "google/gemini-3.1-flash-lite-preview";

    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                is_match: true,
                confidence: 0.95,
                primary_subject: "restaurant_interior",
                has_incidental_text_or_branding: true,
                reason:
                  "The image is a clear dining room interior. A wordmark is visible on the window but is not the primary subject.",
              }),
            },
          },
        ],
      }),
    });

    const verdict = await crawlModule.verifyWebsiteCrawlImageRoleWithAi(
      "https://example.com/interior-with-window-wordmark.jpg",
      "restaurant_interior",
      { dba_name: "Asevi" }
    );

    assert.equal(verdict.isMatch, true);
    assert.equal(verdict.primarySubject, "restaurant_interior");
    assert.equal(verdict.hasIncidentalTextOrBranding, true);
  } finally {
    if (originalApiKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalApiKey;

    if (originalVisionModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = originalVisionModel;

    global.fetch = originalFetch;
  }
});

test("collectVerifiedWebsiteCrawlCandidates keeps only AI-accepted food hero images", async () => {
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalVisionModel = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
  const originalFetch = global.fetch;

  try {
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = "google/gemini-3.1-flash-lite-preview";

    const verdicts = new Map([
      [
        "https://example.com/pepsi.jpg",
        {
          is_match: false,
          confidence: 0.98,
          primary_subject: "mixed_or_ambiguous",
          has_incidental_text_or_branding: false,
          reason: "Packaged Pepsi product shot, not a prepared restaurant menu item hero image.",
        },
      ],
      [
        "https://example.com/display-case.jpg",
        {
          is_match: false,
          confidence: 0.97,
          primary_subject: "mixed_or_ambiguous",
          has_incidental_text_or_branding: false,
          reason: "Display-case overview, not an intentionally framed single menu item hero shot.",
        },
      ],
      [
        "https://example.com/plated-dish.jpg",
        {
          is_match: true,
          confidence: 0.94,
          primary_subject: "food",
          has_incidental_text_or_branding: false,
          reason: "Prepared plated dish shown as the clear hero subject.",
        },
      ],
    ]);

    global.fetch = async (_url, options = {}) => {
      const parsedBody = JSON.parse(String(options.body || "{}"));
      const imageUrl = parsedBody.messages?.[1]?.content?.[1]?.image_url?.url;
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify(verdicts.get(imageUrl)),
              },
            },
          ],
        }),
      };
    };

    const verified = await crawlModule.collectVerifiedWebsiteCrawlCandidates(
      [
        { url: "https://example.com/pepsi.jpg" },
        { url: "https://example.com/display-case.jpg" },
        { url: "https://example.com/plated-dish.jpg" },
      ],
      "food_hero",
      { dba_name: "Asevi" },
      { maxAttempts: 3, maxMatches: 3 }
    );

    assert.deepEqual(
      verified.map((candidate) => candidate.url),
      ["https://example.com/plated-dish.jpg"]
    );
    assert.equal(verified[0].verification?.isMatch, true);
  } finally {
    if (originalApiKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalApiKey;

    if (originalVisionModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = originalVisionModel;

    global.fetch = originalFetch;
  }
});

test("gallery verification defaults do not truncate a verified food gallery at ten images", async () => {
  const originalApiKey = process.env.OPENROUTER_API_KEY;
  const originalVisionModel = process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
  const originalGalleryMaxAttempts = process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS;
  const originalGalleryMaxMatches = process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES;
  const originalFetch = global.fetch;

  try {
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = "google/gemini-3.1-flash-lite-preview";
    delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS;
    delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES;

    global.fetch = async (_url, options = {}) => {
      const parsedBody = JSON.parse(String(options.body || "{}"));
      const imageUrl = parsedBody.messages?.[1]?.content?.[1]?.image_url?.url;
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  is_match: true,
                  confidence: 0.91,
                  primary_subject: "food",
                  has_incidental_text_or_branding: false,
                  reason: `Verified hero shot for ${imageUrl}`,
                }),
              },
            },
          ],
        }),
      };
    };

    const config = crawlModule.getWebsiteCrawlAssetAiConfig();
    const verified = await crawlModule.collectVerifiedWebsiteCrawlCandidates(
      Array.from({ length: 12 }, (_, index) => ({
        url: `https://example.com/dish-${index + 1}.jpg`,
      })),
      "food_hero",
      { dba_name: "Asevi" },
      { maxAttempts: config.galleryMaxAttempts, maxMatches: config.galleryMaxMatches }
    );

    assert.equal(verified.length, 12);
  } finally {
    if (originalApiKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalApiKey;

    if (originalVisionModel === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL;
    else process.env.AGENCY_WEBSITE_ASSET_AI_VISION_MODEL = originalVisionModel;

    if (originalGalleryMaxAttempts === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS;
    else process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_ATTEMPTS = originalGalleryMaxAttempts;

    if (originalGalleryMaxMatches === undefined) delete process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES;
    else process.env.AGENCY_WEBSITE_ASSET_AI_GALLERY_MAX_MATCHES = originalGalleryMaxMatches;

    global.fetch = originalFetch;
  }
});
