"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Megaphone,
  Plus,
  Loader2,
  Play,
  Trash2,
  Eye,
  Lock,
  Send,
} from "lucide-react";
import {
  cn,
  formatDate,
  formatDateTime,
  PLAN_PRICES,
} from "@/lib/utils";
import { useRestaurantTimeZone } from "@/components/RestaurantTimeZoneProvider";
import { dashboardQueryKeys } from "@/lib/dashboard/queryKeys";
import {
  fetchJson,
  getFetchErrorMessage,
} from "@/lib/dashboard/fetchers";
import type {
  Campaign,
  CampaignEntitlementsResponse,
  CampaignsResponse,
  CampaignStats,
} from "@/lib/dashboard/types";

interface CampaignsClientProps {
  initialSubscriptionPlan: string | null;
}

function normalizeEntitlements(
  value: CampaignEntitlementsResponse | null | undefined,
  initialPlan: string | null
): CampaignEntitlementsResponse | null {
  if (!value) return null;
  return {
    allowed_channels: value.allowed_channels || [],
    locked_channels: value.locked_channels || [],
    module_access: value.module_access,
    sms_allowed: value.sms_allowed,
    plan: value.plan || initialPlan || "minimum",
  };
}

export default function CampaignsClient({
  initialSubscriptionPlan,
}: CampaignsClientProps) {
  const restaurantTimeZone = useRestaurantTimeZone();
  const queryClient = useQueryClient();
  const [sendingCampaign, setSendingCampaign] = useState<string | null>(null);
  const [deletingCampaign, setDeletingCampaign] = useState<string | null>(null);

  const campaignsQuery = useQuery({
    queryKey: dashboardQueryKeys.campaigns,
    queryFn: () => fetchJson<CampaignsResponse>("/api/campaigns"),
    placeholderData: (previous) => previous,
  });

  const entitlementsQuery = useQuery({
    queryKey: dashboardQueryKeys.campaignEntitlements,
    queryFn: () =>
      fetchJson<CampaignEntitlementsResponse>("/api/campaigns/entitlements"),
    placeholderData: (previous) => previous,
  });

  const entitlements = useMemo(() => {
    const fromEntitlementsRoute = normalizeEntitlements(
      entitlementsQuery.data,
      initialSubscriptionPlan
    );
    if (fromEntitlementsRoute) return fromEntitlementsRoute;

    const inline = campaignsQuery.data?.entitlements;
    if (!inline) return null;

    return {
      allowed_channels: inline.allowed_channels || [],
      locked_channels: inline.locked_channels || [],
      module_access: inline.module_access,
      sms_allowed: inline.allowed_channels.includes("sms"),
      plan: initialSubscriptionPlan || "minimum",
    };
  }, [campaignsQuery.data?.entitlements, entitlementsQuery.data, initialSubscriptionPlan]);

  const subscriptionPlan =
    entitlements?.plan || initialSubscriptionPlan || "minimum";
  const smsAllowed = entitlements?.sms_allowed === true;

  const upgradeMutation = useMutation({
    mutationFn: () =>
      fetchJson<{ success?: boolean; error?: string }>("/api/billing/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPlan: "scale" }),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.campaigns }),
        queryClient.invalidateQueries({
          queryKey: dashboardQueryKeys.campaignEntitlements,
        }),
      ]);
    },
  });

  const deleteCampaignMutation = useMutation({
    mutationFn: (campaignId: string) =>
      fetchJson<{ success?: boolean }>(`/api/campaigns/${campaignId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.campaigns });
    },
  });

  const sendCampaignMutation = useMutation({
    mutationFn: (campaignId: string) =>
      fetchJson<{ success?: boolean; error?: string }>(
        `/api/campaigns/${campaignId}/send`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allow_partial_channels: false }),
        }
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.campaigns });
    },
  });

  const handleUpgrade = async () => {
    try {
      await upgradeMutation.mutateAsync();
    } catch (error) {
      alert(getFetchErrorMessage(error, "Failed to upgrade"));
    }
  };

  const handleDeleteCampaign = async (campaignId: string) => {
    if (!confirm("Are you sure you want to delete this campaign?")) return;

    setDeletingCampaign(campaignId);
    try {
      await deleteCampaignMutation.mutateAsync(campaignId);
    } catch (error) {
      alert(getFetchErrorMessage(error, "Failed to delete campaign"));
    } finally {
      setDeletingCampaign(null);
    }
  };

  const handleSendCampaign = async (campaignId: string) => {
    if (!confirm("Send this campaign now?")) return;

    setSendingCampaign(campaignId);
    try {
      await sendCampaignMutation.mutateAsync(campaignId);
      alert("Campaign queued for async dispatch.");
    } catch (error) {
      alert(getFetchErrorMessage(error, "Failed to queue campaign send"));
    } finally {
      setSendingCampaign(null);
    }
  };

  if (campaignsQuery.isPending && !campaignsQuery.data) {
    return (
      <div className="flex min-h-[300px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (campaignsQuery.isError && !campaignsQuery.data) {
    return (
      <div className="card border border-red-400/40 bg-red-500/10">
        <p className="text-sm text-red-200">
          {getFetchErrorMessage(campaignsQuery.error, "Failed to load campaigns")}
        </p>
        <button
          onClick={() => {
            void campaignsQuery.refetch();
          }}
          className="btn btn-secondary mt-4"
          type="button"
        >
          Retry
        </button>
      </div>
    );
  }

  const campaigns: Campaign[] = campaignsQuery.data?.campaigns || [];
  const stats: CampaignStats | null = campaignsQuery.data?.stats || null;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="heading-1">Campaigns</h1>
          <p className="text-text-secondary mt-1">
            Build social and SMS campaigns, then track delivery outcomes.
          </p>
        </div>
        <Link href="/campaigns/create" className="btn btn-primary">
          <Plus className="w-4 h-4 mr-2" />
          New Campaign
        </Link>
      </div>

      {!smsAllowed && (
        <div className="card border border-primary/30 bg-primary/5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-semibold text-text-primary flex items-center gap-2">
                <Lock className="w-4 h-4 text-primary" />
                SMS Channel Locked On Current Plan
              </p>
              <p className="text-sm text-text-secondary mt-1">
                You can run Facebook and Instagram campaigns now. Upgrade to Scale to unlock SMS campaigns.
              </p>
            </div>
            <button
              onClick={() => {
                void handleUpgrade();
              }}
              disabled={upgradeMutation.isPending}
              className="btn btn-accent whitespace-nowrap"
              type="button"
            >
              {upgradeMutation.isPending ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Upgrading...
                </span>
              ) : (
                `Upgrade to Scale - $${PLAN_PRICES.scale}/mo`
              )}
            </button>
          </div>
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard label="Total Campaigns" value={stats.total} />
          <StatCard label="Draft + Scheduled" value={stats.draft + stats.scheduled} />
          <StatCard label="Sending" value={stats.sending} />
          <StatCard label="Delivered" value={stats.totalDelivered} />
        </div>
      )}

      <div className="card">
        <h2 className="heading-3 mb-4">All Campaigns</h2>

        {campaigns.length === 0 ? (
          <div className="text-center py-12 bg-surface-light rounded-lg">
            <Megaphone className="w-12 h-12 text-text-muted mx-auto mb-4" />
            <h4 className="text-text-primary font-medium mb-2">No campaigns yet</h4>
            <p className="text-text-muted text-sm max-w-md mx-auto mb-4">
              Create your first campaign to reach customers across social and ({subscriptionPlan === "scale" ? "SMS + " : ""}social).
            </p>
            <Link href="/campaigns/create" className="btn btn-primary">
              <Plus className="w-4 h-4 mr-2" />
              Create Campaign
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">Campaign</th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">Channels</th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">Status</th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">Recipients</th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">Delivered</th>
                  <th className="text-left py-3 px-4 text-text-secondary font-medium">Created</th>
                  <th className="text-right py-3 px-4 text-text-secondary font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((campaign) => {
                  const canSend = ["draft", "scheduled"].includes(campaign.status);
                  const isDeleting = deletingCampaign === campaign.id;
                  const isSending = sendingCampaign === campaign.id;

                  return (
                    <tr key={campaign.id} className="border-b border-border/50 last:border-0">
                      <td className="py-3 px-4">
                        <div>
                          <p className="text-text-primary font-medium">{campaign.name}</p>
                          {campaign.description && (
                            <p className="text-xs text-text-muted mt-1">{campaign.description}</p>
                          )}
                          {campaign.campaign_kind === "offer" && (
                            <span className="text-xs bg-primary/15 text-primary px-2 py-0.5 rounded mt-1 inline-block">
                              Offer Campaign
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {(campaign.channel_targets || []).map((channel) => (
                            <span
                              key={channel}
                              className={cn(
                                "text-xs px-2 py-0.5 rounded",
                                channel === "sms"
                                  ? "bg-blue-500/15 text-blue-300"
                                  : "bg-surface-light text-text-secondary"
                              )}
                            >
                              {channel}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={campaign.status} />
                        {campaign.scheduled_at && campaign.status === "scheduled" && (
                          <p className="text-xs text-text-muted mt-1">
                            {formatDateTime(campaign.scheduled_at, restaurantTimeZone)}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-text-primary">{campaign.total_recipients}</td>
                      <td className="py-3 px-4 text-text-primary">
                        {campaign.delivered_count}/{campaign.sent_count}
                      </td>
                      <td className="py-3 px-4 text-text-muted text-sm">{formatDate(campaign.created_at, restaurantTimeZone)}</td>
                      <td className="py-3 px-4">
                        <div className="flex justify-end gap-2">
                          <Link href={`/campaigns/${campaign.id}`} className="btn btn-secondary px-3 py-1.5 text-sm">
                            <Eye className="w-4 h-4" />
                          </Link>
                          {canSend && (
                            <button
                              onClick={() => {
                                void handleSendCampaign(campaign.id);
                              }}
                              disabled={isSending}
                              className="btn btn-primary px-3 py-1.5 text-sm"
                              type="button"
                            >
                              {isSending ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Play className="w-4 h-4" />
                              )}
                            </button>
                          )}
                          {campaign.status !== "sending" && (
                            <button
                              onClick={() => {
                                void handleDeleteCampaign(campaign.id);
                              }}
                              className="btn btn-secondary px-3 py-1.5 text-sm text-red-400"
                              type="button"
                              disabled={isDeleting}
                            >
                              {isDeleting ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Trash2 className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card bg-surface-light">
        <h3 className="text-sm font-semibold text-text-primary mb-2 flex items-center gap-2">
          <Send className="w-4 h-4 text-primary" />
          Dispatch Model
        </h3>
        <p className="text-sm text-text-muted">
          Manual and scheduled sends are queued for async delivery execution. Status and delivery metrics update from
          per-recipient channel delivery records.
        </p>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="card">
      <p className="text-sm text-text-muted">{label}</p>
      <p className="text-3xl font-bold text-primary mt-1">{value}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: "bg-surface-light text-text-secondary",
    scheduled: "bg-yellow-500/15 text-yellow-300",
    sending: "bg-blue-500/15 text-blue-300",
    completed: "bg-green-500/15 text-green-300",
    completed_partial: "bg-orange-500/15 text-orange-300",
    failed: "bg-red-500/15 text-red-300",
    paused: "bg-surface-light text-text-secondary",
    cancelled: "bg-surface-light text-text-secondary",
  };

  return (
    <span className={cn("px-2 py-1 rounded text-xs font-medium", styles[status] || styles.draft)}>
      {status.replace(/_/g, " ")}
    </span>
  );
}
