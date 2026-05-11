"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn, formatDateTime, PLAN_PRICES, getPlanDisplayName } from "@/lib/utils";
import { fetchJson, getFetchErrorMessage } from "@/lib/dashboard/fetchers";
import { getPosProviderLogoClassName, getPosProviderLogoSrc } from "@/lib/pos-provider-logo";
import {
  getEnabledPosTypes,
  getOtherPosProvider,
  getProviderLabel,
  isSupportedPosProvider,
  type SupportedPosProvider,
} from "@/lib/pos-types";
import {
  formatPosSwitchStatusMessage,
  isNonTerminalPosSwitchStatus,
  type PosSwitchStatus,
} from "@/lib/pos-switch";
import NewStep3MenuPreview from "@/components/onboarding/NewStep3MenuPreview";
import {
  User,
  ShoppingBag,
  CreditCard,
  Save,
  Loader2,
  CheckCircle,
  ExternalLink,
  Share2,
  Facebook,
  Instagram,
  Unlink,
  Building2,
  RefreshCw,
} from "lucide-react";
import { AppSelect } from "@/components/ui/app-select";

type TabId = "profile" | "ordering" | "social" | "billing";

interface Tab {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const tabs: Tab[] = [
  { id: "profile", label: "Profile", icon: User },
  { id: "ordering", label: "Ordering", icon: ShoppingBag },
  { id: "social", label: "Social", icon: Share2 },
  { id: "billing", label: "Billing", icon: CreditCard },
];

interface Restaurant {
  id: string;
  name: string;
  timezone: string;
  ordering_url: string | null;
  ordering_site_type: string | null;
  ordering_site_config?: Record<string, unknown> | null;
  twilio_number: string | null;
  primary_forward_number: string | null;
  subscription_status: string;
  subscription_plan: string | null;
  trial_ends_at: string | null;
  open_hours: Record<string, { open: string; close: string }> | null;
  facebook_page_id: string | null;
  facebook_page_access_token: string | null;
  facebook_page_name: string | null;
  instagram_account_id: string | null;
  instagram_account_name: string | null;
  instagram_access_token: string | null;
  google_review_url: string | null;
  google_business_profile_account_id: string | null;
  google_business_profile_location_id: string | null;
  google_business_profile_name: string | null;
}

type BusinessHours = Record<string, { open: string; close: string; closed: boolean }>;

const defaultBusinessHours: BusinessHours = {
  monday: { open: "09:00", close: "21:00", closed: false },
  tuesday: { open: "09:00", close: "21:00", closed: false },
  wednesday: { open: "09:00", close: "21:00", closed: false },
  thursday: { open: "09:00", close: "21:00", closed: false },
  friday: { open: "09:00", close: "22:00", closed: false },
  saturday: { open: "10:00", close: "22:00", closed: false },
  sunday: { open: "10:00", close: "20:00", closed: false },
};

const timezones = [
  { value: "America/New_York", label: "Eastern Time (ET)" },
  { value: "America/Chicago", label: "Central Time (CT)" },
  { value: "America/Denver", label: "Mountain Time (MT)" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT)" },
  { value: "America/Anchorage", label: "Alaska Time (AKT)" },
  { value: "Pacific/Honolulu", label: "Hawaii Time (HT)" },
];

interface SettingsClientProps {
  initialRestaurant: Restaurant;
  initialTab: TabId;
  initialSocialFlash: SocialFlash | null;
  initialOrderingFlash: OrderingFlash | null;
  initialPosSwitchId: string | null;
  pendingFacebookPages: PendingFacebookPage[];
  pendingFacebookSelectionError: string | null;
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

interface PendingFacebookPage {
  id: string;
  name: string;
}

interface PosSwitchRecord {
  id: string;
  from_provider: SupportedPosProvider;
  to_provider: SupportedPosProvider;
  status: PosSwitchStatus;
  error: string | null;
  started_at: string | null;
  authorization_completed_at: string | null;
  menu_sync_completed_at: string | null;
  completed_at: string | null;
}

interface TargetMenuSyncState {
  pos_type?: string;
  scrape_status?: string;
  scrape_error?: string | null;
  last_synced_at?: string | null;
  item_count?: number | null;
  category_count?: number | null;
}

interface FacebookReadbackResponse {
  page: {
    id: string;
    name: string;
  };
  videos: Array<{
    id: string;
    description: string | null;
    updatedTime: string;
  }>;
}

function dayKeyToName(dayKey: string): keyof BusinessHours {
  return dayKey === "mon"
    ? "monday"
    : dayKey === "tue"
      ? "tuesday"
      : dayKey === "wed"
        ? "wednesday"
        : dayKey === "thu"
          ? "thursday"
          : dayKey === "fri"
            ? "friday"
            : dayKey === "sat"
              ? "saturday"
              : "sunday";
}

function isClosedAllDaySentinel(open: string, close: string): boolean {
  const o = String(open || "").trim();
  const c = String(close || "").trim();
  return Boolean(o && c && o === c);
}

function toFormOpenHours(openHours: Restaurant["open_hours"]): BusinessHours {
  // Always return a complete 7-day map so downstream UI updates don't need to
  // guard against missing days.
  const out: BusinessHours = {
    monday: { ...defaultBusinessHours.monday },
    tuesday: { ...defaultBusinessHours.tuesday },
    wednesday: { ...defaultBusinessHours.wednesday },
    thursday: { ...defaultBusinessHours.thursday },
    friday: { ...defaultBusinessHours.friday },
    saturday: { ...defaultBusinessHours.saturday },
    sunday: { ...defaultBusinessHours.sunday },
  };

  if (!openHours) {
    return out;
  }

  const keys = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
  for (const key of keys) {
    const dayName = dayKeyToName(key);
    const value = openHours[key];

    // If a day is missing, treat it as closed (this is how manual settings are stored today).
    if (!value) {
      out[dayName] = { ...out[dayName], closed: true };
      continue;
    }

    const open = String(value.open || "").trim();
    const close = String(value.close || "").trim();
    const isClosed = isClosedAllDaySentinel(open, close);

    // If the day is closed (provider sentinel or user config), keep reasonable defaults
    // so toggling "Open" back on doesn't show "00:00" times.
    out[dayName] = {
      open: isClosed ? out[dayName].open : open,
      close: isClosed ? out[dayName].close : close,
      closed: isClosed,
    };
  }

  return out;
}

export default function SettingsClient({
  initialRestaurant,
  initialTab,
  initialSocialFlash,
  initialOrderingFlash,
  initialPosSwitchId,
  pendingFacebookPages,
  pendingFacebookSelectionError,
}: SettingsClientProps) {
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(initialRestaurant);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [syncingMenu, setSyncingMenu] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [orderingFlash, setOrderingFlash] = useState<OrderingFlash | null>(initialOrderingFlash);
  const [posSwitch, setPosSwitch] = useState<PosSwitchRecord | null>(null);
  const [targetMenuSync, setTargetMenuSync] = useState<TargetMenuSyncState | null>(null);
  const [trackedSwitchId, setTrackedSwitchId] = useState<string | null>(initialPosSwitchId);
  const [switchActionLoading, setSwitchActionLoading] = useState<string | null>(null);
  const [menuPreviewKey, setMenuPreviewKey] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const handledTerminalSwitchId = useRef<string | null>(null);

  const [formData, setFormData] = useState({
    name: initialRestaurant.name || "",
    timezone: initialRestaurant.timezone || "America/New_York",
    ordering_url: initialRestaurant.ordering_url || "",
    ordering_site_type: initialRestaurant.ordering_site_type || "",
    primary_forward_number: initialRestaurant.primary_forward_number || "",
    open_hours: toFormOpenHours(initialRestaurant.open_hours),
    google_review_url: initialRestaurant.google_review_url || "",
  });

  const handleSaveProfile = async () => {
    if (!restaurant) return;

    setSaving(true);
    const supabase = createClient();

    const dbOpenHours: Record<string, { open: string; close: string }> = {};
    const dayMap: Record<string, string> = {
      monday: "mon",
      tuesday: "tue",
      wednesday: "wed",
      thursday: "thu",
      friday: "fri",
      saturday: "sat",
      sunday: "sun",
    };

    // Persist sparse open_hours. Closed days are omitted.
    for (const [day, hours] of Object.entries(formData.open_hours)) {
      const key = dayMap[day];
      if (!key) continue;
      if (!hours.closed) {
        dbOpenHours[key] = { open: hours.open, close: hours.close };
      }
    }

    const openHoursChanged =
      JSON.stringify(restaurant.open_hours || {}) !== JSON.stringify(dbOpenHours || {});
    const nextOrderingSiteConfig = {
      ...(restaurant.ordering_site_config || {}),
      ...(openHoursChanged
        ? { open_hours_source: "manual", open_hours_manual_updated_at: new Date().toISOString() }
        : {}),
    };

    const { error } = await supabase
      .from("restaurants")
      .update({
        name: formData.name,
        timezone: formData.timezone,
        open_hours: dbOpenHours,
        ordering_site_config: nextOrderingSiteConfig,
        google_review_url: formData.google_review_url || null,
      })
      .eq("id", restaurant.id);

    setSaving(false);

    if (!error) {
      setRestaurant((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          name: formData.name,
          timezone: formData.timezone,
          open_hours: dbOpenHours,
          ordering_site_config: nextOrderingSiteConfig,
          google_review_url: formData.google_review_url || null,
        };
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  };

  const handleSyncMenu = async () => {
    if (!restaurant) return;

    setSyncMessage(null);

    const activeOrderingSiteType = restaurant.ordering_site_type || formData.ordering_site_type || "";
    if (activeOrderingSiteType !== "square" && activeOrderingSiteType !== "clover") {
      setSyncMessage({
        type: "error",
        text: "Menu sync is only available for Square/Clover. Connect a POS provider first.",
      });
      return;
    }

    setSyncingMenu(true);

    try {
      // Trigger menu scrape (same as admin "Refresh Menu").
      const response = await fetch("/api/menu/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: restaurant.id }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error((data as { error?: string }).error || "Failed to trigger menu sync");
      }

      // Re-mount the preview component so it restarts polling for the new scrape run.
      setMenuPreviewKey((prev) => prev + 1);

      setSyncMessage({
        type: "success",
        text: "Menu sync started. It may take a minute to complete.",
      });
    } catch (e) {
      console.error(e);
      setSyncMessage({
        type: "error",
        text: e instanceof Error ? e.message : "Failed to sync menu",
      });
    } finally {
      setSyncingMenu(false);
    }
  };

  const updateBusinessHours = (
    day: string,
    field: "open" | "close" | "closed",
    value: string | boolean
  ) => {
    setFormData((prev) => ({
      ...prev,
      open_hours: {
        ...prev.open_hours,
        [day]: {
          ...prev.open_hours[day],
          [field]: value,
        },
      },
    }));
  };

  const redirectToOrderingState = (orderingState: string, switchId?: string | null) => {
    const url = new URL("/settings", window.location.origin);
    url.searchParams.set("tab", "ordering");
    url.searchParams.set("ordering", orderingState);
    if (switchId) {
      url.searchParams.set("switch_id", switchId);
    }
    window.location.href = url.toString();
  };

  useEffect(() => {
    if (!trackedSwitchId) return;

    let cancelled = false;

    const poll = async () => {
      try {
        const response = await fetch(
          `/api/pos/switch/status?switch_id=${encodeURIComponent(trackedSwitchId)}`,
          { cache: "no-store" }
        );
        const payload = await response.json().catch(() => ({}));

        if (!response.ok || cancelled) return;

        const currentSwitch = payload?.switch || null;
        setPosSwitch(currentSwitch);
        setTargetMenuSync(payload?.targetMenuSync || null);

        if (
          typeof payload?.currentProvider === "string" &&
          restaurant &&
          payload.currentProvider !== restaurant.ordering_site_type
        ) {
          setRestaurant((prev) =>
            prev
              ? {
                  ...prev,
                  ordering_site_type: payload.currentProvider,
                }
              : prev
          );
        }

        if (!currentSwitch || isNonTerminalPosSwitchStatus(currentSwitch.status)) {
          return;
        }

        if (handledTerminalSwitchId.current === currentSwitch.id) {
          return;
        }
        handledTerminalSwitchId.current = currentSwitch.id;
        setTrackedSwitchId(null);

        if (currentSwitch.status === "completed") {
          redirectToOrderingState("switch_completed", currentSwitch.id);
          return;
        }

        if (currentSwitch.status === "cancelled") {
          setOrderingFlash({
            tone: "info",
            message: formatPosSwitchStatusMessage({
              status: currentSwitch.status,
              fromProvider: currentSwitch.from_provider,
              toProvider: currentSwitch.to_provider,
              error: currentSwitch.error,
            }),
          });
          return;
        }

        if (currentSwitch.status === "failed") {
          setOrderingFlash({
            tone: "error",
            message: formatPosSwitchStatusMessage({
              status: currentSwitch.status,
              fromProvider: currentSwitch.from_provider,
              toProvider: currentSwitch.to_provider,
              error: currentSwitch.error,
            }),
          });
        }
      } catch (error) {
        console.error("Failed to poll POS switch status:", error);
      }
    };

    void poll();
    const intervalId = window.setInterval(() => {
      void poll();
    }, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [trackedSwitchId, restaurant]);

  useEffect(() => {
    if (trackedSwitchId) return;
    if (!restaurant?.id) return;
    if (!isSupportedPosProvider(restaurant.ordering_site_type)) return;

    let cancelled = false;

    const loadLatestNonTerminalSwitch = async () => {
      try {
        const response = await fetch("/api/pos/switch/status", { cache: "no-store" });
        const payload = await response.json().catch(() => ({}));

        if (!response.ok || cancelled) return;

        const currentSwitch = payload?.switch || null;
        if (!currentSwitch || !isNonTerminalPosSwitchStatus(currentSwitch.status)) {
          return;
        }

        setPosSwitch(currentSwitch);
        setTargetMenuSync(payload?.targetMenuSync || null);
        setTrackedSwitchId(currentSwitch.id);
      } catch (error) {
        console.error("Failed to load existing POS switch:", error);
      }
    };

    void loadLatestNonTerminalSwitch();

    return () => {
      cancelled = true;
    };
  }, [trackedSwitchId, restaurant?.id, restaurant?.ordering_site_type]);

  const handleStartPosSwitch = async (targetProvider: SupportedPosProvider) => {
    setSwitchActionLoading(`start:${targetProvider}`);
    setOrderingFlash(null);

    try {
      const response = await fetch("/api/pos/switch/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetProvider }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload?.error || "Failed to start POS switch");
      }

      if (payload?.status === "blocked") {
        setOrderingFlash({
          tone: "error",
          message: "POS switch is blocked right now.",
          details: Array.isArray(payload?.reasons)
            ? payload.reasons.map((reason: unknown) => String(reason))
            : undefined,
        });
        return;
      }

      if (payload?.status === "redirect" && typeof payload?.redirectUrl === "string") {
        if (typeof payload?.switchId === "string") {
          setTrackedSwitchId(payload.switchId);
        }
        window.location.href = payload.redirectUrl;
        return;
      }

      throw new Error("POS switch returned an unexpected response");
    } catch (error) {
      setOrderingFlash({
        tone: "error",
        message: error instanceof Error ? error.message : "Failed to start POS switch.",
      });
    } finally {
      setSwitchActionLoading(null);
    }
  };

  const handleCancelPosSwitch = async (switchId?: string | null) => {
    if (!switchId) return;

    setSwitchActionLoading("cancel");
    setOrderingFlash(null);

    try {
      const response = await fetch("/api/pos/switch/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ switchId }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload?.error || "Failed to cancel POS switch");
      }

      redirectToOrderingState("switch_cancelled", switchId);
    } catch (error) {
      setOrderingFlash({
        tone: "error",
        message: error instanceof Error ? error.message : "Failed to cancel POS switch.",
      });
    } finally {
      setSwitchActionLoading(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="heading-1">Settings</h1>
        <p className="text-sm text-text-secondary mt-1">
          Manage your restaurant&apos;s configuration
        </p>
      </div>

      <div className="flex gap-8">
        <div className="w-48 flex-shrink-0">
          <nav className="space-y-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-left transition-colors text-sm",
                    activeTab === tab.id
                      ? "bg-surface-active text-text-primary border-l-2 border-primary pl-[14px]"
                      : "text-text-muted hover:text-text-primary hover:bg-surface-hover border-l-2 border-transparent pl-[14px]"
                  )}
                >
                  <Icon className="w-5 h-5" />
                  <span className="font-medium">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex-1 card">
          {activeTab === "profile" && (
            <ProfileTab
              formData={formData}
              setFormData={setFormData}
              updateBusinessHours={updateBusinessHours}
            />
          )}

            {activeTab === "ordering" && (
              <OrderingTab
                formData={formData}
                setFormData={setFormData}
                errors={errors}
                syncMessage={syncMessage}
                orderingFlash={orderingFlash}
                restaurantId={restaurant?.id || ""}
                orderingSiteType={restaurant?.ordering_site_type || ""}
                orderingSiteConfig={restaurant?.ordering_site_config || null}
                posSwitch={posSwitch}
                targetMenuSync={targetMenuSync}
                switchActionLoading={switchActionLoading}
                onStartPosSwitch={handleStartPosSwitch}
                onCancelPosSwitch={handleCancelPosSwitch}
                menuPreviewKey={menuPreviewKey}
              />
            )}

          {activeTab === "social" && (
            <SocialTab
              facebookPageId={restaurant?.facebook_page_id}
              facebookPageAccessToken={restaurant?.facebook_page_access_token}
              facebookPageName={restaurant?.facebook_page_name}
              instagramAccountId={restaurant?.instagram_account_id}
              instagramAccountName={restaurant?.instagram_account_name}
              instagramAccessToken={restaurant?.instagram_access_token}
              googleBusinessProfileId={restaurant?.google_business_profile_account_id}
              googleBusinessProfileName={restaurant?.google_business_profile_name}
              initialSocialFlash={initialSocialFlash}
              pendingFacebookPages={pendingFacebookPages}
              pendingFacebookSelectionError={pendingFacebookSelectionError}
              onRefresh={() => {
                window.location.reload();
              }}
            />
          )}

          {activeTab === "billing" && (
            <BillingTab
              subscriptionStatus={restaurant?.subscription_status || "trial"}
              subscriptionPlan={restaurant?.subscription_plan || "minimum"}
              trialEndsAt={restaurant?.trial_ends_at}
            />
          )}

          {activeTab === "profile" && (
            <div className="mt-8 pt-6 border-t border-border flex justify-end">
              <button
                onClick={handleSaveProfile}
                disabled={saving}
                className="btn btn-primary flex items-center gap-2"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : saved ? (
                  <CheckCircle className="w-4 h-4" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {saving ? "Saving..." : saved ? "Saved!" : "Save Changes"}
              </button>
            </div>
          )}

          {activeTab === "ordering" && (
            <div className="mt-8 pt-6 border-t border-border flex justify-end">
              <button
                onClick={handleSyncMenu}
                disabled={
                  syncingMenu ||
                  (() => {
                    const activeOrderingSiteType =
                      restaurant?.ordering_site_type || formData.ordering_site_type || "";
                    return activeOrderingSiteType !== "square" && activeOrderingSiteType !== "clover";
                  })()
                }
                className="btn btn-primary flex items-center gap-2"
              >
                {syncingMenu ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                {syncingMenu ? "Syncing..." : "Sync Menu"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Profile Tab Component
function ProfileTab({
  formData,
  setFormData,
  updateBusinessHours,
}: {
  formData: {
    name: string;
    timezone: string;
    open_hours: Record<string, { open: string; close: string; closed: boolean }>;
    google_review_url: string;
  };
  setFormData: React.Dispatch<React.SetStateAction<{ name: string; timezone: string; ordering_url: string; ordering_site_type: string; primary_forward_number: string; open_hours: Record<string, { open: string; close: string; closed: boolean }>; google_review_url: string }>>;
  updateBusinessHours: (day: string, field: "open" | "close" | "closed", value: string | boolean) => void;
}) {
  const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

  return (
    <div className="space-y-6">
      <h2 className="heading-3">Restaurant Profile</h2>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-text-secondary mb-2">
            Restaurant Name
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, name: e.target.value }))
            }
            className="input-field w-full max-w-md"
            placeholder="Your Restaurant Name"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-text-secondary mb-2">
            Timezone
          </label>
          <AppSelect
            value={formData.timezone}
            onValueChange={(value) =>
              setFormData((prev) => ({ ...prev, timezone: value }))
            }
            triggerClassName="w-full max-w-md"
            options={timezones.map((timezone) => ({
              value: timezone.value,
              label: timezone.label,
            }))}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-text-secondary mb-4">
            Business Hours
          </label>
          <div className="space-y-3">
            {days.map((day) => (
              <div key={day} className="flex items-center gap-4">
                <span className="w-24 text-text-primary capitalize">{day}</span>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!formData.open_hours[day]?.closed}
                    onChange={(e) => updateBusinessHours(day, "closed", !e.target.checked)}
                    className="rounded border-border bg-surface text-primary focus:ring-primary"
                  />
                  <span className="text-sm text-text-muted">Open</span>
                </label>
                {!formData.open_hours[day]?.closed && (
                  <>
                    <input
                      type="time"
                      value={formData.open_hours[day]?.open || "09:00"}
                      onChange={(e) => updateBusinessHours(day, "open", e.target.value)}
                      className="input-field w-32"
                    />
                    <span className="text-text-muted">to</span>
                    <input
                      type="time"
                      value={formData.open_hours[day]?.close || "21:00"}
                      onChange={(e) => updateBusinessHours(day, "close", e.target.value)}
                      className="input-field w-32"
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}

// Ordering Tab Component
function OrderingTab({
  formData,
  setFormData,
  errors,
  syncMessage,
  orderingFlash,
  restaurantId,
  orderingSiteType,
  orderingSiteConfig,
  posSwitch,
  targetMenuSync,
  switchActionLoading,
  onStartPosSwitch,
  onCancelPosSwitch,
  menuPreviewKey,
}: {
  formData: {
    ordering_url: string;
    ordering_site_type: string;
  };
  setFormData: React.Dispatch<React.SetStateAction<{ name: string; timezone: string; ordering_url: string; ordering_site_type: string; primary_forward_number: string; open_hours: Record<string, { open: string; close: string; closed: boolean }>; google_review_url: string }>>;
  errors: Record<string, string>;
  syncMessage: { type: "success" | "error"; text: string } | null;
  orderingFlash: OrderingFlash | null;
  restaurantId: string;
  orderingSiteType: string;
  orderingSiteConfig: Record<string, unknown> | null;
  posSwitch: PosSwitchRecord | null;
  targetMenuSync: TargetMenuSyncState | null;
  switchActionLoading: string | null;
  onStartPosSwitch: (targetProvider: SupportedPosProvider) => Promise<void>;
  onCancelPosSwitch: (switchId?: string | null) => Promise<void>;
  menuPreviewKey: number;
}) {
  const isSquare = orderingSiteType === "square";
  const isClover = orderingSiteType === "clover";
  const isApiPos = isSquare || isClover;
  const currentProvider = isSupportedPosProvider(orderingSiteType) ? orderingSiteType : null;
  const targetProvider = currentProvider ? getOtherPosProvider(currentProvider) : null;
  const enabledPosProviders = getEnabledPosTypes()
    .map((provider) => provider.value)
    .filter(isSupportedPosProvider);
  const targetProviderEnabled = targetProvider ? enabledPosProviders.includes(targetProvider) : false;
  const hasSwitchInProgress = Boolean(posSwitch && isNonTerminalPosSwitchStatus(posSwitch.status));
  const cloverOrderTypePickup =
    isClover && typeof (orderingSiteConfig as any)?.clover_order_type_id_pickup === "string"
      ? String((orderingSiteConfig as any).clover_order_type_id_pickup)
      : null;
  const cloverEcomReadPaymentsOk =
    isClover && typeof (orderingSiteConfig as any)?.clover_ecom_read_payments_ok === "boolean"
      ? Boolean((orderingSiteConfig as any).clover_ecom_read_payments_ok)
      : null;
  const cloverEcomReadPaymentsStatus =
    isClover && typeof (orderingSiteConfig as any)?.clover_ecom_read_payments_status === "number"
      ? Number((orderingSiteConfig as any).clover_ecom_read_payments_status)
      : null;

  const shouldShowPreview = Boolean(restaurantId && isApiPos);
  const reconnectHref =
    currentProvider && restaurantId
      ? `/api/${currentProvider}/connect?restaurant_id=${encodeURIComponent(
          restaurantId
        )}&flow=reconnect&return_to=${encodeURIComponent("/settings?tab=ordering")}`
      : null;

  return (
    <div className="space-y-6">
      <h2 className="heading-3">Ordering Configuration</h2>

      <div className="space-y-4">
        {orderingFlash && (
          <div
            className={cn(
              "rounded-lg border p-4",
              orderingFlash.tone === "success"
                ? "border-success/30 bg-success/10"
                : orderingFlash.tone === "error"
                  ? "border-error/30 bg-error/10"
                  : "border-border bg-surface-light"
            )}
          >
            <p
              className={cn(
                "text-sm font-medium",
                orderingFlash.tone === "success"
                  ? "text-success"
                  : orderingFlash.tone === "error"
                    ? "text-error"
                    : "text-text-primary"
              )}
            >
              {orderingFlash.message}
            </p>
            {orderingFlash.details && orderingFlash.details.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-text-secondary">
                {orderingFlash.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {posSwitch && (
          <div className="rounded-lg border border-border bg-surface-light p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-text-primary">
                  {hasSwitchInProgress ? "POS switch in progress" : "Most recent POS switch"}
                </p>
                <p className="text-sm text-text-secondary mt-1">
                  {formatPosSwitchStatusMessage({
                    status: posSwitch.status,
                    fromProvider: posSwitch.from_provider,
                    toProvider: posSwitch.to_provider,
                    error: posSwitch.error,
                  })}
                </p>
              </div>
              {hasSwitchInProgress && (
                <button
                  type="button"
                  onClick={() => {
                    void onCancelPosSwitch(posSwitch.id);
                  }}
                  disabled={switchActionLoading === "cancel"}
                  className="btn btn-secondary"
                >
                  {switchActionLoading === "cancel" ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Cancelling...
                    </>
                  ) : (
                    "Cancel switch"
                  )}
                </button>
              )}
            </div>

            {targetMenuSync && (
              <div className="rounded-md border border-border bg-surface p-3 space-y-1">
                <p className="text-xs uppercase tracking-wide text-text-muted">Target menu sync</p>
                <p className="text-sm text-text-secondary">
                  Status: <span className="font-medium text-text-primary">{targetMenuSync.scrape_status || "unknown"}</span>
                </p>
                {typeof targetMenuSync.item_count === "number" && (
                  <p className="text-sm text-text-secondary">
                    Items: <span className="font-medium text-text-primary">{targetMenuSync.item_count}</span>
                  </p>
                )}
                {targetMenuSync.last_synced_at && (
                  <p className="text-sm text-text-secondary">
                    Last updated:{" "}
                    <span className="font-medium text-text-primary">
                      {formatDateTime(targetMenuSync.last_synced_at)}
                    </span>
                  </p>
                )}
                {targetMenuSync.scrape_error && (
                  <p className="text-sm text-error">{targetMenuSync.scrape_error}</p>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          {isApiPos ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src={getPosProviderLogoSrc(isSquare ? "square" : "clover")}
                  alt={isSquare ? "Square" : "Clover"}
                  className={getPosProviderLogoClassName("h-7 w-auto")}
                />
                <div>
                  <p className="text-sm font-medium text-text-primary">{isSquare ? "Square Connected" : "Clover Connected"}</p>
                  <p className="text-xs text-text-muted">
                    Your menu and orders will sync directly via the {isSquare ? "Square" : "Clover"} API.
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-surface-light p-4 space-y-2">
                {isSquare ? (
                  <>
                    <p className="text-sm text-text-secondary">
                      Location ID:{" "}
                      <span className="font-display font-medium tracking-wide text-text-primary">
                        {typeof orderingSiteConfig?.square_location_id === "string"
                          ? orderingSiteConfig.square_location_id
                          : "Not set"}
                      </span>
                    </p>
                    <p className="text-sm text-text-secondary">
                      Merchant ID:{" "}
                      <span className="font-display font-medium tracking-wide text-text-primary">
                        {typeof orderingSiteConfig?.square_merchant_id === "string"
                          ? orderingSiteConfig.square_merchant_id
                          : "Not set"}
                      </span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-text-secondary">
                      Merchant ID:{" "}
                      <span className="font-display font-medium tracking-wide text-text-primary">
                        {typeof (orderingSiteConfig as any)?.clover_merchant_id === "string"
                          ? String((orderingSiteConfig as any).clover_merchant_id)
                          : "Not set"}
                      </span>
                    </p>
                    <p className="text-sm text-text-secondary">
                      Order Type (Pickup):{" "}
                      <span className="font-display font-medium tracking-wide text-text-primary">
                        {cloverOrderTypePickup || "Not set"}
                      </span>
                    </p>
                  </>
                )}
                {isClover && !cloverOrderTypePickup && (
                  <div className="rounded-md border border-border bg-surface p-3 text-sm text-text-muted">
                    Clover did not return a pickup order type for this merchant. This usually means the Clover app
                    is missing the <span className="font-medium text-text-secondary">Order Types</span> module, or the
                    merchant has no order types configured. Reconnect Clover after enabling it.
                  </div>
                )}
                {isClover && cloverEcomReadPaymentsOk === false && (
                  <div className="rounded-md border border-error/20 bg-error/10 p-3 text-sm text-error">
                    Clover payment permissions look misconfigured{cloverEcomReadPaymentsStatus ? ` (status ${cloverEcomReadPaymentsStatus})` : ""}.
                    Update Clover app Requested Permissions (Online payments + Read payments + Orders) then uninstall/reinstall
                    and reconnect Clover.
                  </div>
                )}
                <div className="pt-2">
                  <div className="flex flex-wrap gap-2">
                    {reconnectHref && (
                      <a
                        href={reconnectHref}
                        className="btn btn-secondary inline-flex items-center gap-2"
                      >
                        {isSquare ? "Reconnect Square" : "Reconnect Clover"}
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    {targetProvider && targetProviderEnabled && !hasSwitchInProgress && (
                      <button
                        type="button"
                        onClick={() => {
                          void onStartPosSwitch(targetProvider);
                        }}
                        disabled={switchActionLoading === `start:${targetProvider}`}
                        className="btn btn-primary"
                      >
                        {switchActionLoading === `start:${targetProvider}` ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Starting...
                          </>
                        ) : (
                          `Switch to ${getProviderLabel(targetProvider)}`
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <p className="text-sm text-text-muted">
                Use <span className="font-medium">Sync Menu</span> to refresh your hosted menu from {isSquare ? "Square" : "Clover"}.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-surface-light p-4 space-y-3">
              <p className="text-sm text-text-secondary">
                This restaurant is not connected to Square or Clover yet. Connect a POS provider to enable menu sync and payments.
              </p>
              <div className="flex flex-wrap gap-2">
                {enabledPosProviders.map((provider) => (
                  <a
                    key={provider}
                    href={`/api/${provider}/connect?restaurant_id=${encodeURIComponent(restaurantId)}`}
                    className="btn btn-secondary inline-flex items-center gap-2"
                  >
                    {`Connect ${getProviderLabel(provider)}`}
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {syncMessage && (
            <p
              className={cn(
                "text-sm mt-3",
                syncMessage.type === "success" ? "text-success" : "text-error"
              )}
            >
              {syncMessage.text}
            </p>
          )}
        </div>
      </div>

      {shouldShowPreview && (
        <div className="pt-6 border-t border-border">
          <NewStep3MenuPreview
            key={menuPreviewKey}
            restaurantId={restaurantId}
            websiteSlug=""
            orderingUrl=""
            orderingSiteType={orderingSiteType}
            showNavigation={false}
          />
        </div>
      )}
    </div>
  );
}

// Billing Tab Component
function BillingTab({
  subscriptionStatus,
  subscriptionPlan,
  trialEndsAt,
}: {
  subscriptionStatus: string;
  subscriptionPlan: string;
  trialEndsAt: string | null | undefined;
}) {
  const [loading, setLoading] = useState(false);
  const [upgradingTo, setUpgradingTo] = useState<string | null>(null);
  const isTrialActive = subscriptionStatus === "trial" && trialEndsAt;
  const trialDaysLeft = isTrialActive
    ? Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;

  const planName = getPlanDisplayName(subscriptionPlan);
  // Handle legacy 'minimum' as 'growth' for pricing
  const normalizedPlan = subscriptionPlan === "minimum" ? "growth" : subscriptionPlan;
  const planPrice = normalizedPlan === "scale" ? PLAN_PRICES.scale : normalizedPlan === "growth" ? PLAN_PRICES.growth : PLAN_PRICES.minimal;

  // Determine which upgrades are available
  const canUpgradeToGrowth = normalizedPlan === "minimal" && subscriptionStatus === "active";
  const canUpgradeToScale = (normalizedPlan === "minimal" || normalizedPlan === "growth") && subscriptionStatus === "active";

  const handleUpgradeToPaid = async () => {
    setLoading(true);
    try {
      // Default to growth plan for new signups (recommended)
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: "growth" }),
      });
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (error) {
      console.error("Error creating checkout session:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpgrade = async (targetPlan: string) => {
    setUpgradingTo(targetPlan);
    try {
      const response = await fetch("/api/billing/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPlan }),
      });
      const data = await response.json();
      if (response.ok) {
        window.location.reload();
      } else {
        alert(data.error || "Failed to upgrade");
      }
    } catch (error) {
      console.error(`Error upgrading to ${targetPlan}:`, error);
    } finally {
      setUpgradingTo(null);
    }
  };

  const handleManageBilling = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (error) {
      console.error("Error creating portal session:", error);
    } finally {
      setLoading(false);
    }
  };

  const minimalFeatures = [
    "AI takes orders via Instagram DMs",
    "AI takes orders via Facebook Messenger",
    "Understands natural language",
    "Real-time conversation dashboard",
  ];

  const growthFeatures = [
    ...minimalFeatures,
    "Your own dedicated phone number",
    "AI recovers missed calls",
    "AI takes orders via text message",
  ];

  const scaleFeatures = [
    ...growthFeatures,
    "Bulk SMS campaigns",
    "Target customers by behavior",
    "Track campaign performance",
  ];

  // Determine features based on plan
  let features = minimalFeatures;
  if (normalizedPlan === "growth" || subscriptionPlan === "minimum") {
    features = growthFeatures;
  } else if (normalizedPlan === "scale") {
    features = scaleFeatures;
  }

  // Determine plan description
  let planDescription = "Social messaging features";
  if (normalizedPlan === "growth" || subscriptionPlan === "minimum") {
    planDescription = "Phone + social messaging features";
  } else if (normalizedPlan === "scale") {
    planDescription = "All features including Campaigns";
  }

  return (
    <div className="space-y-6">
      <h2 className="heading-3">Billing & Subscription</h2>

      <div className="space-y-4">
        <div className="bg-surface-light rounded-lg p-6">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-text-primary font-medium">{planName}</h3>
              <p className="font-display text-3xl font-bold text-text-primary mt-1">
                ${planPrice}<span className="text-sm font-normal text-text-muted">/month</span>
              </p>
              <p className="text-sm text-text-muted mt-2">
                {planDescription}
              </p>
            </div>
            <span
              className={cn(
                "badge",
                subscriptionStatus === "active"
                  ? "badge-success"
                  : subscriptionStatus === "trial"
                  ? "badge-warning"
                  : "badge-error"
              )}
            >
              {subscriptionStatus === "active"
                ? "Active"
                : subscriptionStatus === "trial"
                ? `Trial (${trialDaysLeft} days left)`
                : "Inactive"}
            </span>
          </div>
        </div>

        {(subscriptionStatus === "trial" || subscriptionStatus === "canceled") && (
          <div className="bg-primary/10 border border-primary/30 rounded-lg p-4">
            <p className="text-text-primary text-sm">
              {subscriptionStatus === "trial"
                ? `Your trial ends in ${trialDaysLeft} days. Subscribe now to continue using Settro.`
                : "Your subscription has ended. Subscribe now to continue using Settro."}
            </p>
            <button
              onClick={handleUpgradeToPaid}
              disabled={loading}
              className="btn btn-primary mt-3 flex items-center"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : null}
              Subscribe Now
              <ExternalLink className="w-4 h-4 ml-2" />
            </button>
          </div>
        )}

        {/* Upgrade to Growth - only for Minimal users */}
        {canUpgradeToGrowth && (
          <div className="bg-primary/10 border border-primary/30 rounded-lg p-4">
            <h4 className="text-text-primary font-medium">Upgrade to Settro Growth</h4>
            <p className="text-text-secondary text-sm mt-1">
              Get a dedicated phone number where AI takes orders via calls and texts for ${PLAN_PRICES.growth}/mo.
            </p>
            <button
              onClick={() => handleUpgrade("growth")}
              disabled={upgradingTo !== null}
              className="btn btn-accent mt-3 flex items-center"
            >
              {upgradingTo === "growth" ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : null}
              Upgrade to Growth - ${PLAN_PRICES.growth}/mo
            </button>
          </div>
        )}

        {/* Upgrade to Scale - for Minimal and Growth users */}
        {canUpgradeToScale && (
          <div className="bg-surface-light border border-border rounded-lg p-4">
            <h4 className="text-text-primary font-medium">Upgrade to Settro Scale</h4>
            <p className="text-text-secondary text-sm mt-1">
              Unlock SMS Campaigns, audience segmentation, and campaign analytics for ${PLAN_PRICES.scale}/mo.
            </p>
            <button
              onClick={() => handleUpgrade("scale")}
              disabled={upgradingTo !== null}
              className="btn btn-secondary mt-3 flex items-center"
            >
              {upgradingTo === "scale" ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : null}
              Upgrade to Scale - ${PLAN_PRICES.scale}/mo
            </button>
          </div>
        )}

        {subscriptionStatus === "active" && (
          <div className="space-y-3">
            <button
              onClick={handleManageBilling}
              disabled={loading}
              className="btn btn-secondary w-full justify-between"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Manage Billing"
              )}
              <ExternalLink className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="pt-4 border-t border-border">
          <h4 className="text-sm font-medium text-text-secondary mb-3">What&apos;s included in your plan:</h4>
          <ul className="space-y-2">
            {features.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm text-text-muted">
                <CheckCircle className="w-4 h-4 text-success" />
                {feature}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// Social Tab Component
function SocialTab({
  facebookPageId,
  facebookPageAccessToken,
  facebookPageName,
  instagramAccountId,
  instagramAccountName,
  instagramAccessToken,
  googleBusinessProfileId,
  googleBusinessProfileName,
  initialSocialFlash,
  pendingFacebookPages,
  pendingFacebookSelectionError,
  onRefresh,
}: {
  facebookPageId: string | null | undefined;
  facebookPageAccessToken: string | null | undefined;
  facebookPageName: string | null | undefined;
  instagramAccountId: string | null | undefined;
  instagramAccountName: string | null | undefined;
  instagramAccessToken: string | null | undefined;
  googleBusinessProfileId: string | null | undefined;
  googleBusinessProfileName: string | null | undefined;
  initialSocialFlash: SocialFlash | null;
  pendingFacebookPages: PendingFacebookPage[];
  pendingFacebookSelectionError: string | null;
  onRefresh: () => void;
}) {
  const [loading, setLoading] = useState<"facebook" | "instagram" | "google" | null>(null);
  const [disconnecting, setDisconnecting] = useState<"facebook" | "instagram" | "google" | null>(null);
  const [selectingFacebookPage, setSelectingFacebookPage] = useState(false);
  const [selectedFacebookPageId, setSelectedFacebookPageId] = useState("");
  const [socialError, setSocialError] = useState<{
    platform: "facebook" | "instagram" | "google";
    message: string;
  } | null>(null);
  const [facebookReadback, setFacebookReadback] = useState<FacebookReadbackResponse | null>(null);
  const [facebookReadbackError, setFacebookReadbackError] = useState<string | null>(null);
  const [facebookReadbackLoading, setFacebookReadbackLoading] = useState(false);
  const [facebookReadbackRefreshing, setFacebookReadbackRefreshing] = useState(false);

  const isFacebookConnected = !!facebookPageId && !!facebookPageAccessToken;
  const isInstagramConnected = !!instagramAccountId && !!instagramAccessToken;
  const isGoogleConnected = !!googleBusinessProfileId;
  const selectedPendingFacebookPage =
    pendingFacebookPages.find((page) => page.id === selectedFacebookPageId) || null;

  const loadFacebookReadback = async (refresh = false) => {
    if (!isFacebookConnected) {
      setFacebookReadback(null);
      setFacebookReadbackError(null);
      return;
    }

    if (refresh) {
      setFacebookReadbackRefreshing(true);
    } else {
      setFacebookReadbackLoading(true);
    }

    try {
      const payload = await fetchJson<FacebookReadbackResponse>(
        "/api/social/facebook/readback",
        { method: "GET" }
      );
      setFacebookReadback(payload);
      setFacebookReadbackError(null);
    } catch (error) {
      setFacebookReadbackError(
        getFetchErrorMessage(
          error,
          "Could not load connected Facebook Page details."
        )
      );
      setFacebookReadback(null);
    } finally {
      setFacebookReadbackLoading(false);
      setFacebookReadbackRefreshing(false);
    }
  };

  useEffect(() => {
    setFacebookReadback(null);
    setFacebookReadbackError(null);
    setSelectedFacebookPageId("");

    if (!isFacebookConnected) {
      setFacebookReadbackLoading(false);
      setFacebookReadbackRefreshing(false);
      return;
    }

    let cancelled = false;

    const hydrateFacebookReadback = async () => {
      setFacebookReadbackLoading(true);
      try {
        const payload = await fetchJson<FacebookReadbackResponse>(
          "/api/social/facebook/readback",
          { method: "GET" }
        );

        if (cancelled) return;

        setFacebookReadback(payload);
        setFacebookReadbackError(null);
      } catch (error) {
        if (cancelled) return;

        setFacebookReadbackError(
          getFetchErrorMessage(
            error,
            "Could not load connected Facebook Page details."
          )
        );
        setFacebookReadback(null);
      } finally {
        if (cancelled) return;
        setFacebookReadbackLoading(false);
        setFacebookReadbackRefreshing(false);
      }
    };

    void hydrateFacebookReadback();

    return () => {
      cancelled = true;
    };
  }, [facebookPageId, isFacebookConnected]);

  const handleConnectFacebook = async () => {
    setLoading("facebook");
    setSocialError(null);
    try {
      const response = await fetch("/api/social/facebook/connect", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;
      if (data?.url) {
        window.location.href = data.url;
      } else if (data?.error) {
        setSocialError({ platform: "facebook", message: data.error });
        console.error("Error initiating Facebook connection:", data.error);
      } else {
        setSocialError({
          platform: "facebook",
          message: "Failed to start Facebook connection. Please try again.",
        });
      }
    } catch (error) {
      setSocialError({
        platform: "facebook",
        message: "Failed to start Facebook connection. Please try again.",
      });
      console.error("Error connecting Facebook:", error);
    } finally {
      setLoading(null);
    }
  };

  const handleConnectInstagram = async () => {
    setLoading("instagram");
    setSocialError(null);
    try {
      const response = await fetch("/api/social/instagram/connect", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;
      if (data?.url) {
        window.location.href = data.url;
      } else if (data?.error) {
        setSocialError({ platform: "instagram", message: data.error });
        console.error("Error initiating Instagram connection:", data.error);
      } else {
        setSocialError({
          platform: "instagram",
          message: "Failed to start Instagram connection. Please try again.",
        });
      }
    } catch (error) {
      setSocialError({
        platform: "instagram",
        message: "Failed to start Instagram connection. Please try again.",
      });
      console.error("Error connecting Instagram:", error);
    } finally {
      setLoading(null);
    }
  };

  const handleDisconnectFacebook = async () => {
    if (!confirm("Are you sure you want to disconnect your Facebook Page?")) return;
    setDisconnecting("facebook");
    try {
      const response = await fetch("/api/social/facebook/disconnect", { method: "POST" });
      if (response.ok) {
        onRefresh();
      }
    } catch (error) {
      console.error("Error disconnecting Facebook:", error);
    } finally {
      setDisconnecting(null);
    }
  };

  const handleDisconnectInstagram = async () => {
    if (!confirm("Are you sure you want to disconnect your Instagram Business Account?")) return;
    setDisconnecting("instagram");
    try {
      const response = await fetch("/api/social/instagram/disconnect", { method: "POST" });
      if (response.ok) {
        onRefresh();
      }
    } catch (error) {
      console.error("Error disconnecting Instagram:", error);
    } finally {
      setDisconnecting(null);
    }
  };

  const handleConnectGoogle = async () => {
    setLoading("google");
    setSocialError(null);
    try {
      const response = await fetch("/api/social/google-business/connect", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;
      if (data?.url) {
        window.location.href = data.url;
      } else if (data?.error) {
        setSocialError({ platform: "google", message: data.error });
        console.error("Error initiating Google Business connection:", data.error);
      } else {
        setSocialError({
          platform: "google",
          message: "Failed to start Google Business connection. Please try again.",
        });
      }
    } catch (error) {
      setSocialError({
        platform: "google",
        message: "Failed to start Google Business connection. Please try again.",
      });
      console.error("Error connecting Google Business:", error);
    } finally {
      setLoading(null);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!confirm("Are you sure you want to disconnect your Google Business Profile?")) return;
    setDisconnecting("google");
    try {
      const response = await fetch("/api/social/google-business/disconnect", { method: "POST" });
      if (response.ok) {
        onRefresh();
      }
    } catch (error) {
      console.error("Error disconnecting Google Business:", error);
    } finally {
      setDisconnecting(null);
    }
  };

  const handleConfirmFacebookPage = async () => {
    if (!selectedFacebookPageId) {
      setSocialError({
        platform: "facebook",
        message: "Choose a Facebook Page before continuing.",
      });
      return;
    }

    setSelectingFacebookPage(true);
    setSocialError(null);

    try {
      const response = await fetchJson<{ redirectUrl?: string }>(
        "/api/social/facebook/select-page",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pageId: selectedFacebookPageId }),
        }
      );

      window.location.href = response.redirectUrl || "/settings?social=facebook_connected";
    } catch (error) {
      setSocialError({
        platform: "facebook",
        message: getFetchErrorMessage(
          error,
          "Failed to connect the selected Facebook Page."
        ),
      });
    } finally {
      setSelectingFacebookPage(false);
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="heading-3">Social Media Connections</h2>
      <p className="text-text-secondary text-sm">
        Connect your social media accounts to receive customer messages and publish approved Studio reels.
      </p>

      {initialSocialFlash && (
        <div
          className={cn(
            "rounded-lg border p-4 text-sm",
            initialSocialFlash.tone === "success" &&
              "border-success/20 bg-success/10 text-success",
            initialSocialFlash.tone === "info" &&
              "border-primary/20 bg-primary/10 text-text-primary",
            initialSocialFlash.tone === "error" &&
              "border-error/20 bg-error/10 text-error"
          )}
        >
          {initialSocialFlash.message}
        </div>
      )}

      {pendingFacebookSelectionError && (
        <div className="rounded-lg border border-error/20 bg-error/10 p-4 text-sm text-error">
          {pendingFacebookSelectionError}
        </div>
      )}

      <div className="space-y-4">
        {/* Facebook Page Connection */}
        <div className="bg-surface-light rounded-lg p-6">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-[#1877F2] rounded-lg flex items-center justify-center">
                <Facebook className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-text-primary font-medium">Facebook Page</h3>
                <p className="text-sm text-text-muted mt-1">
                  {isFacebookConnected
                    ? `Connected: ${facebookPageName || facebookPageId}`
                    : "Connect your Facebook Page to receive messages and publish reels"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isFacebookConnected && (
                <span className="badge badge-success">Connected</span>
              )}
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            {isFacebookConnected ? (
              <button
                onClick={handleDisconnectFacebook}
                disabled={disconnecting === "facebook"}
                className="btn btn-secondary flex items-center gap-2"
              >
                {disconnecting === "facebook" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Unlink className="w-4 h-4" />
                )}
                Disconnect
              </button>
            ) : (
              <button
                onClick={handleConnectFacebook}
                disabled={loading === "facebook"}
                className="btn btn-primary flex items-center gap-2"
              >
                {loading === "facebook" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Facebook className="w-4 h-4" />
                )}
                Connect Facebook Page
              </button>
            )}
          </div>
          {socialError?.platform === "facebook" && (
            <div className="rounded-md border border-error/20 bg-error/10 p-3 text-sm text-error mt-3">
              {socialError.message}
            </div>
          )}

          {pendingFacebookPages.length > 1 && (
            <div className="mt-4 rounded-lg border border-border bg-surface p-4 space-y-3">
              <div>
                <h4 className="text-sm font-medium text-text-primary">
                  Select Facebook Page
                </h4>
                <p className="text-xs text-text-muted mt-1">
                  Choose the Facebook Page Settro should use for Messenger conversations and Studio publishing.
                </p>
                {isFacebookConnected && (
                  <p className="text-xs text-text-muted mt-2">
                    Your current Facebook connection stays active until you confirm a new Page.
                  </p>
                )}
              </div>

              <div className="max-w-md">
                <label className="block text-xs text-text-muted mb-2">
                  Available Facebook Pages
                </label>
                <AppSelect
                  value={selectedFacebookPageId}
                  onValueChange={setSelectedFacebookPageId}
                  triggerClassName="w-full"
                  disabled={selectingFacebookPage}
                  options={[
                    { value: "", label: "Select a Facebook Page..." },
                    ...pendingFacebookPages.map((page) => ({
                      value: page.id,
                      label: page.name,
                    })),
                  ]}
                />
              </div>

              {selectedPendingFacebookPage && (
                <div className="rounded-md border border-border bg-surface-light p-3 text-sm">
                  <p className="text-text-primary font-medium">
                    Selected: {selectedPendingFacebookPage.name}
                  </p>
                  <p className="text-text-muted text-xs mt-1">
                    Page ID: {selectedPendingFacebookPage.id}
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  onClick={handleConfirmFacebookPage}
                  disabled={selectingFacebookPage || !selectedFacebookPageId}
                  className="btn btn-primary flex items-center gap-2"
                >
                  {selectingFacebookPage ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Facebook className="w-4 h-4" />
                  )}
                  {selectingFacebookPage ? "Connecting..." : "Confirm Facebook Page"}
                </button>
              </div>
            </div>
          )}

          {isFacebookConnected && (
            <div className="mt-4 rounded-lg border border-border bg-surface p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-medium text-text-primary">
                    Connected Page / Latest Facebook Videos / Reels
                  </h4>
                </div>
                <button
                  onClick={() => void loadFacebookReadback(true)}
                  disabled={facebookReadbackLoading || facebookReadbackRefreshing}
                  className="btn btn-secondary flex items-center gap-2"
                >
                  <RefreshCw
                    className={cn(
                      "w-4 h-4",
                      facebookReadbackRefreshing && "animate-spin"
                    )}
                  />
                  Refresh
                </button>
              </div>

              <div className="rounded-md border border-border bg-surface-light p-3">
                <p className="text-xs text-text-muted mb-1">Connected Page</p>
                <p className="text-sm font-medium text-text-primary">
                  {facebookReadback?.page?.name || facebookPageName || facebookPageId}
                </p>
                <p className="text-xs text-text-muted mt-1">
                  Page ID: {facebookReadback?.page?.id || facebookPageId || "Unavailable"}
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="text-xs text-text-muted mb-2">
                    Latest Facebook Videos / Reels
                  </p>
                  {facebookReadbackLoading ? (
                    <div className="rounded-md border border-border bg-surface-light p-3 text-sm text-text-muted">
                      Loading connected Facebook Page details...
                    </div>
                  ) : facebookReadbackError ? (
                    <div className="rounded-md border border-error/20 bg-error/10 p-3 text-sm text-error">
                      {facebookReadbackError}
                    </div>
                  ) : facebookReadback?.videos?.length ? (
                    <div className="space-y-2">
                      {facebookReadback.videos.map((video) => (
                        <div
                          key={video.id}
                          className="rounded-md border border-border bg-surface-light p-3"
                        >
                          <p className="text-sm text-text-primary">
                            {video.description || "No description provided."}
                          </p>
                          <p className="text-xs text-text-muted mt-2">
                            Updated: {video.updatedTime ? formatDateTime(video.updatedTime) : "Unavailable"}
                          </p>
                          <p className="text-xs text-text-muted mt-1">
                            Video ID: {video.id}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-md border border-border bg-surface-light p-3 text-sm text-text-muted">
                      No Facebook videos or reels found yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Instagram Business Account Connection */}
        <div className="bg-surface-light rounded-lg p-6">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] rounded-lg flex items-center justify-center">
                <Instagram className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-text-primary font-medium">Instagram Business Account</h3>
                <p className="text-sm text-text-muted mt-1">
                  {isInstagramConnected
                    ? `Connected: ${instagramAccountName ? `@${instagramAccountName}` : instagramAccountId}`
                    : "Connect your Instagram Business Account to receive DMs and publish reels"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isInstagramConnected && (
                <span className="badge badge-success">Connected</span>
              )}
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            {isInstagramConnected ? (
              <button
                onClick={handleDisconnectInstagram}
                disabled={disconnecting === "instagram"}
                className="btn btn-secondary flex items-center gap-2"
              >
                {disconnecting === "instagram" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Unlink className="w-4 h-4" />
                )}
                Disconnect
              </button>
            ) : (
              <button
                onClick={handleConnectInstagram}
                disabled={loading === "instagram"}
                className="btn btn-primary flex items-center gap-2"
              >
                {loading === "instagram" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Instagram className="w-4 h-4" />
                )}
                Connect Instagram Account
              </button>
            )}
          </div>
          {socialError?.platform === "instagram" && (
            <div className="rounded-md border border-error/20 bg-error/10 p-3 text-sm text-error mt-3">
              {socialError.message}
            </div>
          )}
          {!isFacebookConnected && !isInstagramConnected && (
            <p className="text-xs text-text-muted mt-3">
              Note: Instagram Business Account requires a connected Facebook Page
            </p>
          )}
        </div>

        {/* Google Business Profile Connection */}
        <div className="bg-surface-light rounded-lg p-6">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-[#4285F4] rounded-lg flex items-center justify-center">
                <Building2 className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-text-primary font-medium">Google Business Profile</h3>
                <p className="text-sm text-text-muted mt-1">
                  {isGoogleConnected
                    ? `Connected: ${googleBusinessProfileName || googleBusinessProfileId}`
                    : "Connect to let Settro update your business phone number"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isGoogleConnected && (
                <span className="badge badge-success">Connected</span>
              )}
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            {isGoogleConnected ? (
              <button
                onClick={handleDisconnectGoogle}
                disabled={disconnecting === "google"}
                className="btn btn-secondary flex items-center gap-2"
              >
                {disconnecting === "google" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Unlink className="w-4 h-4" />
                )}
                Disconnect
              </button>
            ) : (
              <button
                onClick={handleConnectGoogle}
                disabled={loading === "google"}
                className="btn btn-primary flex items-center gap-2"
              >
                {loading === "google" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Building2 className="w-4 h-4" />
                )}
                Connect Google Business
              </button>
            )}
          </div>
          {socialError?.platform === "google" && (
            <div className="rounded-md border border-error/20 bg-error/10 p-3 text-sm text-error mt-3">
              {socialError.message}
            </div>
          )}
          <p className="text-xs text-text-muted mt-3">
            Connecting allows Settro to update your business phone number on Google after we set up your dedicated number.
          </p>
        </div>
      </div>

      <div className="bg-surface-light rounded-lg p-4 border border-border">
        <h4 className="text-sm font-medium text-text-secondary mb-2">How it works</h4>
        <ul className="space-y-2 text-sm text-text-muted">
          <li className="flex items-start gap-2">
            <span className="text-primary">1.</span>
            Connect your Facebook Page or Instagram Business Account using the platform login flow
          </li>
          <li className="flex items-start gap-2">
            <span className="text-primary">2.</span>
            Grant Settro permission to manage messages and publish approved Studio reels
          </li>
          <li className="flex items-start gap-2">
            <span className="text-primary">3.</span>
            Customer messages appear in your dashboard and connected Facebook Page details remain visible for review
          </li>
        </ul>
      </div>
    </div>
  );
}
