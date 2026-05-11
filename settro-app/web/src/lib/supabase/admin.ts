import { createClient } from "@supabase/supabase-js";

/**
 * Admin Supabase client using service role key.
 * This bypasses RLS and should only be used in server-side admin routes.
 */
export function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing Supabase admin credentials");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set("apikey", serviceRoleKey);
        headers.set("Authorization", `Bearer ${serviceRoleKey}`);

        return fetch(input, {
          ...init,
          cache: "no-store",
          headers,
        });
      },
    },
  });
}
