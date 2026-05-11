import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveServerAuth } from "@/lib/auth/server-auth";

type CompatServerSupabaseClient = SupabaseClient<any, "public", any> & {
  auth: {
    getUser: () => Promise<{ data: { user: unknown | null }; error: null }>;
    getSession: () => Promise<{ data: { session: { access_token: string | undefined; user: unknown } | null }; error: null }>;
  };
};

export async function createClient(): Promise<CompatServerSupabaseClient> {
  const auth = await resolveServerAuth();
  const user = auth.user;
  const useLocalWorkOSBridge =
    process.env.SETTRO_LOCAL_WORKOS_ADMIN_BRIDGE === "true" && Boolean(user);
  const useBearerWorkOSBridge = auth.source === "bearer" && Boolean(user);

  const client = useLocalWorkOSBridge || useBearerWorkOSBridge
    ? createAdminClient()
    : createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          accessToken: async () => auth.accessToken ?? null,
        }
      );

  return Object.assign(client, {
    auth: {
      async getUser() {
        return {
          data: { user },
          error: null,
        };
      },
      async getSession() {
        return {
          data: {
            session: user
              ? {
                  access_token: auth.accessToken,
                  user,
                }
              : null,
          },
          error: null,
        };
      },
    },
  }) as CompatServerSupabaseClient;
}
