import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  installWebModuleHooks,
  setWebModuleMocks,
} from "../helpers/web-module-hooks.mjs";

installWebModuleHooks();

const APP_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

function loadRoute(relativePath) {
  return import(pathToFileURL(path.resolve(APP_ROOT, relativePath)).href);
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function createServerClientMock(user = { id: "user_123" }) {
  return {
    auth: {
      getUser: async () => ({
        data: { user },
      }),
    },
  };
}

function createLoggingMock() {
  const events = [];

  return {
    events,
    module: {
      buildMobileFlowLogContext(request, meta = {}) {
        return {
          path: new URL(request.url).pathname,
          method: request.method,
          requestId: request.headers.get("x-settro-request-id"),
          ...meta,
        };
      },
      logMobileFlowEvent(event, meta = {}, level = "info") {
        events.push({ event, level, meta });
      },
      summarizeErrorForLogs(error) {
        return {
          name: error instanceof Error ? error.name : null,
          message: error instanceof Error ? error.message : String(error ?? ""),
          code: null,
          status: null,
          digest: null,
        };
      },
    },
  };
}

test("place-search route rejects short queries before calling Google", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  process.env.GOOGLE_PLACES_API_KEY = "google-places-key";

  let fetchCalled = false;
  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });
  global.fetch = async () => {
    fetchCalled = true;
    return jsonResponse({});
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request("https://settro.example/api/onboarding/place-search?query=ha&sessionToken=session-123")
    );
    const payload = await response.json();

    assert.equal(response.status, 400);
    assert.equal(
      payload.error,
      "query must be between 3 and 120 characters"
    );
    assert.equal(fetchCalled, false);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("place-search route normalizes Google autocomplete predictions into mobile suggestions", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  process.env.GOOGLE_PLACES_API_KEY = "google-places-key";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });

  global.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const headers = new Headers(init?.headers);
    const payload = JSON.parse(String(init?.body ?? "{}"));

    assert.equal(url.origin, "https://places.googleapis.com");
    assert.equal(url.pathname, "/v1/places:autocomplete");
    assert.equal(init?.method, "POST");
    assert.equal(headers.get("X-Goog-Api-Key"), "google-places-key");
    assert.equal(
      headers.get("X-Goog-FieldMask"),
      [
        "suggestions.placePrediction.place",
        "suggestions.placePrediction.placeId",
        "suggestions.placePrediction.text.text",
        "suggestions.placePrediction.structuredFormat.mainText.text",
        "suggestions.placePrediction.structuredFormat.secondaryText.text",
      ].join(",")
    );
    assert.deepEqual(payload, {
      input: "harbor hearth",
      includeQueryPredictions: false,
      sessionToken: "session-123",
    });

    return jsonResponse({
      suggestions: [
        {
          placePrediction: {
            placeId: "place_1",
            text: { text: "Harbor Hearth, 123 Main St, Rochester, NY" },
            structuredFormat: {
              mainText: { text: "Harbor Hearth" },
              secondaryText: { text: "123 Main St, Rochester, NY" },
            },
          },
        },
        {
          placePrediction: {
            placeId: "place_2",
            text: { text: "Harbor Hearth Cafe, 20 State St, Rochester, NY" },
            structuredFormat: {
              mainText: { text: "Harbor Hearth Cafe" },
              secondaryText: { text: "20 State St, Rochester, NY" },
            },
          },
        },
      ],
    });
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request(
        "https://settro.example/api/onboarding/place-search?query=harbor%20hearth&sessionToken=session-123"
      )
    );
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(payload, [
      {
        placeId: "place_1",
        primaryText: "Harbor Hearth",
        secondaryText: "123 Main St, Rochester, NY",
      },
      {
        placeId: "place_2",
        primaryText: "Harbor Hearth Cafe",
        secondaryText: "20 State St, Rochester, NY",
      },
    ]);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("place-search route includes location bias and origin when mobile sends location context", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  process.env.GOOGLE_PLACES_API_KEY = "google-places-key";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });

  global.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const payload = JSON.parse(String(init?.body ?? "{}"));

    assert.equal(url.origin, "https://places.googleapis.com");
    assert.equal(url.pathname, "/v1/places:autocomplete");
    assert.deepEqual(payload, {
      input: "harbor hearth",
      includeQueryPredictions: false,
      sessionToken: "session-123",
      origin: {
        latitude: 43.1553,
        longitude: -77.609,
      },
      locationBias: {
        circle: {
          center: {
            latitude: 43.1553,
            longitude: -77.609,
          },
          radius: 5000,
        },
      },
    });

    return jsonResponse({
      suggestions: [],
    });
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request(
        "https://settro.example/api/onboarding/place-search?query=harbor%20hearth&sessionToken=session-123&latitude=43.1553&longitude=-77.609&accuracyMeters=10"
      )
    );
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(payload, []);
    assert.deepEqual(logging.events, [
      {
        event: "onboarding_place_search_succeeded",
        level: "info",
        meta: {
          path: "/api/onboarding/place-search",
          method: "GET",
          requestId: null,
          userId: "user_123",
          queryLength: 13,
          sessionTokenLength: 11,
          googleApiKeySource: "google_places_api_key",
          locationBiasApplied: true,
          locationBiasRadiusMeters: 5000,
          originApplied: true,
          googleHttpStatus: 200,
          googleStatus: "OK",
          suggestionCount: 0,
        },
      },
    ]);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("place-search route uses the default radius when mobile sends coordinates without accuracy", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  process.env.GOOGLE_PLACES_API_KEY = "google-places-key";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });

  global.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body ?? "{}"));

    assert.deepEqual(payload.locationBias, {
      circle: {
        center: {
          latitude: 43.1553,
          longitude: -77.609,
        },
        radius: 15000,
      },
    });

    return jsonResponse({ suggestions: [] });
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request(
        "https://settro.example/api/onboarding/place-search?query=harbor%20hearth&sessionToken=session-123&latitude=43.1553&longitude=-77.609"
      )
    );

    assert.equal(response.status, 200);
    assert.deepEqual(logging.events, [
      {
        event: "onboarding_place_search_succeeded",
        level: "info",
        meta: {
          path: "/api/onboarding/place-search",
          method: "GET",
          requestId: null,
          userId: "user_123",
          queryLength: 13,
          sessionTokenLength: 11,
          googleApiKeySource: "google_places_api_key",
          locationBiasApplied: true,
          locationBiasRadiusMeters: 15000,
          originApplied: true,
          googleHttpStatus: 200,
          googleStatus: "OK",
          suggestionCount: 0,
        },
      },
    ]);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("place-search route returns an explicit error when Google Places is not configured", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  delete process.env.GOOGLE_PLACES_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });

  let fetchCalled = false;
  global.fetch = async () => {
    fetchCalled = true;
    return jsonResponse({});
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request(
        "https://settro.example/api/onboarding/place-search?query=harbor%20hearth&sessionToken=session-123"
      )
    );
    const payload = await response.json();

    assert.equal(response.status, 503);
    assert.equal(payload.code, "google_places_server_key_missing");
    assert.equal(payload.error, "Google Places server key is not configured.");
    assert.equal(fetchCalled, false);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("place-search route rejects browser-only Google Maps keys before calling Google", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  delete process.env.GOOGLE_PLACES_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = "browser-key";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });

  let fetchCalled = false;
  global.fetch = async () => {
    fetchCalled = true;
    return jsonResponse({
      status: "REQUEST_DENIED",
      error_message: "API keys with referer restrictions cannot be used with this API.",
    });
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request(
        "https://settro.example/api/onboarding/place-search?query=harbor%20hearth&sessionToken=session-123"
      )
    );
    const payload = await response.json();

    assert.equal(response.status, 503);
    assert.equal(payload.code, "google_places_server_key_missing");
    assert.equal(payload.error, "Google Places server key is not configured.");
    assert.equal(fetchCalled, false);
    assert.deepEqual(logging.events, [
      {
        event: "onboarding_place_search_failed_config",
        level: "error",
        meta: {
          path: "/api/onboarding/place-search",
          method: "GET",
          requestId: null,
          userId: "user_123",
          queryLength: 13,
          sessionTokenLength: 11,
          googleApiKeySource: "next_public_google_maps_api_key",
          locationBiasApplied: false,
          locationBiasRadiusMeters: null,
          originApplied: false,
          reason: "browser_google_maps_key_cannot_be_used_for_server_place_search",
        },
      },
    ]);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("place-search route surfaces upstream Google autocomplete failures explicitly", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  process.env.GOOGLE_PLACES_API_KEY = "google-places-key";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });

  global.fetch = async () =>
    jsonResponse(
      {
        error: {
          message: "The provided API key is invalid.",
          status: "PERMISSION_DENIED",
        },
      },
      403
    );

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request(
        "https://settro.example/api/onboarding/place-search?query=harbor%20hearth&sessionToken=session-123"
      )
    );
    const payload = await response.json();

    assert.equal(response.status, 502);
    assert.equal(payload.code, "google_places_search_failed");
    assert.equal(payload.error, "The provided API key is invalid.");
    assert.deepEqual(logging.events, [
      {
        event: "onboarding_place_search_failed_google",
        level: "error",
        meta: {
          path: "/api/onboarding/place-search",
          method: "GET",
          requestId: null,
          userId: "user_123",
          queryLength: 13,
          sessionTokenLength: 11,
          googleApiKeySource: "google_places_api_key",
          locationBiasApplied: false,
          locationBiasRadiusMeters: null,
          originApplied: false,
          googleHttpStatus: 403,
          googleStatus: "PERMISSION_DENIED",
          googleErrorMessage: "The provided API key is invalid.",
          responseBodyPresent: true,
        },
      },
    ]);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("place-search route returns a JSON error when the Google autocomplete request throws", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  process.env.GOOGLE_PLACES_API_KEY = "google-places-key";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/mobile-flow-logging": logging.module,
  });

  global.fetch = async () => {
    throw new Error("socket hang up");
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/onboarding/place-search/route.ts");
    const response = await GET(
      new Request(
        "https://settro.example/api/onboarding/place-search?query=harbor%20hearth&sessionToken=session-123"
      )
    );
    const payload = await response.json();

    assert.equal(response.status, 502);
    assert.equal(payload.code, "google_places_transport_failed");
    assert.equal(payload.error, "Failed to search places.");
    assert.deepEqual(logging.events, [
      {
        event: "onboarding_place_search_failed_transport",
        level: "error",
        meta: {
          path: "/api/onboarding/place-search",
          method: "GET",
          requestId: null,
          userId: "user_123",
          queryLength: 13,
          sessionTokenLength: 11,
          googleApiKeySource: "google_places_api_key",
          locationBiasApplied: false,
          locationBiasRadiusMeters: null,
          originApplied: false,
          error: {
            name: "Error",
            message: "socket hang up",
            code: null,
            status: null,
            digest: null,
          },
        },
      },
    ]);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});
