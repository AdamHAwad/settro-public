import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { createWorkOS } from "@workos-inc/node";
import {
  createSupabaseWorkOSIdentitySyncRepository,
  reconcileWorkOSIdentity,
} from "../web/src/lib/workos-identity-sync.mjs";

function required(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function parseMode(argv) {
  const flags = new Set(argv.slice(2));
  const dryRun = flags.has("--dry-run");
  const apply = flags.has("--apply");

  if (dryRun === apply) {
    throw new Error("Pass exactly one of --dry-run or --apply");
  }

  return {
    apply,
  };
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
  const { apply } = parseMode(process.argv);
  const supabase = createSupabaseAdminClient();
  const workos = createWorkOSClient();
  const summary = await reconcileWorkOSIdentity({
    repository: createSupabaseWorkOSIdentitySyncRepository(supabase),
    supabase,
    workos,
    apply,
    reportIncident(payload) {
      console.error("workos_identity_reconcile_incident", JSON.stringify(payload));
    },
  });

  console.log(
    JSON.stringify(
      {
        mode: apply ? "apply" : "dry-run",
        ...summary,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
