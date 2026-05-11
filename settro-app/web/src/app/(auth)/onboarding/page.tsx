"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  ActivationImageSelectionStep,
  ActivationPublishStep,
  ActivationVideoStep,
  ActivationWebsiteStep,
  NewStep1Operations,
  NewStep2Verification,
  NewStep3MenuPreview,
  NewStep4ReviewComplete,
  OnboardingProgress,
} from "@/components/onboarding";
import {
  ONBOARDING_STEP_LABELS,
  ONBOARDING_TOTAL_STEPS,
  createOnboardingReturnTo,
  mergeActivationState,
  normalizeOnboardingStepNumber,
  resolveOnboardingStep,
} from "@/lib/onboarding-flow";
import { getRestaurantRedirectTarget } from "@/lib/restaurant-access";

interface OnboardingData {
  restaurant_name: string;
  legal_business_name: string;
  dba_name: string;
  ein: string;
  business_type: string;
  company_type: string;
  stock_exchange: string;
  stock_ticker: string;
  rep_first_name: string;
  rep_last_name: string;
  rep_email: string;
  rep_phone: string;
  rep_job_title: string;
  rep_job_position: string;
  street_address: string;
  street_address_2: string;
  city: string;
  state: string;
  zip_code: string;
  primary_forward_number: string;
  ordering_url: string;
  ordering_site_type: string;
  ordering_site_config?: Record<string, unknown> | null;
  timezone: string;
  open_hours: Record<string, { open: string; close: string }>;
  fulfillment_modes: string[];
  facebook_url: string;
  instagram_url: string;
  google_review_url: string;
  google_place_id: string;
  existing_website_url: string;
  scraped_brand_data: Record<string, unknown> | null;
  brand_logo_path: string;
  brand_logo_source_url: string;
  brand_logo_status: "missing" | "processing" | "ready" | "failed";
  brand_logo_error: string;
  website_slug: string;
  subscription_plan?: string | null;
  onboarding_completed?: boolean;
}

const INITIAL_DATA: OnboardingData = {
  restaurant_name: "",
  legal_business_name: "",
  dba_name: "",
  ein: "",
  business_type: "",
  company_type: "private",
  stock_exchange: "",
  stock_ticker: "",
  rep_first_name: "",
  rep_last_name: "",
  rep_email: "",
  rep_phone: "",
  rep_job_title: "",
  rep_job_position: "",
  street_address: "",
  street_address_2: "",
  city: "",
  state: "",
  zip_code: "",
  primary_forward_number: "",
  ordering_url: "",
  ordering_site_type: "",
  ordering_site_config: null,
  timezone: "America/New_York",
  open_hours: {
    mon: { open: "11:00", close: "21:00" },
    tue: { open: "11:00", close: "21:00" },
    wed: { open: "11:00", close: "21:00" },
    thu: { open: "11:00", close: "21:00" },
    fri: { open: "11:00", close: "22:00" },
    sat: { open: "11:00", close: "22:00" },
    sun: { open: "12:00", close: "20:00" },
  },
  fulfillment_modes: ["pickup"],
  facebook_url: "",
  instagram_url: "",
  google_review_url: "",
  google_place_id: "",
  existing_website_url: "",
  scraped_brand_data: null,
  brand_logo_path: "",
  brand_logo_source_url: "",
  brand_logo_status: "missing",
  brand_logo_error: "",
  website_slug: "",
  subscription_plan: null,
  onboarding_completed: false,
};

const STEP_METADATA = (ONBOARDING_STEP_LABELS as string[]).map((label: string, index: number) => ({
  number: index + 1,
  label,
}));

const WIDE_STEPS = new Set([3, 4, 6, 8]);

function OnboardingPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState("");
  const [subscriptionPlan, setSubscriptionPlan] = useState<string | null>(null);
  const [showRestaurantNameField, setShowRestaurantNameField] = useState(false);
  const [data, setData] = useState<OnboardingData>(INITIAL_DATA);

  const syncUrlToStep = useCallback(
    (nextStep: number) => {
      router.replace(createOnboardingReturnTo(nextStep), { scroll: false });
    },
    [router]
  );

  const loadRestaurantData = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    const userProviders = Array.isArray(user.app_metadata?.providers)
      ? user.app_metadata.providers.map((provider: unknown) => String(provider).toLowerCase())
      : [];
    const primaryProvider =
      typeof user.app_metadata?.provider === "string"
        ? user.app_metadata.provider.toLowerCase()
        : "";
    setShowRestaurantNameField(primaryProvider === "google" || userProviders.includes("google"));

    const statusResponse = await fetch("/api/onboarding/status", {
      cache: "no-store",
    });
    const statusPayload = await statusResponse.json().catch(() => ({}));
    const restaurant = statusPayload?.data as
      | (Partial<OnboardingData> & {
          id?: string;
          name?: string;
          subscription_plan?: string | null;
          onboarding_completed?: boolean;
        })
      | undefined;

    if (statusResponse.status === 404 || !restaurant) {
      router.push("/register");
      return;
    }

    if (!statusResponse.ok) {
      setLoading(false);
      return;
    }

    setRestaurantId(String(restaurant.id || ""));

    setRestaurantName(restaurant.name || "");
    const accessTarget = getRestaurantRedirectTarget(restaurant);
    if (accessTarget !== "/onboarding") {
      router.push(accessTarget);
      return;
    }

    setSubscriptionPlan(restaurant.subscription_plan ?? null);

    setData((prev) => ({
      ...prev,
      restaurant_name: restaurant.name || "",
      legal_business_name: restaurant.legal_business_name || "",
      dba_name: restaurant.dba_name || "",
      ein: restaurant.ein || "",
      business_type: restaurant.business_type || "",
      company_type: restaurant.company_type || "private",
      stock_exchange: restaurant.stock_exchange || "",
      stock_ticker: restaurant.stock_ticker || "",
      rep_first_name: restaurant.rep_first_name || "",
      rep_last_name: restaurant.rep_last_name || "",
      rep_email: restaurant.rep_email || "",
      rep_phone: restaurant.rep_phone || "",
      rep_job_title: restaurant.rep_job_title || "",
      rep_job_position: restaurant.rep_job_position || "",
      street_address: restaurant.street_address || "",
      street_address_2: restaurant.street_address_2 || "",
      city: restaurant.city || "",
      state: restaurant.state || "",
      zip_code: restaurant.zip_code || "",
      primary_forward_number: restaurant.primary_forward_number || "",
      ordering_url: restaurant.ordering_url || "",
      ordering_site_type: restaurant.ordering_site_type || "",
      ordering_site_config: restaurant.ordering_site_config || null,
      timezone: restaurant.timezone || "America/New_York",
      open_hours: restaurant.open_hours || INITIAL_DATA.open_hours,
      fulfillment_modes:
        Array.isArray(restaurant.fulfillment_modes) && restaurant.fulfillment_modes.length > 0
          ? restaurant.fulfillment_modes
          : ["pickup"],
      facebook_url: restaurant.facebook_url || "",
      instagram_url: restaurant.instagram_url || "",
      google_review_url: restaurant.google_review_url || "",
      google_place_id: restaurant.google_place_id || "",
      existing_website_url: restaurant.existing_website_url || "",
      scraped_brand_data: restaurant.scraped_brand_data || null,
      brand_logo_path: restaurant.brand_logo_path || "",
      brand_logo_source_url: restaurant.brand_logo_source_url || "",
      brand_logo_status:
        restaurant.brand_logo_status === "processing" ||
        restaurant.brand_logo_status === "ready" ||
        restaurant.brand_logo_status === "failed"
          ? restaurant.brand_logo_status
          : "missing",
      brand_logo_error: restaurant.brand_logo_error || "",
      website_slug: restaurant.website_slug || "",
      subscription_plan: restaurant.subscription_plan || null,
      onboarding_completed: Boolean(restaurant.onboarding_completed),
    }));

    const resolvedStep = resolveOnboardingStep({
      ...restaurant,
      subscription_plan: restaurant.subscription_plan,
    });
    const hasRequestedStep = searchParams.has("step");
    const requestedStep = hasRequestedStep
      ? normalizeOnboardingStepNumber(searchParams.get("step"), resolvedStep)
      : resolvedStep;
    setStep(requestedStep);
    if (!hasRequestedStep) {
      syncUrlToStep(requestedStep);
    }
    setLoading(false);
  }, [router, searchParams, syncUrlToStep]);

  useEffect(() => {
    void loadRestaurantData();
  }, [loadRestaurantData]);

  const saveData = async (updates: Partial<OnboardingData>, nextStep?: number) => {
    if (!restaurantId) return;

    const supabase = createClient();
    const dbUpdates: Record<string, unknown> = {};
    const fieldMappings: Record<string, string> = {
      restaurant_name: "name",
      legal_business_name: "legal_business_name",
      dba_name: "dba_name",
      ein: "ein",
      business_type: "business_type",
      company_type: "company_type",
      stock_exchange: "stock_exchange",
      stock_ticker: "stock_ticker",
      rep_first_name: "rep_first_name",
      rep_last_name: "rep_last_name",
      rep_email: "rep_email",
      rep_phone: "rep_phone",
      rep_job_title: "rep_job_title",
      rep_job_position: "rep_job_position",
      street_address: "street_address",
      street_address_2: "street_address_2",
      city: "city",
      state: "state",
      zip_code: "zip_code",
      primary_forward_number: "primary_forward_number",
      ordering_url: "ordering_url",
      ordering_site_type: "ordering_site_type",
      timezone: "timezone",
      facebook_url: "facebook_url",
      instagram_url: "instagram_url",
      google_review_url: "google_review_url",
      google_place_id: "google_place_id",
      existing_website_url: "existing_website_url",
      scraped_brand_data: "scraped_brand_data",
      brand_logo_path: "brand_logo_path",
      brand_logo_source_url: "brand_logo_source_url",
      brand_logo_status: "brand_logo_status",
      brand_logo_error: "brand_logo_error",
    };

    for (const [key, value] of Object.entries(updates)) {
      if (!fieldMappings[key]) continue;
      if (key === "primary_forward_number" && value) {
        const digits = String(value).replace(/\D/g, "");
        dbUpdates[fieldMappings[key]] =
          digits.length === 10 ? `+1${digits}` : value;
        continue;
      }
      dbUpdates[fieldMappings[key]] = value;
    }

    if (nextStep) {
      dbUpdates.onboarding_step = nextStep;
    }

    if (Object.keys(dbUpdates).length === 0) {
      return;
    }

    await supabase.from("restaurants").update(dbUpdates).eq("id", restaurantId);
  };

  const updateData = (updates: Partial<OnboardingData>) => {
    if (typeof updates.restaurant_name === "string") {
      setRestaurantName(updates.restaurant_name);
    }
    setData((prev) => ({ ...prev, ...updates }));
  };

  const navigateToStep = async (nextStep: number, updates: Partial<OnboardingData> = {}) => {
    if (Object.keys(updates).length > 0) {
      updateData(updates);
      await saveData(updates, nextStep);
    } else {
      await saveData({}, nextStep);
    }
    setStep(nextStep);
    syncUrlToStep(nextStep);
  };

  const handleMenuPreviewContinue = async () => {
    const nextBrandData = mergeActivationState(data.scraped_brand_data, {
      menu_preview_acknowledged: true,
    });
    await navigateToStep(7, { scraped_brand_data: nextBrandData });
  };

  const handleComplete = async () => {
    if (!restaurantId) return;

    const completionResponse = await fetch("/api/onboarding/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId }),
    });
    const completionPayload = await completionResponse.json().catch(() => ({}));
    if (!completionResponse.ok) {
      throw new Error(completionPayload?.error || "Failed to complete onboarding");
    }

    const supabase = createClient();
    const { data: restaurant } = await supabase
      .from("restaurants")
      .select("website_slug")
      .eq("id", restaurantId)
      .single();

    if (restaurant?.website_slug) {
      setData((prev) => ({ ...prev, website_slug: restaurant.website_slug }));
    }
  };

  const currentStepClass = useMemo(
    () => (WIDE_STEPS.has(step) ? "max-w-6xl" : "max-w-3xl"),
    [step]
  );

  if (loading) {
    return (
      <div className="card flex min-h-[400px] w-full max-w-3xl items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className={`card w-full ${currentStepClass}`}>
      <OnboardingProgress
        currentStep={step}
        totalSteps={ONBOARDING_TOTAL_STEPS}
        steps={STEP_METADATA}
      />

      {step === 1 && restaurantId ? (
        <ActivationWebsiteStep
          restaurantId={restaurantId}
          data={data}
          onUpdate={updateData}
          onNext={() => {
            void navigateToStep(2);
          }}
        />
      ) : null}

      {step === 2 ? (
        <ActivationImageSelectionStep
          data={data}
          onUpdate={updateData}
          onSaveCritical={async (updates) => {
            await saveData(updates);
          }}
          onBack={() => {
            setStep(1);
            syncUrlToStep(1);
          }}
          onNext={() => {
            void navigateToStep(3);
          }}
          onSkipVideo={() => {
            void navigateToStep(5);
          }}
        />
      ) : null}

      {step === 3 ? (
        <ActivationVideoStep
          data={data}
          onUpdate={updateData}
          onSaveCritical={async (updates) => {
            await saveData(updates);
          }}
          onBack={() => {
            setStep(2);
            syncUrlToStep(2);
          }}
          onNext={() => {
            void navigateToStep(4);
          }}
          onContinueWithoutVideo={() => {
            void navigateToStep(5);
          }}
        />
      ) : null}

      {step === 4 ? (
        <ActivationPublishStep
          data={data}
          onUpdate={updateData}
          onSaveCritical={async (updates) => {
            await saveData(updates);
          }}
          onBack={() => {
            setStep(3);
            syncUrlToStep(3);
          }}
          onNext={() => {
            void navigateToStep(5);
          }}
          onSkip={() => {
            void navigateToStep(5);
          }}
          initialError={searchParams.get("error")}
        />
      ) : null}

      {step === 5 && restaurantId ? (
        <NewStep1Operations
          data={data}
          restaurantId={restaurantId}
          showRestaurantNameField={showRestaurantNameField}
          subscriptionPlan={subscriptionPlan}
          onUpdate={updateData}
          onSaveCritical={async (updates) => {
            await saveData(updates);
          }}
          onBack={() => {
            setStep(4);
            syncUrlToStep(4);
          }}
          onNext={() => {
            void navigateToStep(6, data);
          }}
          heading="Restaurant Identity + POS"
          description="Connect this onboarding to the real restaurant record, phone number, and POS."
          continueLabel="Continue to menu preview"
          showWebsiteField={false}
          websiteRequired={false}
          skipLogoScanOnContinue
          posReturnTo={createOnboardingReturnTo(5)}
        />
      ) : null}

      {step === 6 && restaurantId ? (
        <NewStep3MenuPreview
          restaurantId={restaurantId}
          websiteSlug={data.website_slug}
          orderingUrl={data.ordering_url}
          orderingSiteType={data.ordering_site_type}
          onBack={() => {
            setStep(5);
            syncUrlToStep(5);
          }}
          onNext={() => {
            void handleMenuPreviewContinue();
          }}
          heading="Hosted Menu Preview"
          description="Confirm the connected POS is feeding the hosted menu experience."
          continueLabel="Continue to verification"
          posStepNumber={5}
        />
      ) : null}

      {step === 7 ? (
        <NewStep2Verification
          data={data}
          onUpdate={updateData}
          onBack={() => {
            setStep(6);
            syncUrlToStep(6);
          }}
          onNext={() => {
            void navigateToStep(8, data);
          }}
        />
      ) : null}

      {step === 8 && restaurantId ? (
        <NewStep4ReviewComplete
          data={data}
          restaurantId={restaurantId}
          restaurantName={restaurantName}
          onGoToStep={(targetStep) => {
            setStep(targetStep);
            syncUrlToStep(targetStep);
          }}
          onBack={() => {
            setStep(7);
            syncUrlToStep(7);
          }}
          onComplete={handleComplete}
          verificationStep={7}
          operationsStep={5}
          reviewHeading="Finish Setup"
          reviewDescription="Review the setup, queue your hosted website, and finish onboarding."
          completeButtonLabel="Finish Setup"
          showSocialConnectSection={false}
        />
      ) : null}
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }
    >
      <OnboardingPageContent />
    </Suspense>
  );
}
