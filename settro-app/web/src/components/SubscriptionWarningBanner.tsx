"use client";

import { AlertCircle, ExternalLink } from "lucide-react";

interface SubscriptionWarningBannerProps {
  daysRemaining: number;
}

export function SubscriptionWarningBanner({ daysRemaining }: SubscriptionWarningBannerProps) {
  const handleRenewClick = async () => {
    try {
      const response = await fetch("/api/billing/portal", {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Failed to create portal session");
      }

      const { url } = await response.json();
      window.location.href = url;
    } catch (error) {
      console.error("Error opening billing portal:", error);
    }
  };

  const urgencyLevel = daysRemaining <= 2 ? "critical" : daysRemaining <= 4 ? "warning" : "notice";

  const bgColor = urgencyLevel === "critical"
    ? "bg-error/10 border-error/30"
    : urgencyLevel === "warning"
    ? "bg-accent/10 border-accent/30"
    : "bg-accent/10 border-accent/20";

  const textColor = urgencyLevel === "critical" ? "text-error" : "text-accent";

  return (
    <div className={`${bgColor} border-b px-6 py-4`}>
      <div className="flex items-start gap-3 max-w-4xl mx-auto">
        <AlertCircle className={`w-5 h-5 ${textColor} flex-shrink-0 mt-0.5`} />
        <div className="flex-1">
          <h3 className="font-semibold text-text-primary">
            {urgencyLevel === "critical"
              ? "Urgent: Subscription Payment Required"
              : "Subscription Payment Required"}
          </h3>
          <p className="text-sm text-text-secondary mt-1">
            {daysRemaining === 0 ? (
              "Your grace period has expired. Please renew immediately to continue using Settro."
            ) : daysRemaining === 1 ? (
              "Your payment failed. You have 1 day remaining to update your payment method before services are suspended."
            ) : (
              `Your payment failed. You have ${daysRemaining} days remaining to update your payment method before services are suspended.`
            )}
          </p>
        </div>
        <button
          onClick={handleRenewClick}
          className="btn btn-primary flex items-center gap-2 whitespace-nowrap"
        >
          Renew Now
          <ExternalLink className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
