import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getRestaurantRedirectTarget,
  unwrapRelatedRestaurant,
} from "@/lib/restaurant-access";
import { isAiEmployeeEnabled } from "@/lib/ai-employee/config";
import type { AiEmployeeRestaurantContext } from "@/lib/ai-employee/types";

type RestaurantJoin = {
  id: string | null;
  name: string | null;
  timezone: string | null;
  subscription_status: string | null;
  subscription_plan: string | null;
  onboarding_completed: boolean | null;
  install_source: string | null;
  ordering_site_type: string | null;
  ordering_site_config: unknown;
  clover_merchant_id: string | null;
  facebook_page_id: string | null;
  facebook_page_access_token: string | null;
  instagram_account_id: string | null;
  instagram_access_token: string | null;
};

interface LoadedContext {
  supabase: Awaited<ReturnType<typeof createClient>>;
  context: AiEmployeeRestaurantContext;
}

type LoadedContextResult =
  | { kind: "ok"; value: LoadedContext }
  | { kind: "redirect"; href: string }
  | { kind: "api_error"; status: number; error: string; code: string };

async function loadAiEmployeeContext(): Promise<LoadedContextResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      kind: "redirect",
      href: "/login",
    };
  }

  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select(
      "restaurant_id, restaurants(id, name, timezone, subscription_status, subscription_plan, onboarding_completed, install_source, ordering_site_type, ordering_site_config, clover_merchant_id, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token)"
    )
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    return {
      kind: "redirect",
      href: "/register",
    };
  }

  const restaurant = unwrapRelatedRestaurant(
    userRestaurant.restaurants as RestaurantJoin | RestaurantJoin[] | null
  );

  const redirectTarget = restaurant
    ? getRestaurantRedirectTarget(restaurant)
    : "/register";

  if (!restaurant || redirectTarget !== "/dashboard") {
    return {
      kind: "redirect",
      href: redirectTarget,
    };
  }

  return {
    kind: "ok",
    value: {
      supabase,
      context: {
        userId: user.id,
        restaurantId: userRestaurant.restaurant_id,
        restaurantName: restaurant.name || "My Restaurant",
        restaurantTimeZone: restaurant.timezone || "UTC",
        subscriptionPlan: restaurant.subscription_plan,
        facebookConnected: Boolean(
          restaurant.facebook_page_id && restaurant.facebook_page_access_token
        ),
        instagramConnected: Boolean(
          restaurant.instagram_account_id && restaurant.instagram_access_token
        ),
      },
    },
  };
}

export async function getAiEmployeePageContext(): Promise<LoadedContext> {
  if (!isAiEmployeeEnabled()) {
    redirect("/dashboard");
  }

  const loaded = await loadAiEmployeeContext();
  if (loaded.kind !== "ok") {
    redirect(loaded.kind === "redirect" ? loaded.href : "/dashboard");
  }

  return loaded.value;
}

export async function getAiEmployeeApiContext(): Promise<
  LoadedContext | { response: NextResponse }
> {
  if (!isAiEmployeeEnabled()) {
    return {
      response: NextResponse.json(
        {
          error: "AI Employee is disabled",
          code: "ai_employee_disabled",
        },
        { status: 403 }
      ),
    };
  }

  const loaded = await loadAiEmployeeContext();
  if (loaded.kind !== "ok") {
    if (loaded.kind === "redirect") {
      const status = loaded.href === "/login" ? 401 : 404;
      return {
        response: NextResponse.json(
          {
            error: status === 401 ? "Unauthorized" : "Restaurant not found",
            code: status === 401 ? "unauthorized" : "restaurant_not_found",
          },
          { status }
        ),
      };
    }

    return {
      response: NextResponse.json(
        { error: loaded.error, code: loaded.code },
        { status: loaded.status }
      ),
    };
  }

  return loaded.value;
}
