import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { createWorkOS } from "@workos-inc/node";
import {
  createSupabaseWorkOSIdentitySyncRepository,
  runWorkOSIdentitySync,
} from "../../web/src/lib/workos-identity-sync.mjs";

function required(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function createSupabaseAdminClient() {
  return createClient(
    required("NEXT_PUBLIC_SUPABASE_URL"),
    required("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

function createWorkOSClient() {
  return createWorkOS({
    apiKey: required("WORKOS_API_KEY"),
    clientId: required("WORKOS_CLIENT_ID"),
  });
}

async function main() {
  const supabase = createSupabaseAdminClient();
  const workos = createWorkOSClient();
  const result = await runWorkOSIdentitySync({
    repository: createSupabaseWorkOSIdentitySyncRepository(supabase),
    supabase,
    workos,
    reportIncident(payload) {
      console.error("workos_identity_sync_incident", JSON.stringify(payload));
    },
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
