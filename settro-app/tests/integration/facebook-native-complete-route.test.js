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

function createServerClientMock(state) {
  return {
    auth: {
      getUser: async () => ({
        data: {
          user: state.user,
        },
      }),
    },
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
              async single() {
                const matchesUser =
                  !("user_id" in filters) || filters.user_id === state.user.id;
                const matchesRestaurant =
                  !("restaurant_id" in filters) ||
                  filters.restaurant_id === state.restaurant.id;

                return {
                  data:
                    matchesUser && matchesRestaurant
                      ? { restaurant_id: state.restaurant.id }
                      : null,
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
            return {
              eq(column, value) {
                assert.equal(column, "id");
                assert.equal(value, state.restaurant.id);
                return {
                  async single() {
                    return {
                      data: { ...state.restaurant },
                      error: null,
                    };
                  },
                };
              },
            };
          },
          update(payload) {
            return {
              eq(column, value) {
                assert.equal(column, "id");
                assert.equal(value, state.restaurant.id);
                state.restaurantUpdates.push(payload);
                state.restaurant = {
                  ...state.restaurant,
                  ...payload,
                };
                return { error: null };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected server table ${table}`);
    },
  };
}

function createAdminMock(state) {
  return {
    from(table) {
      if (table === "social_oauth_pending_sessions") {
        return {
          insert(payload) {
            state.pendingSessionInsert = payload;
            return {
              select() {
                return {
                  async single() {
                    return {
                      data: {
                        id: "pending-facebook-native-session",
                        provider: payload.provider,
                        restaurant_id: payload.restaurant_id,
                        created_by: payload.created_by,
                        encrypted_long_lived_user_token:
                          payload.encrypted_long_lived_user_token ?? null,
                        facebook_oauth_user_id:
                          payload.facebook_oauth_user_id ?? null,
                        candidate_pages: payload.candidate_pages ?? [],
                        callback_target: payload.callback_target,
                        expires_at: payload.expires_at,
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected admin table ${table}`);
    },
  };
}

function makeState() {
  return {
    user: { id: "user_123" },
    restaurant: { id: "restaurant_123" },
    restaurantUpdates: [],
    pendingSessionInsert: null,
  };
}

test("native Facebook completion connects immediately when Meta returns one manageable page", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";

  const state = makeState();

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(state),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/debug_token")) {
      return jsonResponse({
        data: {
          app_id: "facebook-app-id",
          type: "USER",
          user_id: "facebook-user-123",
          is_valid: true,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      });
    }

    if (
      url.origin === "https://graph.facebook.com" &&
      url.pathname.endsWith("/oauth/access_token") &&
      url.searchParams.get("grant_type") === "fb_exchange_token"
    ) {
      return jsonResponse({
        access_token: "facebook-long-lived-user-token",
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/permissions")) {
      assert.equal(
        url.searchParams.get("access_token"),
        "facebook-long-lived-user-token"
      );
      return jsonResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "business_management", status: "granted" },
          { permission: "pages_messaging", status: "granted" },
          { permission: "pages_read_engagement", status: "granted" },
          { permission: "pages_manage_metadata", status: "granted" },
          { permission: "pages_manage_posts", status: "granted" },
          { permission: "publish_video", status: "granted" },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/accounts")) {
      assert.equal(
        url.searchParams.get("access_token"),
        "facebook-long-lived-user-token"
      );
      return jsonResponse({
        data: [
          {
            id: "page_1",
            name: "Harbor Hearth Main",
            access_token: "page-token-1",
            tasks: ["MANAGE"],
          },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/subscribed_apps")) {
      return jsonResponse({ success: true });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/social/facebook/native/complete/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/native/complete", {
        method: "POST",
        headers: {
          authorization: "Bearer mobile-access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userAccessToken: "facebook-user-token",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(payload, { status: "connected" });
    assert.equal(state.restaurantUpdates.length, 1);
    assert.equal(state.restaurantUpdates[0].facebook_page_id, "page_1");
    assert.equal(state.restaurantUpdates[0].facebook_oauth_user_id, "facebook-user-123");

    const { GET: getSocialConnections } = await loadRoute(
      "web/src/app/api/social/connections/route.ts"
    );
    const connectionsResponse = await getSocialConnections();
    const connectionsPayload = await connectionsResponse.json();

    assert.equal(connectionsResponse.status, 200);
    assert.equal(connectionsPayload.facebook.connected, true);
    assert.equal(connectionsPayload.facebook.pageId, "page_1");
    assert.equal(connectionsPayload.facebook.displayName, "Harbor Hearth Main");
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("native Facebook completion exchanges the iOS token for a long-lived token before loading permissions and pages", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";

  const state = makeState();
  const observed = {
    exchangedTokens: [],
    permissionTokens: [],
    pageTokens: [],
  };

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(state),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/debug_token")) {
      return jsonResponse({
        data: {
          app_id: "facebook-app-id",
          type: "USER",
          user_id: "facebook-user-123",
          is_valid: true,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      });
    }

    if (
      url.origin === "https://graph.facebook.com" &&
      url.pathname.endsWith("/oauth/access_token") &&
      url.searchParams.get("grant_type") === "fb_exchange_token"
    ) {
      observed.exchangedTokens.push(url.searchParams.get("fb_exchange_token"));
      return jsonResponse({
        access_token: "facebook-long-lived-user-token",
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/permissions")) {
      const token = url.searchParams.get("access_token");
      observed.permissionTokens.push(token);

      if (token !== "facebook-long-lived-user-token") {
        return jsonResponse(
          {
            error: {
              message: "Expected the long-lived Facebook user token.",
            },
          },
          400
        );
      }

      return jsonResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "business_management", status: "granted" },
          { permission: "pages_messaging", status: "granted" },
          { permission: "pages_read_engagement", status: "granted" },
          { permission: "pages_manage_metadata", status: "granted" },
          { permission: "pages_manage_posts", status: "granted" },
          { permission: "publish_video", status: "granted" },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/accounts")) {
      const token = url.searchParams.get("access_token");
      observed.pageTokens.push(token);

      if (token !== "facebook-long-lived-user-token") {
        return jsonResponse(
          {
            data: [
              {
                id: "page_1",
                name: "Harbor Hearth Main",
                tasks: ["MANAGE"],
              },
            ],
          },
          200
        );
      }

      return jsonResponse({
        data: [
          {
            id: "page_1",
            name: "Harbor Hearth Main",
            access_token: "page-token-1",
            tasks: ["MANAGE"],
          },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/subscribed_apps")) {
      return jsonResponse({ success: true });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/social/facebook/native/complete/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/native/complete", {
        method: "POST",
        headers: {
          authorization: "Bearer mobile-access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userAccessToken: "facebook-short-lived-user-token",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(payload, { status: "connected" });
    assert.deepEqual(observed.exchangedTokens, ["facebook-short-lived-user-token"]);
    assert.deepEqual(observed.permissionTokens, ["facebook-long-lived-user-token"]);
    assert.deepEqual(observed.pageTokens, ["facebook-long-lived-user-token"]);
    assert.equal(state.restaurantUpdates.length, 1);
    assert.equal(state.restaurantUpdates[0].facebook_page_id, "page_1");
    assert.equal(state.restaurantUpdates[0].facebook_page_access_token, "page-token-1");
    assert.equal(state.restaurantUpdates[0].facebook_page_name, "Harbor Hearth Main");
    assert.equal(state.restaurantUpdates[0].facebook_oauth_user_id, "facebook-user-123");
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("native Facebook completion reuses pending-page selection when Meta returns multiple manageable pages", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";
  process.env.SUPABASE_SERVICE_ROLE_KEY =
    "test-service-role-key-for-facebook-native-complete";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

  const state = makeState();

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(state),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/debug_token")) {
      return jsonResponse({
        data: {
          app_id: "facebook-app-id",
          type: "USER",
          user_id: "facebook-user-123",
          is_valid: true,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      });
    }

    if (
      url.origin === "https://graph.facebook.com" &&
      url.pathname.endsWith("/oauth/access_token") &&
      url.searchParams.get("grant_type") === "fb_exchange_token"
    ) {
      return jsonResponse({
        access_token: "facebook-long-lived-user-token",
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/permissions")) {
      assert.equal(
        url.searchParams.get("access_token"),
        "facebook-long-lived-user-token"
      );
      return jsonResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "business_management", status: "granted" },
          { permission: "pages_messaging", status: "granted" },
          { permission: "pages_read_engagement", status: "granted" },
          { permission: "pages_manage_metadata", status: "granted" },
          { permission: "pages_manage_posts", status: "granted" },
          { permission: "publish_video", status: "granted" },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/accounts")) {
      assert.equal(
        url.searchParams.get("access_token"),
        "facebook-long-lived-user-token"
      );
      return jsonResponse({
        data: [
          {
            id: "page_1",
            name: "Harbor Hearth Main",
            access_token: "page-token-1",
            tasks: ["MANAGE"],
          },
          {
            id: "page_2",
            name: "Harbor Hearth Events",
            access_token: "page-token-2",
            tasks: ["MANAGE"],
          },
        ],
      });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/social/facebook/native/complete/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/native/complete", {
        method: "POST",
        headers: {
          authorization: "Bearer mobile-access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userAccessToken: "facebook-user-token",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(payload, {
      status: "select_page",
      pendingSessionId: "pending-facebook-native-session",
    });
    assert.equal(state.restaurantUpdates.length, 0);
    assert.equal(state.pendingSessionInsert.provider, "facebook");
    assert.equal(state.pendingSessionInsert.candidate_pages.length, 2);
    assert.equal(state.pendingSessionInsert.facebook_oauth_user_id, "facebook-user-123");
    assert.notEqual(
      state.pendingSessionInsert.encrypted_long_lived_user_token,
      null
    );
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("native Facebook completion rejects tokens issued for a different Meta app", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";

  const state = makeState();

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(state),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/debug_token")) {
      return jsonResponse({
        data: {
          app_id: "different-facebook-app-id",
          type: "USER",
          user_id: "facebook-user-123",
          is_valid: true,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/social/facebook/native/complete/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/native/complete", {
        method: "POST",
        headers: {
          authorization: "Bearer mobile-access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userAccessToken: "facebook-user-token",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 400);
    assert.equal(payload.code, "facebook_token_app_mismatch");
    assert.equal(state.restaurantUpdates.length, 0);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("native Facebook completion rejects incomplete Facebook Page permissions", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";

  const state = makeState();

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(state),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/debug_token")) {
      return jsonResponse({
        data: {
          app_id: "facebook-app-id",
          type: "USER",
          user_id: "facebook-user-123",
          is_valid: true,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      });
    }

    if (
      url.origin === "https://graph.facebook.com" &&
      url.pathname.endsWith("/oauth/access_token") &&
      url.searchParams.get("grant_type") === "fb_exchange_token"
    ) {
      return jsonResponse({
        access_token: "facebook-long-lived-user-token",
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/permissions")) {
      assert.equal(
        url.searchParams.get("access_token"),
        "facebook-long-lived-user-token"
      );
      return jsonResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "business_management", status: "granted" },
          { permission: "pages_messaging", status: "declined" },
          { permission: "pages_read_engagement", status: "granted" },
          { permission: "pages_manage_metadata", status: "granted" },
          { permission: "pages_manage_posts", status: "granted" },
          { permission: "publish_video", status: "granted" },
        ],
      });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/social/facebook/native/complete/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/native/complete", {
        method: "POST",
        headers: {
          authorization: "Bearer mobile-access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userAccessToken: "facebook-user-token",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 400);
    assert.equal(payload.code, "facebook_permissions_incomplete");
    assert.equal(state.restaurantUpdates.length, 0);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("native Facebook completion rejects missing business_management before loading pages", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";

  const state = makeState();

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(state),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/debug_token")) {
      return jsonResponse({
        data: {
          app_id: "facebook-app-id",
          type: "USER",
          user_id: "facebook-user-123",
          is_valid: true,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      });
    }

    if (
      url.origin === "https://graph.facebook.com" &&
      url.pathname.endsWith("/oauth/access_token") &&
      url.searchParams.get("grant_type") === "fb_exchange_token"
    ) {
      return jsonResponse({
        access_token: "facebook-long-lived-user-token",
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/permissions")) {
      return jsonResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "pages_messaging", status: "granted" },
          { permission: "pages_read_engagement", status: "granted" },
          { permission: "pages_manage_metadata", status: "granted" },
          { permission: "pages_manage_posts", status: "granted" },
          { permission: "publish_video", status: "granted" },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/accounts")) {
      throw new Error("Page inventory should not be loaded when business_management is missing.");
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/social/facebook/native/complete/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/native/complete", {
        method: "POST",
        headers: {
          authorization: "Bearer mobile-access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userAccessToken: "facebook-user-token",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 400);
    assert.equal(payload.code, "facebook_permissions_incomplete");
    assert.match(String(payload.error || ""), /business_management/);
    assert.equal(state.restaurantUpdates.length, 0);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("native Facebook completion fails clearly when Meta returns no manageable Pages", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";

  const state = makeState();

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => createServerClientMock(state),
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/debug_token")) {
      return jsonResponse({
        data: {
          app_id: "facebook-app-id",
          type: "USER",
          user_id: "facebook-user-123",
          is_valid: true,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      });
    }

    if (
      url.origin === "https://graph.facebook.com" &&
      url.pathname.endsWith("/oauth/access_token") &&
      url.searchParams.get("grant_type") === "fb_exchange_token"
    ) {
      return jsonResponse({
        access_token: "facebook-long-lived-user-token",
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/permissions")) {
      assert.equal(
        url.searchParams.get("access_token"),
        "facebook-long-lived-user-token"
      );
      return jsonResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "business_management", status: "granted" },
          { permission: "pages_messaging", status: "granted" },
          { permission: "pages_read_engagement", status: "granted" },
          { permission: "pages_manage_metadata", status: "granted" },
          { permission: "pages_manage_posts", status: "granted" },
          { permission: "publish_video", status: "granted" },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/accounts")) {
      assert.equal(
        url.searchParams.get("access_token"),
        "facebook-long-lived-user-token"
      );
      return jsonResponse({ data: [] });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/social/facebook/native/complete/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/native/complete", {
        method: "POST",
        headers: {
          authorization: "Bearer mobile-access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userAccessToken: "facebook-user-token",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 400);
    assert.equal(payload.code, "facebook_no_managed_pages");
    assert.equal(state.restaurantUpdates.length, 0);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});
