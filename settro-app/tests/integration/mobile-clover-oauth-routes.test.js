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

function createLoggingMock() {
  const events = [];

  return {
    events,
    module: {
      buildMobileFlowLogContext(request, meta = {}) {
        return {
          path: new URL(request.url).pathname,
          method: request.method,
          ...meta,
        };
      },
      logMobileFlowEvent(event, meta = {}, level = "info") {
        events.push({ event, level, meta });
      },
      summarizeCallbackTarget(callbackTarget) {
        return callbackTarget || null;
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

function createServerClientMock(user = { id: "user_123" }) {
  return {
    auth: {
      getUser: async () => ({
        data: { user },
      }),
    },
  };
}

function createAdminMock(state) {
  return {
    from(table) {
      if (table === "user_restaurants") {
        return {
          select() {
            const filters = {};
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              limit() {
                return this;
              },
              async maybeSingle() {
                const membership = state.membership;
                if (!membership) {
                  return { data: null, error: null };
                }
                const matches = Object.entries(filters).every(([key, value]) => {
                  if (key === "user_id") {
                    return state.userId === value;
                  }
                  if (key === "restaurant_id") {
                    return membership.restaurant_id === value;
                  }
                  return false;
                });
                return {
                  data: matches ? membership : null,
                  error: null,
                };
              },
            };
          },
        };
      }

      if (table === "restaurants") {
        return {
          select() {
            const filters = {};
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              neq(column, value) {
                filters[`neq:${column}`] = value;
                return this;
              },
              limit() {
                return this;
              },
              async single() {
                if (
                  filters.id &&
                  filters.id !== state.restaurant.id
                ) {
                  return { data: null, error: new Error("Restaurant not found") };
                }
                return { data: { ...state.restaurant }, error: null };
              },
              async maybeSingle() {
                if (filters.clover_merchant_id) {
                  const matches = state.restaurant.clover_merchant_id === filters.clover_merchant_id;
                  return {
                    data: matches ? { ...state.restaurant } : null,
                    error: null,
                  };
                }
                if (filters.website_slug) {
                  const matchesWebsiteSlug =
                    state.restaurant.website_slug === filters.website_slug;
                  const excludedId = filters["neq:id"];
                  const excluded =
                    typeof excludedId === "string" && state.restaurant.id === excludedId;
                  return {
                    data:
                      matchesWebsiteSlug && !excluded
                        ? { id: state.restaurant.id }
                        : null,
                    error: null,
                  };
                }
                if (filters.id && filters.id !== state.restaurant.id) {
                  return { data: null, error: null };
                }
                return { data: { ...state.restaurant }, error: null };
              },
            };
          },
          update(payload) {
            return {
              async eq(column, value) {
                assert.equal(column, "id");
                assert.equal(value, state.restaurant.id);
                state.restaurant = {
                  ...state.restaurant,
                  ...payload,
                };
                state.restaurantUpdates.push(payload);
                return { error: null };
              },
            };
          },
        };
      }

      if (table === "restaurant_pos_switches") {
        return {
          update(payload) {
            const filters = {};
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              in(column, value) {
                filters[column] = value;
                state.switchUpdates.push({ payload, filters });
                return Promise.resolve({ error: null });
              },
            };
          },
        };
      }

      throw new Error(`Unexpected admin table ${table}`);
    },
  };
}

function createBaseState(overrides = {}) {
  return {
    userId: "user_123",
    membership: {
      restaurant_id: "restaurant_123",
      role: "owner",
    },
    restaurant: {
      id: "restaurant_123",
      name: "Harbor Hearth",
      google_place_id: "place_123",
      ordering_site_config: {},
      clover_merchant_id: null,
      subscription_status: "pending",
      subscription_plan: null,
      trial_ends_at: null,
      onboarding_completed: false,
      install_source: null,
      website_slug: null,
      timezone: null,
      street_address: null,
      street_address_2: null,
      city: null,
      state: null,
      zip_code: null,
    },
    restaurantUpdates: [],
    switchUpdates: [],
    ...overrides,
  };
}

function createFetchMock(records, options = {}) {
  return async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://apisandbox.dev.clover.com" && url.pathname === "/oauth/v2/token") {
      const payload = JSON.parse(String(init?.body ?? "{}"));
      records.tokenRequests.push(payload);
      if (options.requireStrictPkceRequest) {
        const expectedRedirectUri =
          options.expectedPkceRedirectUri || "https://app.settro.test/mobile/clover/oauth-response";
        const hasStrictPkceFields =
          payload.client_id === "clover-app-id" &&
          payload.code === "oauth_code_123" &&
          payload.code_verifier === "code_verifier_1234567890123456789012345678901234567890" &&
          payload.grant_type === "authorization_code" &&
          payload.redirect_uri === expectedRedirectUri;

        if (!hasStrictPkceFields) {
          return jsonResponse(
            {
              status: "Unauthorized",
              message: "Failed to validate authentication code.",
            },
            401
          );
        }
      }
      return jsonResponse({
        access_token: "clover-access-token",
        access_token_expiration: 1710000000,
        refresh_token: "clover-refresh-token",
        refresh_token_expiration: 1715000000,
      });
    }

    if (
      url.origin === "https://apisandbox.dev.clover.com" &&
      url.pathname === "/v3/merchants/merchant_123/order_types" &&
      init?.method === "GET"
    ) {
      return jsonResponse({
        elements: [{ id: "pickup_123", label: "Pickup" }],
      });
    }

    if (
      url.origin === "https://apisandbox.dev.clover.com" &&
      url.pathname === "/v3/merchants/merchant_123"
    ) {
      return jsonResponse({
        id: "merchant_123",
        name: "Harbor Hearth",
        timeZone: "America/New_York",
        address: {
          address1: "123 Main St",
          city: "Rochester",
          state: "NY",
          zip: "14604",
        },
      });
    }

    if (url.origin === "https://scl-sandbox.dev.clover.com" && url.pathname === "/pakms/apikey") {
      return jsonResponse({ apiAccessKey: "pakms_key_123" });
    }

    if (url.origin === "https://scl-sandbox.dev.clover.com" && url.pathname === "/v1/charges") {
      return jsonResponse({ elements: [] });
    }

    if (url.pathname === "/api/menu/scrape") {
      records.menuScrapeRequests.push(JSON.parse(String(init?.body ?? "{}")));
      return jsonResponse({ success: true });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };
}

test("mobile Clover start route rejects unauthenticated requests", async () => {
  const logging = createLoggingMock();
  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(null),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(createBaseState()),
    },
    "/mobile-flow-logging": logging.module,
  });

  const { POST } = await loadRoute("web/src/app/api/mobile/pos/clover/start/route.ts");
  const response = await POST(
    new Request("https://app.settro.test/api/mobile/pos/clover/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "clover",
        code_challenge: "abcdefghijklmnopqrstuvwxyz0123456789ABCDE_FG",
      }),
    })
  );

  assert.equal(response.status, 401);
});

test("mobile Clover start route enforces Google Place ID and PKCE challenge requirements", async () => {
  const originalEnv = { ...process.env };
  const logging = createLoggingMock();
  process.env.CLOVER_APP_ID = "clover-app-id";
  process.env.CLOVER_ENVIRONMENT = "sandbox";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

  const missingPlaceState = createBaseState({
    restaurant: {
      ...createBaseState().restaurant,
      google_place_id: null,
    },
  });

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(missingPlaceState),
    },
    "/mobile-flow-logging": logging.module,
  });

  try {
    const { POST } = await loadRoute("web/src/app/api/mobile/pos/clover/start/route.ts");

    const missingPlaceResponse = await POST(
      new Request("https://app.settro.test/api/mobile/pos/clover/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "clover",
          code_challenge: "abcdefghijklmnopqrstuvwxyz0123456789ABCDE_FG",
        }),
      })
    );
    const missingPlacePayload = await missingPlaceResponse.json();
    assert.equal(missingPlaceResponse.status, 400);
    assert.equal(missingPlacePayload.code, "google_place_id_required");

    const invalidChallengeResponse = await POST(
      new Request("https://app.settro.test/api/mobile/pos/clover/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "clover",
          code_challenge: "short",
        }),
      })
    );
    const invalidChallengePayload = await invalidChallengeResponse.json();
    assert.equal(invalidChallengeResponse.status, 400);
    assert.equal(invalidChallengePayload.code, "invalid_code_challenge");

    const invalidProviderResponse = await POST(
      new Request("https://app.settro.test/api/mobile/pos/clover/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "square",
          code_challenge: "abcdefghijklmnopqrstuvwxyz0123456789ABCDE_FG",
        }),
      })
    );
    const invalidProviderPayload = await invalidProviderResponse.json();
    assert.equal(invalidProviderResponse.status, 400);
    assert.equal(invalidProviderPayload.code, "invalid_pos_provider");
  } finally {
    process.env = originalEnv;
  }
});

test("mobile Clover start and complete routes use the PKCE mobile flow and persist Clover fields", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  const state = createBaseState();
  const records = {
    tokenRequests: [],
    menuScrapeRequests: [],
  };

  process.env.CLOVER_APP_ID = "clover-app-id";
  process.env.CLOVER_APP_SECRET = "clover-app-secret";
  process.env.CLOVER_ENVIRONMENT = "sandbox";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.settro.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
    "/mobile-flow-logging": logging.module,
  });
  global.fetch = createFetchMock(records, { requireStrictPkceRequest: true });

  try {
    const { POST: startPOST } = await loadRoute("web/src/app/api/mobile/pos/clover/start/route.ts");
    const startResponse = await startPOST(
      new Request("https://app.settro.test/api/mobile/pos/clover/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "clover",
          code_challenge: "abcdefghijklmnopqrstuvwxyz0123456789ABCDE_FG",
        }),
      })
    );
    const startPayload = await startResponse.json();

    assert.equal(startResponse.status, 200);
    const authorizationUrl = new URL(startPayload.url);
    assert.equal(authorizationUrl.origin, "https://sandbox.dev.clover.com");
    assert.equal(authorizationUrl.pathname, "/oauth/v2/authorize");
    assert.equal(
      authorizationUrl.searchParams.get("redirect_uri"),
      "https://app.settro.test/mobile/clover/oauth-response"
    );
    assert.equal(
      authorizationUrl.searchParams.get("code_challenge"),
      "abcdefghijklmnopqrstuvwxyz0123456789ABCDE_FG"
    );
    assert.equal(
      authorizationUrl.searchParams.get("code_challenge_method"),
      "S256"
    );
    assert.equal(startPayload.state, authorizationUrl.searchParams.get("state"));

    const { POST: completePOST } = await loadRoute("web/src/app/api/mobile/pos/clover/complete/route.ts");
    const completeResponse = await completePOST(
      new Request("https://app.settro.test/api/mobile/pos/clover/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code: "oauth_code_123",
          state: startPayload.state,
          merchant_id: "merchant_123",
          client_id: "clover-app-id",
          code_verifier: "code_verifier_1234567890123456789012345678901234567890",
        }),
      })
    );
    const completePayload = await completeResponse.json();

    assert.equal(completeResponse.status, 200);
    assert.deepEqual(completePayload, {
      provider: "clover",
      flow: "onboarding",
      switchId: null,
    });
    assert.deepEqual(records.tokenRequests[0], {
      client_id: "clover-app-id",
      code: "oauth_code_123",
      code_verifier: "code_verifier_1234567890123456789012345678901234567890",
      grant_type: "authorization_code",
      redirect_uri: "https://app.settro.test/mobile/clover/oauth-response",
    });
    assert.equal(state.restaurant.ordering_site_type, "clover");
    assert.equal(state.restaurant.clover_merchant_id, "merchant_123");
    assert.equal(state.restaurant.ordering_site_config.clover_access_token, "clover-access-token");
    assert.equal(state.restaurant.ordering_site_config.clover_refresh_token, "clover-refresh-token");
    assert.equal(state.restaurant.ordering_site_config.clover_order_type_id_pickup, "pickup_123");
    assert.equal(records.menuScrapeRequests.length, 1);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("web Clover callback keeps redirect semantics while sharing Clover persistence logic", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  const state = createBaseState();
  const records = {
    tokenRequests: [],
    menuScrapeRequests: [],
  };

  process.env.CLOVER_APP_ID = "clover-app-id";
  process.env.CLOVER_APP_SECRET = "clover-app-secret";
  process.env.CLOVER_ENVIRONMENT = "sandbox";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.settro.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
    "/mobile-flow-logging": logging.module,
  });
  global.fetch = createFetchMock(records);

  try {
    const { POST: startPOST } = await loadRoute("web/src/app/api/mobile/pos/clover/start/route.ts");
    const startResponse = await startPOST(
      new Request("https://app.settro.test/api/mobile/pos/clover/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "clover",
          code_challenge: "abcdefghijklmnopqrstuvwxyz0123456789ABCDE_FG",
        }),
      })
    );
    const startPayload = await startResponse.json();

    const { GET } = await loadRoute("web/src/app/api/clover/callback/route.ts");
    const callbackResponse = await GET({
      url: `https://app.settro.test/api/clover/callback?code=oauth_code_456&state=${encodeURIComponent(startPayload.state)}&merchant_id=merchant_123&client_id=clover-app-id`,
      cookies: {
        get() {
          return undefined;
        },
      },
    });

    assert.equal(callbackResponse.status, 307);
    assert.equal(
      callbackResponse.headers.get("location"),
      "https://app.settro.test/onboarding?step=5"
    );
    assert.deepEqual(records.tokenRequests[0], {
      client_id: "clover-app-id",
      client_secret: "clover-app-secret",
      code: "oauth_code_456",
      grant_type: "authorization_code",
    });
    assert.equal(state.restaurant.ordering_site_type, "clover");
    assert.equal(state.restaurant.ordering_site_config.clover_access_token, "clover-access-token");
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("mobile Clover connect-url flow reuses the shared web callback and returns to the app callback target", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const logging = createLoggingMock();
  const state = createBaseState();
  const records = {
    tokenRequests: [],
    menuScrapeRequests: [],
  };

  process.env.CLOVER_APP_ID = "clover-app-id";
  process.env.CLOVER_APP_SECRET = "clover-app-secret";
  process.env.CLOVER_ENVIRONMENT = "sandbox";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.settro.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
    "/mobile-flow-logging": logging.module,
  });
  global.fetch = createFetchMock(records);

  try {
    const { POST: connectPOST } = await loadRoute("web/src/app/api/mobile/pos/connect-url/route.ts");
    const connectResponse = await connectPOST(
      new Request("https://app.settro.test/api/mobile/pos/connect-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "clover",
          callbackTarget: "settrostudio://pos/clover",
        }),
      })
    );
    const connectPayload = await connectResponse.json();

    assert.equal(connectResponse.status, 200);
    const authorizationUrl = new URL(connectPayload.url);
    assert.equal(authorizationUrl.origin, "https://sandbox.dev.clover.com");
    assert.equal(authorizationUrl.pathname, "/oauth/v2/authorize");
    assert.equal(
      authorizationUrl.searchParams.get("redirect_uri"),
      "https://app.settro.test/api/clover/callback"
    );

    const { GET } = await loadRoute("web/src/app/api/clover/callback/route.ts");
    const callbackResponse = await GET({
      url: `https://app.settro.test/api/clover/callback?code=oauth_code_789&state=${encodeURIComponent(authorizationUrl.searchParams.get("state"))}&merchant_id=merchant_123&client_id=clover-app-id`,
      cookies: {
        get() {
          return undefined;
        },
      },
    });

    assert.equal(callbackResponse.status, 307);
    assert.equal(
      callbackResponse.headers.get("location"),
      "settrostudio://pos/clover?pos=connected&provider=clover&flow=onboarding"
    );
    assert.deepEqual(records.tokenRequests[0], {
      client_id: "clover-app-id",
      client_secret: "clover-app-secret",
      code: "oauth_code_789",
      grant_type: "authorization_code",
    });
    assert.equal(state.restaurant.ordering_site_type, "clover");
    assert.equal(state.restaurant.clover_merchant_id, "merchant_123");
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});
