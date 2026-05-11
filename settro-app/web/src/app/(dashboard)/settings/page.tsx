import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchFacebookManagedPages } from "@/lib/facebook-connection";
import { formatPosSwitchStatusMessage } from "@/lib/pos-switch";
import { getProviderLabel, isSupportedPosProvider, type SupportedPosProvider } from "@/lib/pos-types";
import {
  FACEBOOK_PENDING_CONNECT_COOKIE,
  parsePendingFacebookConnectState,
} from "@/lib/facebook-pending-connect";
import SettingsClient from "./SettingsClient";

type TabId = "profile" | "ordering" | "social" | "billing";

interface PendingFacebookPage {
  id: string;
  name: string;
}

interface SocialFlash {
  tone: "success" | "info" | "error";
  message: string;
}

interface OrderingFlash {
  tone: "success" | "info" | "error";
  message: string;
  details?: string[];
}

interface PosSwitchRow {
  id: string;
  from_provider: SupportedPosProvider;
  to_provider: SupportedPosProvider;
  status: "awaiting_auth" | "syncing_target_menu" | "failed" | "completed" | "cancelled";
  error: string | null;
}

interface SettingsSearchParams {
  tab?: string | string[];
  ordering?: string | string[];
  provider?: string | string[];
  switch_id?: string | string[];
  switchId?: string | string[];
  social?: string | string[];
  error?: string | string[];
  details?: string | string[];
}

function getFirstQueryValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? String(value[0] || "").trim() : String(value || "").trim();
}

function buildInitialSocialFlash(input: {
  social: string;
  error: string;
  details: string;
  pendingFacebookSelectionError: string | null;
}): SocialFlash | null {
  const { social, error, details, pendingFacebookSelectionError } = input;

  if (social === "facebook_select_page" && pendingFacebookSelectionError) {
    return null;
  }

  if (social === "facebook_connected") {
    return {
      tone: "success",
      message: "Facebook Page connected. Messaging and Studio publishing are ready.",
    };
  }

  if (social === "facebook_select_page") {
    return {
      tone: "info",
      message: "Choose which Facebook Page Settro should use for messaging and Studio publishing.",
    };
  }

  if (social === "instagram_connected") {
    return {
      tone: "success",
      message: "Instagram Business Account connected. Messaging and Studio publishing are ready.",
    };
  }

  if (social === "google_business_connected") {
    return {
      tone: "success",
      message: "Google Business Profile connected.",
    };
  }

  if (!error) return null;

  const fallback = "Social connection failed. Reconnect the account and try again.";
  const messages: Record<string, string> = {
    facebook_oauth_denied: "Facebook connection was canceled before it completed.",
    facebook_not_configured: "Facebook connect is not configured on the server.",
    no_pages_found:
      "No Facebook Pages were returned for this account. Make sure you are reconnecting with the Facebook user who can manage the Page.",
    facebook_permissions_incomplete:
      details ||
      "Facebook did not grant all required Page permissions. Reconnect Facebook and approve every requested permission.",
    facebook_pages_unavailable:
      details ||
      "Facebook returned Pages for this account, but none included a usable Page access token. Reconnect Facebook and approve every requested permission.",
    instagram_oauth_denied: "Instagram connection was canceled before it completed.",
    instagram_not_configured: "Instagram connect is not configured on the server.",
    google_oauth_denied: "Google Business connection was canceled before it completed.",
    google_not_configured: "Google Business connect is not configured on the server.",
    no_google_accounts_found: "No Google Business accounts were found for this user.",
    google_api_error: details || "Google Business returned an error while loading accounts.",
  };

  return {
    tone: "error",
    message: messages[error] || fallback,
  };
}

function resolveInitialTab(input: {
  tab: string;
  ordering: string;
  social: string;
  error: string;
  pendingFacebookPages: PendingFacebookPage[];
  pendingFacebookSelectionError: string | null;
}): TabId {
  if (input.tab === "profile" || input.tab === "ordering" || input.tab === "social" || input.tab === "billing") {
    return input.tab;
  }

  if (input.ordering) {
    return "ordering";
  }

  if (
    input.social ||
    input.error ||
    input.pendingFacebookPages.length > 0 ||
    input.pendingFacebookSelectionError
  ) {
    return "social";
  }

  return "profile";
}

function buildInitialOrderingFlash(input: {
  ordering: string;
  provider: string;
  switchRow: PosSwitchRow | null;
}): OrderingFlash | null {
  const { ordering, provider, switchRow } = input;

  if (ordering === "pos_reconnected") {
    const label = isSupportedPosProvider(provider) ? getProviderLabel(provider) : "POS";
    return {
      tone: "success",
      message: `${label} credentials refreshed successfully.`,
    };
  }

  if (ordering === "switch_pending" && switchRow) {
    return {
      tone: "info",
      message: formatPosSwitchStatusMessage({
        status: switchRow.status,
        fromProvider: switchRow.from_provider,
        toProvider: switchRow.to_provider,
        error: switchRow.error,
      }),
    };
  }

  if (ordering === "switch_completed" && switchRow) {
    const details =
      switchRow.from_provider === "clover" && switchRow.to_provider !== "clover"
        ? [
            "If you want Clover-side access removed completely, uninstall the old Clover app from the merchant account.",
          ]
        : undefined;

    return {
      tone: "success",
      message: formatPosSwitchStatusMessage({
        status: "completed",
        fromProvider: switchRow.from_provider,
        toProvider: switchRow.to_provider,
        error: switchRow.error,
      }),
      details,
    };
  }

  if (ordering === "switch_cancelled" && switchRow) {
    return {
      tone: "info",
      message: formatPosSwitchStatusMessage({
        status: "cancelled",
        fromProvider: switchRow.from_provider,
        toProvider: switchRow.to_provider,
        error: switchRow.error,
      }),
    };
  }

  if (ordering === "connect_unauthorized") {
    return {
      tone: "error",
      message: "You do not have owner access for this restaurant, so the POS connection could not start.",
    };
  }

  return null;
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<SettingsSearchParams>;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id")
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/onboarding");
  }

  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", userRestaurant.restaurant_id)
    .single();

  if (!restaurant) {
    redirect("/onboarding");
  }

  const params = searchParams ? await searchParams : {};
  const tab = getFirstQueryValue(params?.tab);
  const ordering = getFirstQueryValue(params?.ordering);
  const provider = getFirstQueryValue(params?.provider);
  const switchId = getFirstQueryValue(params?.switch_id) || getFirstQueryValue(params?.switchId);
  const social = getFirstQueryValue(params?.social);
  const error = getFirstQueryValue(params?.error);
  const details = getFirstQueryValue(params?.details);

  const cookieStore = await cookies();
  const pendingCookie = cookieStore.get(FACEBOOK_PENDING_CONNECT_COOKIE)?.value;

  let pendingFacebookPages: PendingFacebookPage[] = [];
  let pendingFacebookSelectionError: string | null = null;

  if (pendingCookie) {
    try {
      const pendingState = parsePendingFacebookConnectState(pendingCookie, {
        restaurantId: userRestaurant.restaurant_id,
      });
      const pages = await fetchFacebookManagedPages({
        accessToken: pendingState.longLivedUserToken,
      });

      if (pages.length > 1) {
        pendingFacebookPages = pages.map((page) => ({
          id: page.id,
          name: page.name,
        }));
      } else {
        pendingFacebookSelectionError =
          "Facebook page selection is no longer available. Reconnect Facebook and try again.";
      }
    } catch {
      pendingFacebookSelectionError =
        "Facebook page selection expired. Reconnect Facebook and try again.";
    }
  }

  const initialSocialFlash = buildInitialSocialFlash({
    social,
    error,
    details,
    pendingFacebookSelectionError,
  });
  let posSwitchRow: PosSwitchRow | null = null;

  if (switchId) {
    const { data } = await supabase
      .from("restaurant_pos_switches")
      .select("id, from_provider, to_provider, status, error")
      .eq("restaurant_id", userRestaurant.restaurant_id)
      .eq("id", switchId)
      .maybeSingle();

    if (
      data &&
      isSupportedPosProvider(data.from_provider) &&
      isSupportedPosProvider(data.to_provider) &&
      typeof data.id === "string" &&
      typeof data.status === "string"
    ) {
      posSwitchRow = {
        id: data.id,
        from_provider: data.from_provider,
        to_provider: data.to_provider,
        status: data.status as PosSwitchRow["status"],
        error: typeof data.error === "string" ? data.error : null,
      };
    }
  }

  const initialOrderingFlash = buildInitialOrderingFlash({
    ordering,
    provider,
    switchRow: posSwitchRow,
  });
  const initialTab = resolveInitialTab({
    tab,
    ordering,
    social,
    error,
    pendingFacebookPages,
    pendingFacebookSelectionError,
  });

  return (
    <SettingsClient
      initialRestaurant={restaurant}
      initialTab={initialTab}
      initialSocialFlash={initialSocialFlash}
      initialOrderingFlash={initialOrderingFlash}
      initialPosSwitchId={ordering === "switch_pending" ? switchId || null : null}
      pendingFacebookPages={pendingFacebookPages}
      pendingFacebookSelectionError={pendingFacebookSelectionError}
    />
  );
}
