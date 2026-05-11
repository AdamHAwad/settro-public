"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  MessageSquare,
  Lock,
  Sparkles,
  Loader2,
  Save,
  CheckCircle,
  AlertCircle,
  PhoneMissed,
} from "lucide-react";
import { PLAN_PRICES, hasPhoneFeatures } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { dashboardQueryKeys } from "@/lib/dashboard/queryKeys";
import { fetchJson, getFetchErrorMessage } from "@/lib/dashboard/fetchers";
import type { PhoneResponse } from "@/lib/dashboard/types";

export default function PhonePage() {
  const queryClient = useQueryClient();
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [forwardPhone, setForwardPhone] = useState("");

  const phoneQuery = useQuery({
    queryKey: dashboardQueryKeys.phone,
    queryFn: () => fetchJson<PhoneResponse>("/api/phone"),
    placeholderData: (previous) => previous,
  });

  const savePhoneMutation = useMutation({
    mutationFn: (primaryForwardNumber: string | null) =>
      fetchJson<PhoneResponse>("/api/phone", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ primary_forward_number: primaryForwardNumber }),
      }),
    onSuccess: (response) => {
      queryClient.setQueryData(dashboardQueryKeys.phone, response);
      setSaveSuccess(true);
      window.setTimeout(() => setSaveSuccess(false), 3_000);
    },
  });

  const upgradeMutation = useMutation({
    mutationFn: () =>
      fetchJson<{ success?: boolean; error?: string }>("/api/billing/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPlan: "growth" }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.phone });
    },
  });

  const restaurant = phoneQuery.data?.restaurant || null;
  const stats = phoneQuery.data?.stats || null;

  useEffect(() => {
    setForwardPhone(restaurant?.primary_forward_number || "");
  }, [restaurant?.primary_forward_number]);

  const handleSave = async () => {
    try {
      await savePhoneMutation.mutateAsync(forwardPhone.trim() || null);
    } catch (error) {
      alert(getFetchErrorMessage(error, "Failed to save phone settings"));
    }
  };

  const handleUpgrade = async () => {
    try {
      await upgradeMutation.mutateAsync();
    } catch (error) {
      alert(getFetchErrorMessage(error, "Failed to upgrade"));
    }
  };

  const formatPhoneDisplay = (phone: string | null) => {
    if (!phone) return "Not assigned yet";
    const digits = phone.replace(/\D/g, "");
    if (digits.length >= 10) {
      const last10 = digits.slice(-10);
      return `(${last10.slice(0, 3)}) ${last10.slice(3, 6)}-${last10.slice(6)}`;
    }
    return phone;
  };

  const normalizedTwilioStatus = (
    restaurant?.twilio_number_status ||
    (restaurant?.twilio_number ? "pending" : "not_configured")
  ).toLowerCase();

  const twilioStatusBadge =
    normalizedTwilioStatus === "active"
      ? {
          className: "badge badge-success flex items-center gap-1",
          icon: CheckCircle,
          label: "Active",
        }
      : normalizedTwilioStatus === "failed" ||
          normalizedTwilioStatus === "action_required"
        ? {
            className: "badge badge-error flex items-center gap-1",
            icon: AlertCircle,
            label: "Action Required",
          }
        : {
            className: "badge badge-warning flex items-center gap-1",
            icon: AlertCircle,
            label: "Pending",
          };

  if (phoneQuery.isPending && !phoneQuery.data) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (phoneQuery.isError && !phoneQuery.data) {
    return (
      <div className="card border border-red-400/40 bg-red-500/10">
        <p className="text-sm text-red-200">
          {getFetchErrorMessage(phoneQuery.error, "Failed to load phone settings")}
        </p>
        <button
          type="button"
          className="btn btn-secondary mt-4"
          onClick={() => {
            void phoneQuery.refetch();
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!hasPhoneFeatures(restaurant?.subscription_plan)) {
    return (
      <div className="space-y-8">
        <div className="text-center py-16 card">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-primary/10 flex items-center justify-center">
            <Lock className="w-10 h-10 text-primary" />
          </div>
          <h1 className="heading-1 mb-2">Unlock Phone Features</h1>
          <p className="text-text-secondary max-w-md mx-auto mb-8">
            Upgrade to Settro Growth to get your own dedicated phone number.
            Never miss a customer call again with AI-powered missed call
            recovery and SMS ordering.
          </p>

          <div className="bg-surface-light rounded-xl p-6 max-w-sm mx-auto mb-8">
            <div className="flex items-center justify-center gap-2 mb-4">
              <Sparkles className="w-5 h-5 text-primary" />
              <span className="font-semibold text-text-primary">
                Settro Growth Features
              </span>
            </div>
            <ul className="space-y-3 text-left text-sm">
              <li className="flex items-center gap-3 text-text-secondary">
                <Phone className="w-4 h-4 text-primary flex-shrink-0" />
                <span>Your own dedicated phone number</span>
              </li>
              <li className="flex items-center gap-3 text-text-secondary">
                <PhoneMissed className="w-4 h-4 text-primary flex-shrink-0" />
                <span>AI recovers missed calls automatically</span>
              </li>
              <li className="flex items-center gap-3 text-text-secondary">
                <MessageSquare className="w-4 h-4 text-primary flex-shrink-0" />
                <span>AI takes orders via text message</span>
              </li>
            </ul>
          </div>

          <button
            onClick={() => {
              void handleUpgrade();
            }}
            disabled={upgradeMutation.isPending}
            className="btn btn-accent"
            type="button"
          >
            {upgradeMutation.isPending ? (
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Upgrading...
              </span>
            ) : (
              `Upgrade to Growth - $${PLAN_PRICES.growth}/mo`
            )}
          </button>

          <p className="text-xs text-text-muted mt-4">
            You&apos;ll be charged a prorated amount for the remainder of your
            billing cycle.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="heading-1">Phone Settings</h1>
        <p className="text-text-secondary mt-1">
          Manage your Settro phone number and call forwarding settings
        </p>
      </div>

      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="card p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                <PhoneIncoming className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.totalCalls}
                </p>
                <p className="text-sm text-text-muted">Total Interactions</p>
              </div>
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-warning/10 flex items-center justify-center">
                <PhoneMissed className="w-5 h-5 text-warning" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.missedCalls}
                </p>
                <p className="text-sm text-text-muted">Missed Calls</p>
              </div>
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-success/10 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-success" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.recoveredCalls}
                </p>
                <p className="text-sm text-text-muted">Recovered</p>
              </div>
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center">
                <MessageSquare className="w-5 h-5 text-accent" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.smsConversations}
                </p>
                <p className="text-sm text-text-muted">SMS Conversations</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="p-6 border-b border-border">
          <h2 className="heading-3">Phone Configuration</h2>
          <p className="text-sm text-text-muted mt-1">
            Configure your Settro phone number and call forwarding
          </p>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Your Settro Number
            </label>
            <div className="flex items-center gap-3">
              <div className="relative flex-1 max-w-md">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input
                  type="text"
                  value={formatPhoneDisplay(restaurant?.twilio_number ?? null)}
                  disabled
                  className="input-field w-full pl-10 bg-surface-light cursor-not-allowed"
                />
              </div>
              <span className={twilioStatusBadge.className}>
                <twilioStatusBadge.icon className="w-3 h-3" />
                {twilioStatusBadge.label}
              </span>
            </div>
            <p className="text-sm text-text-muted mt-2">
              {normalizedTwilioStatus === "active"
                ? "This number is fully active. Inbound and outbound SMS are enabled."
                : "This number is pending carrier/A2P approval. Inbound and outbound SMS are blocked until activation."}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Your Restaurant Phone Number
            </label>
            <div className="flex items-center gap-3">
              <div className="relative flex-1 max-w-md">
                <PhoneOutgoing className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input
                  type="tel"
                  value={forwardPhone}
                  onChange={(e) => setForwardPhone(e.target.value)}
                  className="input-field w-full pl-10"
                  placeholder="+1 (555) 123-4567"
                />
              </div>
            </div>
            <p className="text-sm text-text-muted mt-2">
              Enter your restaurant&apos;s main phone number. Calls to your Settro
              number will be forwarded here when answered.
            </p>
          </div>

          <div className="bg-surface-light rounded-xl p-5 mt-6">
            <h3 className="font-medium text-text-primary mb-3">
              How Missed Call Recovery Works
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center text-xs font-bold flex-shrink-0">
                  1
                </div>
                <p className="text-text-secondary">
                  Customer calls your Settro number but doesn&apos;t get through
                </p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center text-xs font-bold flex-shrink-0">
                  2
                </div>
                <p className="text-text-secondary">
                  AI automatically sends them a text to take their order
                </p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center text-xs font-bold flex-shrink-0">
                  3
                </div>
                <p className="text-text-secondary">
                  Customer places order via text - no call needed
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-border bg-surface-light/50">
          <div className="flex items-center justify-between">
            <p className="text-sm text-text-muted">
              Changes will take effect immediately
            </p>
            <button
              onClick={() => {
                void handleSave();
              }}
              disabled={savePhoneMutation.isPending}
              className={cn(
                "btn",
                saveSuccess ? "btn-success" : "btn-primary"
              )}
              type="button"
            >
              {savePhoneMutation.isPending ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving...
                </span>
              ) : saveSuccess ? (
                <span className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" />
                  Saved!
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Save className="w-4 h-4" />
                  Save Changes
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
