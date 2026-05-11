"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CreditCard, Check, Loader2, LogOut, Megaphone, Phone, MessageCircle } from "lucide-react";
import { PLAN_PRICES, PLAN_NAMES, SubscriptionPlanType } from "@/lib/utils";
import { cn } from "@/lib/utils";
import {
  getRestaurantRedirectTarget,
  unwrapRelatedRestaurant,
} from "@/lib/restaurant-access";

const PLAN_FEATURES: Record<SubscriptionPlanType, string[]> = {
  minimal: [
    "AI takes orders via Instagram DMs",
    "AI takes orders via Facebook Messenger",
    "Understands natural language",
    "Real-time conversation dashboard",
  ],
  growth: [
    "Everything in Minimal",
    "Your own dedicated phone number",
    "AI recovers missed calls",
    "AI takes orders via text message",
  ],
  scale: [
    "Everything in Growth",
    "Bulk SMS campaigns",
    "Target customers by behavior",
    "Track campaign performance",
    "Priority support",
  ],
};

export default function SubscribePage() {
  const router = useRouter();
  const [loading, setLoading] = useState<SubscriptionPlanType | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>("");

  useEffect(() => {
    const checkSubscriptionStatus = async () => {
      const supabase = createClient();

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      // Apply referral code if stored from OAuth signup flow
      const storedRef = localStorage.getItem("settro_referral_code");
      if (storedRef) {
        localStorage.removeItem("settro_referral_code");
        fetch("/api/referrals/apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.id,
            referralCode: storedRef,
          }),
        }).catch(() => {
          // Don't block the page if referral application fails
        });
      }

      // Get restaurant info
      const { data: userRestaurant } = await supabase
        .from("user_restaurants")
        .select(
          "restaurant_id, restaurants(id, name, subscription_status, subscription_plan, onboarding_completed, install_source, ordering_site_type, ordering_site_config, clover_merchant_id)"
        )
        .eq("user_id", user.id)
        .single();

      if (userRestaurant?.restaurants) {
        const restaurant = unwrapRelatedRestaurant(userRestaurant.restaurants as any);

        setRestaurantName(restaurant?.name || "");

        const accessTarget = getRestaurantRedirectTarget(restaurant);
        if (accessTarget !== "/subscribe") {
          router.push(accessTarget);
          return;
        }
      }

      setCheckingStatus(false);
    };

    checkSubscriptionStatus();
  }, [router]);

  const handleSubscribe = async (plan: SubscriptionPlanType) => {
    setLoading(plan);
    setError(null);

    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create checkout session");
      }

      // Redirect to Stripe checkout
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
      setLoading(null);
    }
  };

  const handleSignOut = async () => {
    window.location.href = "/auth/logout";
  };

  if (checkingStatus) {
    return (
      <div className="card text-center w-full max-w-md">
        <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
        <p className="text-text-secondary mt-4">
          Checking subscription status...
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl">
      <div className="text-center mb-10">
        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
          <CreditCard className="w-8 h-8 text-primary" />
        </div>
        <h1 className="text-2xl font-display font-bold text-text-primary">
          Choose Your Plan
        </h1>
        {restaurantName && (
          <p className="text-text-muted mt-1">{restaurantName}</p>
        )}
        <p className="text-text-secondary mt-2 max-w-lg mx-auto">
          Customers text their order, AI handles the rest—no staff needed
        </p>
      </div>

      {error && (
        <div className="bg-error/10 border border-error/20 rounded-xl p-3 mb-6 max-w-md mx-auto">
          <p className="text-sm text-error text-center">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 mb-8">
        {/* Minimal Plan Card */}
        <div className="bg-surface rounded-2xl border border-border p-6 lg:p-8 flex flex-col">
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <MessageCircle className="w-5 h-5 text-text-muted" />
              <span className="text-lg font-display font-semibold text-text-primary">
                {PLAN_NAMES.minimal}
              </span>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-bold text-text-primary">
                ${PLAN_PRICES.minimal}
              </span>
              <span className="text-text-muted text-lg">/mo</span>
            </div>
            <p className="text-text-muted mt-3">
              AI takes orders through social DMs
            </p>
          </div>

          <ul className="space-y-4 mb-8 flex-grow">
            {PLAN_FEATURES.minimal.map((feature, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 text-text-secondary"
              >
                <Check className="w-5 h-5 text-success flex-shrink-0 mt-0.5" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          <button
            onClick={() => handleSubscribe("minimal")}
            disabled={loading !== null}
            className="btn btn-secondary w-full py-3"
          >
            {loading === "minimal" ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Redirecting...
              </span>
            ) : (
              "Get Started"
            )}
          </button>
        </div>

        {/* Growth Plan Card (Recommended) */}
        <div className="bg-surface rounded-2xl border-2 border-primary ring-1 ring-primary/30 p-6 lg:p-8 relative flex flex-col lg:scale-105 lg:shadow-xl lg:shadow-primary/10">
          <div className="absolute -top-3 left-1/2 -translate-x-1/2">
            <span className="bg-primary text-white text-xs font-semibold px-4 py-1.5 rounded-full whitespace-nowrap">
              Recommended
            </span>
          </div>

          <div className="mb-6 mt-2 lg:mt-0">
            <div className="flex items-center gap-2 mb-3">
              <Phone className="w-5 h-5 text-primary" />
              <span className="text-lg font-display font-semibold text-text-primary">
                {PLAN_NAMES.growth}
              </span>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-bold text-text-primary">
                ${PLAN_PRICES.growth}
              </span>
              <span className="text-text-muted text-lg">/mo</span>
            </div>
            <p className="text-text-muted mt-3">
              AI takes orders through calls and texts
            </p>
          </div>

          <ul className="space-y-4 mb-8 flex-grow">
            {PLAN_FEATURES.growth.map((feature, idx) => (
              <li
                key={idx}
                className={cn(
                  "flex items-start gap-3",
                  idx === 0 ? "text-text-muted" : "text-text-secondary"
                )}
              >
                <Check
                  className={cn(
                    "w-5 h-5 flex-shrink-0 mt-0.5",
                    idx === 0 ? "text-text-muted" : "text-primary"
                  )}
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          <button
            onClick={() => handleSubscribe("growth")}
            disabled={loading !== null}
            className="btn btn-accent w-full py-3"
          >
            {loading === "growth" ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Redirecting...
              </span>
            ) : (
              "Get Started"
            )}
          </button>
        </div>

        {/* Scale Plan Card */}
        <div className="bg-surface rounded-2xl border border-border p-6 lg:p-8 flex flex-col">
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <Megaphone className="w-5 h-5 text-text-muted" />
              <span className="text-lg font-display font-semibold text-text-primary">
                {PLAN_NAMES.scale}
              </span>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-bold text-text-primary">
                ${PLAN_PRICES.scale}
              </span>
              <span className="text-text-muted text-lg">/mo</span>
            </div>
            <p className="text-text-muted mt-3">
              Proactively drive orders with targeted campaigns
            </p>
          </div>

          <ul className="space-y-4 mb-8 flex-grow">
            {PLAN_FEATURES.scale.map((feature, idx) => (
              <li
                key={idx}
                className={cn(
                  "flex items-start gap-3",
                  idx === 0 ? "text-text-muted" : "text-text-secondary"
                )}
              >
                <Check
                  className={cn(
                    "w-5 h-5 flex-shrink-0 mt-0.5",
                    idx === 0 ? "text-text-muted" : "text-success"
                  )}
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          <button
            onClick={() => handleSubscribe("scale")}
            disabled={loading !== null}
            className="btn btn-secondary w-full py-3"
          >
            {loading === "scale" ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Redirecting...
              </span>
            ) : (
              "Get Started"
            )}
          </button>
        </div>
      </div>

      <p className="text-sm text-text-muted text-center mb-8">
        Secure payment powered by Stripe. Cancel anytime.
      </p>

      <div className="border-t border-border pt-6 max-w-md mx-auto">
        <button
          onClick={handleSignOut}
          className="btn btn-ghost w-full text-text-secondary"
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sign out and use a different account
        </button>
      </div>
    </div>
  );
}
