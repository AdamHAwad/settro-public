import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getWorkOSClient } from "@/lib/auth/workos";
import { createSupabaseWorkOSIdentitySyncRepository, handleWorkOSIdentitySyncCronRequest, runWorkOSIdentitySync } from "@/lib/workos-identity-sync.mjs";
import { createAdminClient } from "@/lib/supabase/admin";

const CRON_SECRET = process.env.CRON_SECRET;

function reportWorkOSIdentityIncident(payload: Record<string, unknown>) {
  console.error("workos_identity_sync_incident", payload);
  Sentry.captureMessage("workos_identity_sync_incident", {
    level: "error",
    extra: payload,
  });
}

export async function POST(request: NextRequest) {
  try {
    const response = await handleWorkOSIdentitySyncCronRequest({
      authorizationHeader: request.headers.get("authorization"),
      cronSecret: CRON_SECRET,
      runSync: async () => {
        const supabase = createAdminClient();
        return runWorkOSIdentitySync({
          repository: createSupabaseWorkOSIdentitySyncRepository(supabase),
          supabase,
          workos: getWorkOSClient(),
          reportIncident: reportWorkOSIdentityIncident,
        });
      },
    });

    if (response.status === 204) {
      return new NextResponse(null, {
        status: 204,
      });
    }

    return NextResponse.json(response.body, {
      status: response.status,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("workos_identity_sync_failed", error);
    return NextResponse.json(
      {
        error: "WorkOS identity sync failed",
      },
      {
        status: 500,
      }
    );
  }
}
