import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import * as Sentry from "@sentry/nextjs";

// Use service role to validate referral codes (public endpoint)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// POST - Validate a referral code
export async function POST(request: NextRequest) {
  try {
    const { code } = await request.json();

    if (!code) {
      return NextResponse.json(
        { error: "Referral code is required" },
        { status: 400 }
      );
    }

    // Normalize code (uppercase, trim whitespace)
    const normalizedCode = code.toUpperCase().trim();

    // Find restaurant with this referral code
    const { data: restaurant, error } = await supabaseAdmin
      .from("restaurants")
      .select("id, name")
      .eq("referral_code", normalizedCode)
      .single();

    if (error || !restaurant) {
      return NextResponse.json(
        { valid: false, error: "Invalid referral code" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      valid: true,
      referrerName: restaurant.name,
      referrerId: restaurant.id,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error validating referral code:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
