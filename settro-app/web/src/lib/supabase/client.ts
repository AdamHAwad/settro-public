"use client";

import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { waitForBrowserAuthState } from "@/lib/auth/workos-browser-state";

type CompatBrowserSupabaseClient = SupabaseClient<any, "public", any> & {
  auth: {
    getUser: () => Promise<{ data: { user: unknown | null }; error: null }>;
    getSession: () => Promise<{ data: { session: { access_token: string | undefined; user: unknown } | null }; error: null }>;
    signOut: () => Promise<{ error: null }>;
  };
};

let browserClient: SupabaseClient<any, "public", any> | null = null;

function buildCompatAuthApi() {
  return {
    async getUser() {
      const { user } = await waitForBrowserAuthState();
      return {
        data: { user },
        error: null,
      };
    },
    async getSession() {
      const { user, getAccessToken } = await waitForBrowserAuthState();

      if (!user) {
        return {
          data: { session: null },
          error: null,
        };
      }

      return {
        data: {
          session: {
            access_token: await getAccessToken(),
            user,
          },
        },
        error: null,
      };
    },
    async signOut() {
      if (typeof window !== "undefined") {
        window.location.href = "/auth/logout";
      }

      return {
        error: null,
      };
    },
  };
}

export function createClient(): CompatBrowserSupabaseClient {
  if (!browserClient) {
    browserClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        accessToken: async () => {
          const { getAccessToken } = await waitForBrowserAuthState();
          return (await getAccessToken()) ?? null;
        },
      }
    );
  }

  return Object.assign(browserClient, {
    auth: buildCompatAuthApi(),
  }) as CompatBrowserSupabaseClient;
}
