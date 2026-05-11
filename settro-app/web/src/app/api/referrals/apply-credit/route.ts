import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";

// POST - Deprecated: referral credits are now applied automatically.
export async function POST() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    return NextResponse.json({
      success: true,
      message:
        "Referral credits are now applied automatically to your Stripe billing balance.",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error applying referral credit:", error);
    return NextResponse.json(
      { error: "Failed to apply credit" },
      { status: 500 }
    );
  }
}
