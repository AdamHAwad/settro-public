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

function createAdminMock(state) {
  return {
    from(table) {
      if (table === "social_oauth_pending_sessions") {
        return {
          select() {
            const filters = {};
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              async maybeSingle() {
                const session =
                  state.pendingSessions.find((candidate) =>
                    Object.entries(filters).every(([key, value]) => candidate[key] === value)
                  ) || null;
                return { data: session, error: null };
              },
            };
          },
          update(payload) {
            const filters = {};
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              select() {
                return {
                  async single() {
                    const index = state.pendingSessions.findIndex((candidate) =>
                      Object.entries(filters).every(([key, value]) => candidate[key] === value)
                    );
                    if (index === -1) {
                      return { data: null, error: new Error("Session not found") };
                    }

                    state.pendingSessions[index] = {
                      ...state.pendingSessions[index],
                      ...payload,
                    };
                    return { data: state.pendingSessions[index], error: null };
                  },
                };
              },
            };
          },
          delete() {
            return {
              eq(column, value) {
                state.pendingSessions = state.pendingSessions.filter(
                  (candidate) => candidate[column] !== value
                );
                return { error: null };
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

      throw new Error(`Unexpected admin table ${table}`);
    },
  };
}

function createServerClientMock(state) {
  return {
    auth: {
      getUser: async () => ({
        data: {
          user: { id: "user_123" },
        },
      }),
    },
    from(table) {
      if (table === "user_restaurants") {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              async single() {
                return {
                  data: { restaurant_id: state.restaurant.id },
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
        };
      }

      throw new Error(`Unexpected server table ${table}`);
    },
  };
}

test("mobile Instagram callback succeeds from a pending session without browser auth", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_APP_URL = "https://settro.example";
  process.env.INSTAGRAM_CLIENT_ID = "instagram-client-id";
  process.env.INSTAGRAM_APP_SECRET = "instagram-app-secret";
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";

  const state = {
    pendingSessions: [
      {
        id: "pending-instagram-session",
        provider: "instagram",
        restaurant_id: "restaurant_123",
        created_by: "user_123",
        encrypted_long_lived_user_token: null,
        facebook_oauth_user_id: null,
        candidate_pages: [],
        callback_target: "settrostudio://social/instagram",
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      },
    ],
    restaurant: {
      id: "restaurant_123",
      instagram_account_id: null,
      instagram_business_account_id: null,
      facebook_page_id: null,
      facebook_page_access_token: null,
    },
    restaurantUpdates: [],
  };

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => {
        throw new Error("Browser auth should not be used for native Instagram callbacks.");
      },
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://api.instagram.com" && url.pathname === "/oauth/access_token") {
      assert.equal(init?.method, "POST");
      return jsonResponse({
        access_token: "short-lived-instagram-token",
        user_id: "ig_user_123",
      });
    }

    if (url.origin === "https://graph.instagram.com" && url.pathname === "/access_token") {
      return jsonResponse({
        access_token: "long-lived-instagram-token",
      });
    }

    if (url.origin === "https://graph.instagram.com" && url.pathname === "/me") {
      return jsonResponse({
        id: "178_business_id",
        user_id: "ig_user_123",
        username: "harborhearth",
      });
    }

    if (url.origin === "https://graph.instagram.com" && url.pathname.endsWith("/subscribed_apps")) {
      return jsonResponse({ success: true });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { GET } = await loadRoute("web/src/app/api/social/instagram/callback/route.ts");
    const stateParam = Buffer.from(
      JSON.stringify({ pendingSessionId: "pending-instagram-session" })
    ).toString("base64");
    const response = await GET({
      nextUrl: new URL(
        `https://settro.example/api/social/instagram/callback?code=instagram-code&state=${encodeURIComponent(stateParam)}`
      ),
    });

    assert.equal(response.status, 307);
    assert.equal(
      response.headers.get("location"),
      "settrostudio://social/instagram?social=instagram_connected"
    );
    assert.equal(state.restaurantUpdates.length, 1);
    assert.equal(
      state.restaurantUpdates[0].instagram_access_token,
      "long-lived-instagram-token"
    );
    assert.equal(state.pendingSessions.length, 0);
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("mobile Facebook callback reuses the existing pending session when multiple pages are returned", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  process.env.NEXT_PUBLIC_APP_URL = "https://settro.example";
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.FACEBOOK_APP_SECRET = "facebook-app-secret";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key-for-facebook-pending-session";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

  const state = {
    pendingSessions: [
      {
        id: "pending-facebook-session",
        provider: "facebook",
        restaurant_id: "restaurant_123",
        created_by: "user_123",
        encrypted_long_lived_user_token: null,
        facebook_oauth_user_id: null,
        candidate_pages: [],
        callback_target: "settrostudio://social/facebook",
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      },
    ],
    restaurant: {
      id: "restaurant_123",
    },
    restaurantUpdates: [],
  };

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => {
        throw new Error("Browser auth should not be used for native Facebook callbacks.");
      },
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/oauth/access_token")) {
      if (url.searchParams.get("code")) {
        return jsonResponse({ access_token: "short-lived-facebook-token" });
      }

      if (url.searchParams.get("fb_exchange_token")) {
        return jsonResponse({ access_token: "long-lived-facebook-token" });
      }
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me")) {
      return jsonResponse({ id: "facebook-user-123" });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/permissions")) {
      return jsonResponse({
        data: [
          { permission: "pages_show_list", status: "granted" },
          { permission: "business_management", status: "granted" },
          { permission: "pages_manage_metadata", status: "granted" },
          { permission: "pages_messaging", status: "granted" },
          { permission: "pages_read_engagement", status: "granted" },
          { permission: "pages_manage_posts", status: "granted" },
          { permission: "publish_video", status: "granted" },
        ],
      });
    }

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/me/accounts")) {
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
    const { GET } = await loadRoute("web/src/app/api/social/facebook/callback/route.ts");
    const stateParam = Buffer.from(
      JSON.stringify({ pendingSessionId: "pending-facebook-session" })
    ).toString("base64");
    const response = await GET({
      nextUrl: new URL(
        `https://settro.example/api/social/facebook/callback?code=facebook-code&state=${encodeURIComponent(stateParam)}`
      ),
    });

    assert.equal(response.status, 307);
    assert.equal(
      response.headers.get("location"),
      "settrostudio://social/facebook?social=facebook_select_page&pendingSessionId=pending-facebook-session"
    );
    assert.equal(state.pendingSessions.length, 1);
    assert.equal(state.pendingSessions[0].facebook_oauth_user_id, "facebook-user-123");
    assert.equal(state.pendingSessions[0].candidate_pages.length, 2);
    assert.equal(state.restaurantUpdates.length, 0);
    assert.notEqual(
      state.pendingSessions[0].encrypted_long_lived_user_token,
      null
    );
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test("mobile Facebook page selection succeeds from the pending session without browser auth", async () => {
  const originalFetch = global.fetch;

  const state = {
    pendingSessions: [
      {
        id: "pending-facebook-session",
        provider: "facebook",
        restaurant_id: "restaurant_123",
        created_by: "user_123",
        encrypted_long_lived_user_token: null,
        facebook_oauth_user_id: "facebook-user-123",
        candidate_pages: [
          {
            id: "page_1",
            name: "Harbor Hearth Main",
            accessToken: "page-token-1",
          },
        ],
        callback_target: "settrostudio://social/facebook",
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      },
    ],
    restaurant: {
      id: "restaurant_123",
    },
    restaurantUpdates: [],
  };

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => {
        throw new Error("Browser auth should not be used for mobile page selection.");
      },
    },
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
  });

  global.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);

    if (url.origin === "https://graph.facebook.com" && url.pathname.endsWith("/subscribed_apps")) {
      return jsonResponse({ success: true });
    }

    throw new Error(`Unexpected fetch ${url.toString()}`);
  };

  try {
    const { POST } = await loadRoute("web/src/app/api/social/facebook/select-page/route.ts");
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/select-page", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pendingSessionId: "pending-facebook-session",
          pageId: "page_1",
        }),
      })
    );
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(
      payload.redirectUrl,
      "settrostudio://social/facebook?social=facebook_connected"
    );
    assert.equal(state.restaurantUpdates.length, 1);
    assert.equal(state.restaurantUpdates[0].facebook_page_id, "page_1");
    assert.equal(state.pendingSessions.length, 0);

    setWebModuleMocks({
      "/supabase/server": {
        createClient: async () => createServerClientMock(state),
      },
      "/supabase/admin": {
        createAdminClient: () => createAdminMock(state),
      },
    });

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
    global.fetch = originalFetch;
  }
});
