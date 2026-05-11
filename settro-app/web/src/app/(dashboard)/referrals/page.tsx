"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Gift,
  Copy,
  Check,
  Users,
  DollarSign,
  Clock,
  Award,
  Loader2,
  Share2,
} from "lucide-react";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { dashboardQueryKeys } from "@/lib/dashboard/queryKeys";
import { fetchJson, getFetchErrorMessage } from "@/lib/dashboard/fetchers";
import type { ReferralsResponse } from "@/lib/dashboard/types";

function formatCents(amountCents: number): string {
  return formatCurrency(amountCents / 100);
}

export default function ReferralsPage() {
  const [copied, setCopied] = useState(false);

  const referralsQuery = useQuery({
    queryKey: dashboardQueryKeys.referrals,
    queryFn: () => fetchJson<ReferralsResponse>("/api/referrals"),
    placeholderData: (previous) => previous,
  });

  const data = referralsQuery.data;

  const copyReferralCode = async () => {
    if (!data?.referralCode) return;

    try {
      await navigator.clipboard.writeText(data.referralCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch (error) {
      console.error("Failed to copy:", error);
    }
  };

  const copyReferralLink = async () => {
    if (!data?.referralCode) return;

    const referralLink = `${window.location.origin}/register?ref=${data.referralCode}`;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch (error) {
      console.error("Failed to copy:", error);
    }
  };

  if (referralsQuery.isPending && !data) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (referralsQuery.isError && !data) {
    return (
      <div className="card border border-red-400/40 bg-red-500/10">
        <p className="text-sm text-red-200">
          {getFetchErrorMessage(referralsQuery.error, "Failed to load referral data")}
        </p>
        <button
          type="button"
          className="btn btn-secondary mt-4"
          onClick={() => {
            void referralsQuery.refetch();
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-12">
        <p className="text-text-muted">Failed to load referral data</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="heading-1">Referral Program</h1>
        <p className="text-text-secondary mt-1">
          Refer other restaurants and earn Stripe credits based on the plan they buy.
        </p>
      </div>

      <div className="card bg-gradient-to-br from-primary/20 to-primary/5 border-primary/30">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h2 className="heading-3 flex items-center gap-2">
              <Gift className="w-5 h-5 text-primary" />
              Your Referral Code
            </h2>
            <p className="text-text-secondary text-sm mt-1">
              Share this code with other restaurants. When they subscribe to a paid
              Settro plan, you automatically earn a Stripe billing credit equal to
              that plan&apos;s monthly price.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-4">
          <div className="bg-surface rounded-lg px-6 py-4 border-2 border-dashed border-primary/50">
            <span className="text-3xl font-display font-bold text-primary tracking-[0.15em]">
              {data.referralCode}
            </span>
          </div>
          <button
            onClick={() => {
              void copyReferralCode();
            }}
            className="btn btn-secondary flex items-center gap-2"
            type="button"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy Code
              </>
            )}
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            onClick={() => {
              void copyReferralLink();
            }}
            className="btn btn-primary flex items-center gap-2"
            type="button"
          >
            <Share2 className="w-4 h-4" />
            Copy Referral Link
          </button>
          <span className="text-text-muted text-sm">
            Credits are applied automatically to your Stripe billing balance.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          icon={Users}
          label="Total Referrals"
          value={data.stats.totalReferrals}
          color="text-blue-400"
        />
        <StatCard
          icon={Clock}
          label="Awaiting Payment"
          value={data.stats.pendingReferrals}
          color="text-yellow-400"
          description="Waiting for the first paid subscription invoice"
        />
        <MoneyStatCard
          icon={DollarSign}
          label="Credits Pending"
          valueCents={data.creditsPendingApplicationCents}
          color="text-amber-400"
          description="Qualified, waiting for a Stripe customer"
        />
        <MoneyStatCard
          icon={Award}
          label="Credits Applied"
          valueCents={data.creditsAppliedCents}
          color="text-primary"
          description="Already added to Stripe billing balance"
          highlight
        />
      </div>

      <div className="card border-primary/20 bg-primary/5">
        <h3 className="heading-3">Automatic Stripe Credits</h3>
        <p className="text-text-secondary text-sm mt-1">
          Referral rewards now apply automatically. If you already have Stripe
          billing set up, Settro adds the credit right away. If not, the credit
          stays qualified and applies automatically the next time your Stripe
          customer is created.
        </p>
      </div>

      <div className="card">
        <h3 className="heading-3 mb-4">Credit Summary</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <MoneySummaryCard
            label="Total Earned"
            valueCents={data.creditsEarnedCents}
            className="text-text-primary"
          />
          <MoneySummaryCard
            label="Applied to Stripe"
            valueCents={data.creditsAppliedCents}
            className="text-text-primary"
          />
          <MoneySummaryCard
            label="Pending Application"
            valueCents={data.creditsPendingApplicationCents}
            className="text-primary"
          />
        </div>
      </div>

      <div className="card">
        <h3 className="heading-3 mb-4">Referral History</h3>

        {data.referrals.length === 0 ? (
          <div className="text-center py-12 bg-surface-light rounded-lg">
            <Users className="w-12 h-12 text-text-muted mx-auto mb-4" />
            <h4 className="text-text-primary font-medium mb-2">
              No referrals yet
            </h4>
            <p className="text-text-muted text-sm max-w-md mx-auto">
              Share your referral code with other restaurant owners. When they
              subscribe to a paid plan, your Stripe billing balance gets credited
              automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">
                    Restaurant
                  </th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">
                    Status
                  </th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">
                    Reward
                  </th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">
                    Signed Up
                  </th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">
                    Qualified
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.referrals.map((referral) => (
                  <tr
                    key={referral.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="py-3 px-4">
                      <span className="text-text-primary font-medium">
                        {referral.referred_restaurant?.name || "Unknown"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={referral.status} />
                    </td>
                    <td className="py-3 px-4 text-text-muted">
                      {referral.rewardAmountCents != null
                        ? formatCents(referral.rewardAmountCents)
                        : "Locked after payment"}
                    </td>
                    <td className="py-3 px-4 text-text-muted">
                      {formatDate(referral.created_at)}
                    </td>
                    <td className="py-3 px-4 text-text-muted">
                      {referral.qualified_at
                        ? formatDate(referral.qualified_at)
                        : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h3 className="heading-3 mb-4">How It Works</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="text-center">
            <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-3">
              <span className="text-primary font-bold">1</span>
            </div>
            <h4 className="font-medium text-text-primary mb-1">
              Share Your Code
            </h4>
            <p className="text-text-muted text-sm">
              Give your unique referral code to other restaurant owners.
            </p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-3">
              <span className="text-primary font-bold">2</span>
            </div>
            <h4 className="font-medium text-text-primary mb-1">
              They Subscribe
            </h4>
            <p className="text-text-muted text-sm">
              They enter your code during registration and start a paid Settro
              plan.
            </p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-3">
              <span className="text-primary font-bold">3</span>
            </div>
            <h4 className="font-medium text-text-primary mb-1">
              Stripe Credit Applies
            </h4>
            <p className="text-text-muted text-sm">
              Once their first paid invoice succeeds, Settro applies a matching
              credit to your Stripe billing balance.
            </p>
          </div>
        </div>
      </div>

      {data.referredBy && (
        <div className="card bg-surface-light">
          <p className="text-text-secondary text-sm">
            You were referred by{" "}
            <span className="text-text-primary font-medium">
              {data.referredBy.name}
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  description,
  highlight,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  color: string;
  description?: string;
  highlight?: boolean;
}) {
  return (
    <div className={cn("card", highlight && "border-primary/30 bg-primary/5")}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-text-muted text-sm">{label}</p>
          <p className={cn("text-3xl font-bold mt-1", color)}>{value}</p>
          {description && (
            <p className="text-text-muted text-xs mt-1">{description}</p>
          )}
        </div>
        <div className={cn("p-2 rounded-lg bg-surface-light", color)}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}

function MoneyStatCard({
  icon,
  label,
  valueCents,
  color,
  description,
  highlight,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  valueCents: number;
  color: string;
  description?: string;
  highlight?: boolean;
}) {
  return (
    <StatCard
      icon={icon}
      label={label}
      value={formatCents(valueCents)}
      color={color}
      description={description}
      highlight={highlight}
    />
  );
}

function MoneySummaryCard({
  label,
  valueCents,
  className,
}: {
  label: string;
  valueCents: number;
  className: string;
}) {
  return (
    <div className="bg-surface-light rounded-lg p-4 text-center">
      <p className={cn("text-2xl font-bold", className)}>{formatCents(valueCents)}</p>
      <p className="text-text-muted text-sm">{label}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const statusConfig: Record<string, { label: string; className: string }> = {
    pending: {
      label: "Pending",
      className: "bg-yellow-500/20 text-yellow-400",
    },
    qualified: {
      label: "Qualified",
      className: "bg-blue-500/20 text-blue-400",
    },
    rewarded: {
      label: "Applied",
      className: "bg-green-500/20 text-green-400",
    },
    expired: {
      label: "Expired",
      className: "bg-gray-500/20 text-gray-400",
    },
  };

  const config = statusConfig[status] || statusConfig.pending;

  return (
    <span className={cn("badge text-xs", config.className)}>{config.label}</span>
  );
}
