import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import { getWorkOSClient } from "@/lib/auth/workos";
import { applyQualifiedReferralRewardsForRestaurant } from "@/lib/referrals/rewards";
import * as Sentry from "@sentry/nextjs";

export async function POST(request: NextRequest) {
  try {
    const { email, password, restaurantName, timezone, stripeCustomerId } = await request.json();

    // Validate required fields
    if (!email || !password || !restaurantName) {
      return NextResponse.json(
        { error: "Email, password, and restaurant name are required" },
        { status: 400 }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: "Invalid email format" },
        { status: 400 }
      );
    }

    // Validate password strength
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const workos = getWorkOSClient();
    const appUserId = crypto.randomUUID();

    const workosUser = await workos.userManagement.createUser({
      email,
      password,
      emailVerified: true,
      externalId: appUserId,
      metadata: {
        restaurant_name: restaurantName,
      },
    });

    const { error: appUserError } = await supabase.from("app_users").insert({
      id: appUserId,
      workos_user_id: workosUser.id,
      email: workosUser.email,
      email_verified: workosUser.emailVerified,
      first_name: workosUser.firstName,
      last_name: workosUser.lastName,
      profile_picture_url: workosUser.profilePictureUrl,
    });

    if (appUserError) {
      throw appUserError;
    }

    const { data: restaurant, error: restaurantCreateError } = await supabase
      .from("restaurants")
      .insert({
        name: restaurantName,
        timezone: timezone || "America/New_York",
        onboarding_step: 1,
        onboarding_completed: false,
        ordering_site_type: "square",
      })
      .select("id, name")
      .single();

    if (restaurantCreateError || !restaurant) {
      throw restaurantCreateError ?? new Error("Failed to create restaurant");
    }

    const organization = await workos.organizations.createOrganization({
      name: restaurantName,
      externalId: restaurant.id,
      metadata: {
        restaurant_id: restaurant.id,
      },
    });

    await workos.userManagement.createOrganizationMembership({
      organizationId: organization.id,
      userId: workosUser.id,
      roleSlug: "owner",
    });

    // Update the restaurant with additional fields including Stripe customer ID if provided
    const updateData: Record<string, unknown> = {
      workos_organization_id: organization.id,
    };

    // If Stripe customer ID is provided, set it and mark subscription as active
    if (stripeCustomerId) {
      updateData.stripe_customer_id = stripeCustomerId;
      updateData.subscription_status = "active";
    }

    const { data: updatedRestaurant, error: updateError } = await supabase
      .from("restaurants")
      .update(updateData)
      .eq("id", restaurant.id)
      .select("id, name")
      .single();

    if (updateError) {
      console.error("Restaurant update error:", updateError);
    }

    if (stripeCustomerId) {
      await applyQualifiedReferralRewardsForRestaurant(supabase, restaurant.id);
    }

    const { error: membershipError } = await supabase.from("user_restaurants").insert({
      user_id: appUserId,
      restaurant_id: restaurant.id,
      role: "owner",
    });

    if (membershipError) {
      throw membershipError;
    }

    // Log account creation
    const session = await getAdminSession();
    if (session) {
      await logAdminAction(
        {
          admin_username: session.username,
          action_type: "account_create",
          resource_type: "user",
          resource_id: appUserId,
          details: {
            email,
            restaurant_name: restaurantName,
            restaurant_id: restaurant.id,
            workos_user_id: workosUser.id,
          },
        },
        request
      );
    }

    return NextResponse.json({
      success: true,
      user: {
        id: appUserId,
        email: workosUser.email,
        workosUserId: workosUser.id,
      },
      restaurant: {
        id: restaurant.id,
        name: updatedRestaurant?.name || restaurant.name,
        workosOrganizationId: organization.id,
      },
    });
  } catch (error) {
    if (error instanceof Error && /already exists|already registered|duplicate/i.test(error.message)) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 409 }
      );
    }

    Sentry.captureException(error);
    console.error("Create account error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
