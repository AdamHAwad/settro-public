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

function loadModule(relativePath) {
  return import(pathToFileURL(path.resolve(APP_ROOT, relativePath)).href);
}

test("createSocialOauthPendingSession supports native Instagram flows before a long-lived token exists", async () => {
  const originalEnv = { ...process.env };
  process.env.SUPABASE_SERVICE_ROLE_KEY =
    "test-service-role-key-for-social-oauth-sessions";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

  const recorded = {
    insertedRow: null,
  };

  setWebModuleMocks({
    "/supabase/admin": {
      createAdminClient() {
        return {
          from(table) {
            assert.equal(table, "social_oauth_pending_sessions");
            return {
              insert(payload) {
                recorded.insertedRow = payload;
                return {
                  select() {
                    return {
                      async single() {
                        return {
                          data: {
                            id: "pending-instagram-session",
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
          },
        };
      },
    },
  });

  try {
    const { createSocialOauthPendingSession } = await loadModule(
      "web/src/lib/social-oauth-pending-sessions.ts"
    );

    const pendingSession = await createSocialOauthPendingSession({
      provider: "instagram",
      restaurantId: "restaurant_123",
      createdBy: "user_123",
      callbackTarget: "settrostudio://social/instagram",
    });

    assert.equal(pendingSession.id, "pending-instagram-session");
    assert.equal(recorded.insertedRow.provider, "instagram");
    assert.equal(
      recorded.insertedRow.encrypted_long_lived_user_token,
      null,
      "Native Instagram connect should not require a long-lived token before Meta redirects back"
    );
  } finally {
    process.env = originalEnv;
  }
});

test("native Facebook connect stores only an opaque pending session id in OAuth state", async () => {
  const originalEnv = { ...process.env };
  process.env.FACEBOOK_APP_ID = "facebook-app-id";
  process.env.NEXT_PUBLIC_APP_URL = "https://settro.example";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => ({
        auth: {
          getUser: async () => ({
            data: {
              user: { id: "user_123" },
            },
          }),
        },
        from(table) {
          assert.equal(table, "user_restaurants");
          return {
            select() {
              return {
                eq() {
                  return this;
                },
                async single() {
                  return {
                    data: { restaurant_id: "restaurant_123" },
                    error: null,
                  };
                },
              };
            },
          };
        },
      }),
    },
    "/supabase/admin": {
      createAdminClient() {
        return {
          from(table) {
            assert.equal(table, "social_oauth_pending_sessions");
            return {
              insert(payload) {
                return {
                  select() {
                    return {
                      async single() {
                        return {
                          data: {
                            id: "pending-facebook-session",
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
          },
        };
      },
    },
  });

  try {
    const { POST } = await loadModule(
      "web/src/app/api/social/facebook/connect/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/facebook/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          callbackTarget: "settrostudio://social/facebook",
        }),
      })
    );
    const payload = await response.json();
    const authURL = new URL(payload.url);
    const stateData = JSON.parse(
      Buffer.from(authURL.searchParams.get("state"), "base64").toString()
    );

    assert.equal(stateData.pendingSessionId, "pending-facebook-session");
    assert.equal("restaurantId" in stateData, false);
    assert.equal("callbackTarget" in stateData, false);
  } finally {
    process.env = originalEnv;
  }
});

test("native Instagram connect stores only an opaque pending session id in OAuth state", async () => {
  const originalEnv = { ...process.env };
  process.env.INSTAGRAM_CLIENT_ID = "instagram-client-id";
  process.env.NEXT_PUBLIC_APP_URL = "https://settro.example";

  setWebModuleMocks({
    "/supabase/server": {
      createClient: async () => ({
        auth: {
          getUser: async () => ({
            data: {
              user: { id: "user_123" },
            },
          }),
        },
        from(table) {
          assert.equal(table, "user_restaurants");
          return {
            select() {
              return {
                eq() {
                  return this;
                },
                async single() {
                  return {
                    data: { restaurant_id: "restaurant_123" },
                    error: null,
                  };
                },
              };
            },
          };
        },
      }),
    },
    "/supabase/admin": {
      createAdminClient() {
        return {
          from(table) {
            assert.equal(table, "social_oauth_pending_sessions");
            return {
              insert(payload) {
                return {
                  select() {
                    return {
                      async single() {
                        return {
                          data: {
                            id: "pending-instagram-session",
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
          },
        };
      },
    },
  });

  try {
    const { POST } = await loadModule(
      "web/src/app/api/social/instagram/connect/route.ts"
    );
    const response = await POST(
      new Request("https://settro.example/api/social/instagram/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          callbackTarget: "settrostudio://social/instagram",
        }),
      })
    );
    const payload = await response.json();
    const authURL = new URL(payload.url);
    const stateData = JSON.parse(
      Buffer.from(authURL.searchParams.get("state"), "base64").toString()
    );

    assert.equal(stateData.pendingSessionId, "pending-instagram-session");
    assert.equal("restaurantId" in stateData, false);
    assert.equal("callbackTarget" in stateData, false);
  } finally {
    process.env = originalEnv;
  }
});
