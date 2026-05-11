import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import {
  refreshGoogleToken,
  updateBusinessPhone,
  appendToBusinessDescription,
  getBusinessLocation,
} from "@/lib/google-business";
import * as Sentry from "@sentry/nextjs";

async function verifyAdmin() {
  const session = await getAdminSession();
  return session;
}

// GET - Fetch current Google Business Profile info
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await verifyAdmin();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const supabase = createAdminClient();

    const { data: restaurant, error } = await supabase
      .from("restaurants")
      .select(
        "google_business_profile_account_id, google_business_profile_location_id, google_business_profile_name, google_business_profile_access_token, google_business_profile_refresh_token, twilio_number"
      )
      .eq("id", id)
      .single();

    if (error || !restaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    if (!restaurant.google_business_profile_location_id) {
      return NextResponse.json(
        { error: "Google Business Profile not connected" },
        { status: 400 }
      );
    }

    // Refresh token if needed and get current business info
    let accessToken = restaurant.google_business_profile_access_token;

    if (restaurant.google_business_profile_refresh_token) {
      try {
        const refreshed = await refreshGoogleToken(
          restaurant.google_business_profile_refresh_token
        );
        accessToken = refreshed.access_token;

        // Update the stored access token
        await supabase
          .from("restaurants")
          .update({ google_business_profile_access_token: accessToken })
          .eq("id", id);
      } catch (refreshError) {
        console.error("Failed to refresh token:", refreshError);
        // Continue with existing token, it might still work
      }
    }

    // Get current business info from Google
    const locationInfo = await getBusinessLocation(
      restaurant.google_business_profile_location_id,
      accessToken!
    );

    return NextResponse.json({
      connected: true,
      accountId: restaurant.google_business_profile_account_id,
      locationId: restaurant.google_business_profile_location_id,
      businessName: restaurant.google_business_profile_name,
      twilioNumber: restaurant.twilio_number,
      currentPhone: locationInfo.phoneNumbers?.primaryPhone || null,
      currentDescription: locationInfo.profile?.description || null,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error fetching Google Business info:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch info" },
      { status: 500 }
    );
  }
}

// POST - Update Google Business Profile (phone or description)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await verifyAdmin();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { action, phoneNumber, descriptionText } = body;

    const supabase = createAdminClient();

    const { data: restaurant, error } = await supabase
      .from("restaurants")
      .select(
        "google_business_profile_location_id, google_business_profile_access_token, google_business_profile_refresh_token, twilio_number"
      )
      .eq("id", id)
      .single();

    if (error || !restaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    if (!restaurant.google_business_profile_location_id) {
      return NextResponse.json(
        { error: "Google Business Profile not connected" },
        { status: 400 }
      );
    }

    // Refresh token
    let accessToken = restaurant.google_business_profile_access_token;

    if (restaurant.google_business_profile_refresh_token) {
      try {
        const refreshed = await refreshGoogleToken(
          restaurant.google_business_profile_refresh_token
        );
        accessToken = refreshed.access_token;

        // Update the stored access token
        await supabase
          .from("restaurants")
          .update({ google_business_profile_access_token: accessToken })
          .eq("id", id);
      } catch (refreshError) {
        console.error("Failed to refresh token:", refreshError);
      }
    }

    if (!accessToken) {
      return NextResponse.json(
        { error: "No valid access token" },
        { status: 400 }
      );
    }

    const locationId = restaurant.google_business_profile_location_id;

    if (action === "update_phone") {
      const phone = phoneNumber || restaurant.twilio_number;
      if (!phone) {
        return NextResponse.json(
          { error: "No phone number provided and no Twilio number configured" },
          { status: 400 }
        );
      }

      await updateBusinessPhone(locationId, accessToken, phone);

      await logAdminAction(
        {
          admin_username: session.username,
          action_type: "google_business_phone_update",
          resource_type: "restaurant",
          resource_id: id,
          details: { phone },
        },
        request
      );

      return NextResponse.json({
        success: true,
        message: `Phone updated to ${phone}`,
      });
    }

    if (action === "append_description") {
      const text =
        descriptionText ||
        "Text our phone number, Facebook, or Instagram to order!";

      const result = await appendToBusinessDescription(
        locationId,
        accessToken,
        text
      );

      await logAdminAction(
        {
          admin_username: session.username,
          action_type: "google_business_description_update",
          resource_type: "restaurant",
          resource_id: id,
          details: {
            textAppended: text,
            oldDescription: result.oldDescription,
            newDescription: result.newDescription,
          },
        },
        request
      );

      return NextResponse.json({
        success: true,
        message:
          result.oldDescription === result.newDescription
            ? "Text already present in description"
            : "Description updated successfully",
        oldDescription: result.oldDescription,
        newDescription: result.newDescription,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error updating Google Business:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to update profile",
      },
      { status: 500 }
    );
  }
}
