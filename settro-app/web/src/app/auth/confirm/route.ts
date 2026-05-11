import { createLegacyServerClient } from "@/lib/supabase/legacy-server";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

const ALLOWED_TYPES: ReadonlySet<EmailOtpType> = new Set(["email", "recovery"]);

function getRedirectTarget(request: NextRequest, type: EmailOtpType): URL {
  const origin = getAppBaseUrl();
  const next = request.nextUrl.searchParams.get("next");

  if (type === "recovery") {
    if (next) {
      try {
        const url = new URL(next, origin);
        if (url.origin === origin) {
          return url;
        }
      } catch {
        // Fall back to the default recovery page below.
      }
    }

    return new URL("/update-password", origin);
  }

  if (next) {
    try {
      const url = new URL(next, origin);
      if (url.origin === origin) {
        return url;
      }
    } catch {
      // Fall back to the app root below.
    }
  }

  return new URL("/", origin);
}

export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type") as EmailOtpType | null;
  const origin = getAppBaseUrl();

  if (!tokenHash || !type || !ALLOWED_TYPES.has(type)) {
    return NextResponse.redirect(
      new URL("/login?error=invalid_or_expired_link", origin)
    );
  }

  const supabase = await createLegacyServerClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });

  if (error) {
    return NextResponse.redirect(
      new URL("/login?error=invalid_or_expired_link", origin)
    );
  }

  return NextResponse.redirect(getRedirectTarget(request, type));
}
