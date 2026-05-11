"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Users,
  MessageSquare,
  Clock,
  Send,
  Loader2,
  AlertCircle,
  Lock,
  Gift,
} from "lucide-react";
import { cn, PLAN_PRICES } from "@/lib/utils";
import type { CampaignChannel } from "@/lib/campaigns";
import { AppSelect } from "@/components/ui/app-select";

interface AudiencePreview {
  count: number;
  by_channel: Record<string, number>;
  preview: Array<{ id: string; name: string; primaryIdentity: string }>;
  segment_description: string;
}

interface Entitlements {
  plan: string | null;
  allowed_channels: CampaignChannel[];
  locked_channels: CampaignChannel[];
  sms_allowed: boolean;
}

const AUDIENCE_SEGMENTS = [
  { value: "all_customers", label: "All Customers" },
  { value: "repeat_customers", label: "Repeat Customers" },
  { value: "inactive_customers", label: "Inactive Customers" },
  { value: "high_value", label: "High Value" },
  { value: "new_customers", label: "New Customers" },
];

const CHANNELS: Array<{ value: CampaignChannel; label: string }> = [
  { value: "sms", label: "SMS" },
  { value: "facebook", label: "Facebook DM" },
  { value: "instagram", label: "Instagram DM" },
];

export default function CreateCampaignPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [messageTemplate, setMessageTemplate] = useState("");
  const [audienceSegment, setAudienceSegment] = useState("all_customers");
  const [channels, setChannels] = useState<CampaignChannel[]>(["facebook", "instagram"]);
  const [campaignKind, setCampaignKind] = useState<"broadcast" | "offer">("broadcast");
  const [isPromotional, setIsPromotional] = useState(true);
  const [studioProjectId, setStudioProjectId] = useState("");
  const [offerTitle, setOfferTitle] = useState("Free drink on us");
  const [offerRewardType, setOfferRewardType] = useState<
    "free_item" | "percent_off" | "amount_off" | "free_drink"
  >("free_drink");
  const [offerRewardValue, setOfferRewardValue] = useState("1 drink");
  const [offerKeyword, setOfferKeyword] = useState("SETTROOFFER");
  const [offerExpiresAt, setOfferExpiresAt] = useState("");

  const [scheduleType, setScheduleType] = useState<"now" | "scheduled">("now");
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");

  const [audiencePreview, setAudiencePreview] = useState<AudiencePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);

  const fetchEntitlements = useCallback(async () => {
    try {
      const response = await fetch("/api/campaigns/entitlements");
      if (!response.ok) return;
      const data = await response.json();
      setEntitlements(data);

      const allowed = Array.isArray(data.allowed_channels)
        ? (data.allowed_channels as CampaignChannel[])
        : (["facebook", "instagram"] as CampaignChannel[]);

      setChannels((prev) => {
        const filtered = prev.filter((channel) => allowed.includes(channel));
        if (filtered.length > 0) return filtered;
        if (allowed.includes("sms")) return ["sms"];
        return allowed.length ? allowed : ["facebook", "instagram"];
      });
    } catch {
      // leave defaults
    }
  }, []);

  const fetchAudiencePreview = useCallback(async () => {
    setLoadingPreview(true);
    try {
      const response = await fetch("/api/campaigns/audience", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audience_segment: audienceSegment,
          channel_targets: channels,
          is_promotional: isPromotional,
        }),
      });

      if (!response.ok) {
        setAudiencePreview(null);
        return;
      }

      const data = await response.json();
      setAudiencePreview(data);
    } catch {
      setAudiencePreview(null);
    } finally {
      setLoadingPreview(false);
    }
  }, [audienceSegment, channels, isPromotional]);

  useEffect(() => {
    void fetchEntitlements();
  }, [fetchEntitlements]);

  useEffect(() => {
    if (channels.length > 0) {
      void fetchAudiencePreview();
    }
  }, [channels, fetchAudiencePreview]);

  const handleUpgrade = async () => {
    setUpgrading(true);
    try {
      const response = await fetch("/api/billing/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPlan: "scale" }),
      });
      const data = await response.json();
      if (!response.ok) {
        alert(data.error || "Failed to upgrade");
        return;
      }
      await fetchEntitlements();
    } catch {
      alert("Failed to upgrade");
    } finally {
      setUpgrading(false);
    }
  };

  const toggleChannel = (channel: CampaignChannel) => {
    setChannels((prev) => {
      if (prev.includes(channel)) {
        const next = prev.filter((item) => item !== channel);
        return next.length ? next : prev;
      }
      return [...prev, channel];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (!name.trim()) throw new Error("Campaign name is required");
      if (!messageTemplate.trim()) throw new Error("Message is required");
      if (!channels.length) throw new Error("Select at least one channel");
      if (messageTemplate.length > 1600) throw new Error("Message is too long (max 1600 characters)");

      let scheduledAt: string | null = null;
      if (scheduleType === "scheduled") {
        if (!scheduledDate || !scheduledTime) {
          throw new Error("Please select a date and time for scheduling");
        }
        scheduledAt = new Date(`${scheduledDate}T${scheduledTime}`).toISOString();
      }

      const payload: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim() || null,
        message_template: messageTemplate.trim(),
        audience_segment: audienceSegment,
        channel_targets: channels,
        campaign_kind: campaignKind,
        is_promotional: isPromotional,
        studio_project_id: studioProjectId.trim() || null,
        scheduled_at: scheduledAt,
      };

      if (campaignKind === "offer") {
        payload.offer = {
          title: offerTitle,
          reward_type: offerRewardType,
          reward_value: offerRewardValue,
          cta_keyword: offerKeyword,
          expires_at: offerExpiresAt || null,
        };
      }

      const response = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to create campaign");
      }

      router.push(`/campaigns/${data.campaign.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const characterCount = messageTemplate.length;
  const smsSegments = Math.ceil(characterCount / 160) || 1;
  const smsAllowed = entitlements?.sms_allowed === true;

  const submitLabel = useMemo(() => {
    if (loading) return "Creating...";
    if (scheduleType === "scheduled") return "Create Scheduled Campaign";
    return "Create Campaign";
  }, [loading, scheduleType]);

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <Link href="/campaigns" className="p-2 hover:bg-surface-light rounded-lg transition-colors">
          <ArrowLeft className="w-5 h-5 text-text-muted" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Create Campaign</h1>
          <p className="text-text-secondary mt-1">Configure channels, audience, content, and offer behavior.</p>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
          <p className="text-red-400">{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="card space-y-4">
              <h2 className="text-lg font-semibold text-text-primary">Campaign Details</h2>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">Campaign Name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input"
                  placeholder="Weekend Promo"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">Description</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="input"
                  placeholder="Internal notes"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Campaign Type</label>
                  <AppSelect
                    value={campaignKind}
                    onValueChange={(value) =>
                      setCampaignKind(value as "broadcast" | "offer")
                    }
                    options={[
                      { value: "broadcast", label: "Broadcast" },
                      {
                        value: "offer",
                        label: "Offer (e.g. free drink on us)",
                      },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Promotional</label>
                  <AppSelect
                    value={isPromotional ? "yes" : "no"}
                    onValueChange={(value) => setIsPromotional(value === "yes")}
                    options={[
                      { value: "yes", label: "Yes" },
                      { value: "no", label: "No" },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">Studio Project Link (Optional)</label>
                <input
                  value={studioProjectId}
                  onChange={(e) => setStudioProjectId(e.target.value)}
                  className="input"
                  placeholder="Studio project UUID"
                />
              </div>
            </div>

            {campaignKind === "offer" && (
              <div className="card space-y-4">
                <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
                  <Gift className="w-5 h-5" />
                  Offer Configuration
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">Offer Title *</label>
                    <input value={offerTitle} onChange={(e) => setOfferTitle(e.target.value)} className="input" required />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">Reward Type *</label>
                    <AppSelect
                      value={offerRewardType}
                      onValueChange={(value) =>
                        setOfferRewardType(
                          value as
                            | "free_item"
                            | "percent_off"
                            | "amount_off"
                            | "free_drink"
                        )
                      }
                      options={[
                        { value: "free_drink", label: "Free Drink" },
                        { value: "free_item", label: "Free Item" },
                        { value: "percent_off", label: "Percent Off" },
                        { value: "amount_off", label: "Amount Off" },
                      ]}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">Reward Value *</label>
                    <input value={offerRewardValue} onChange={(e) => setOfferRewardValue(e.target.value)} className="input" required />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">CTA Keyword</label>
                    <input value={offerKeyword} onChange={(e) => setOfferKeyword(e.target.value)} className="input" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Offer Expiration (Optional)</label>
                  <input
                    type="datetime-local"
                    value={offerExpiresAt}
                    onChange={(e) => setOfferExpiresAt(e.target.value)}
                    className="input"
                  />
                </div>
              </div>
            )}

            <div className="card space-y-4">
              <h2 className="text-lg font-semibold text-text-primary">Channel Targets</h2>
              <div className="space-y-3">
                {CHANNELS.map((channel) => {
                  const locked =
                    entitlements?.locked_channels?.includes(channel.value) ||
                    (channel.value === "sms" && !smsAllowed);

                  return (
                    <label
                      key={channel.value}
                      className={cn(
                        "flex items-center justify-between rounded-lg border px-4 py-3",
                        channels.includes(channel.value) ? "border-primary bg-primary/5" : "border-border"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={channels.includes(channel.value)}
                          onChange={() => toggleChannel(channel.value)}
                          disabled={locked}
                        />
                        <span className="text-text-primary font-medium">{channel.label}</span>
                      </div>
                      {locked && (
                        <span className="text-xs text-primary flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          Scale only
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>

              {!smsAllowed && (
                <div className="rounded-lg bg-primary/10 border border-primary/20 p-3 flex items-center justify-between gap-3">
                  <p className="text-sm text-text-secondary">Upgrade to Scale to unlock SMS channel.</p>
                  <button type="button" onClick={handleUpgrade} disabled={upgrading} className="btn btn-accent">
                    {upgrading ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Upgrading...
                      </span>
                    ) : (
                      `Upgrade - $${PLAN_PRICES.scale}/mo`
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="card">
              <h2 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
                <MessageSquare className="w-5 h-5" />
                Message
              </h2>
              <textarea
                value={messageTemplate}
                onChange={(e) => setMessageTemplate(e.target.value)}
                className="input min-h-[120px] resize-y"
                placeholder="Hi {name}! Great news from {restaurant}..."
                required
              />
              <div className="flex items-center justify-between mt-2">
                <p className="text-xs text-text-muted">Use {'{name}'} and {'{restaurant}'} placeholders.</p>
                <p className={cn("text-xs", characterCount > 1600 ? "text-red-400" : "text-text-muted")}>
                  {characterCount}/1600 ({smsSegments} SMS segment{smsSegments > 1 ? "s" : ""})
                </p>
              </div>
            </div>

            <div className="card">
              <h2 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
                <Users className="w-5 h-5" />
                Target Audience
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {AUDIENCE_SEGMENTS.map((segment) => (
                  <label
                    key={segment.value}
                    className={cn(
                      "border rounded-lg p-3 cursor-pointer",
                      audienceSegment === segment.value ? "border-primary bg-primary/5" : "border-border"
                    )}
                  >
                    <input
                      type="radio"
                      name="audience"
                      value={segment.value}
                      checked={audienceSegment === segment.value}
                      onChange={(e) => setAudienceSegment(e.target.value)}
                    />
                    <span className="ml-2 text-text-primary">{segment.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="card">
              <h2 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
                <Clock className="w-5 h-5" />
                Scheduling
              </h2>

              <div className="space-y-3">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={scheduleType === "now"}
                    onChange={() => setScheduleType("now")}
                  />
                  <span className="text-text-primary">Save as Draft</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={scheduleType === "scheduled"}
                    onChange={() => setScheduleType("scheduled")}
                  />
                  <span className="text-text-primary">Schedule for Later</span>
                </label>
              </div>

              {scheduleType === "scheduled" && (
                <div className="grid grid-cols-2 gap-3 mt-4">
                  <input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="input" />
                  <input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} className="input" />
                </div>
              )}
            </div>
          </div>

          <div className="space-y-6">
            <div className="card">
              <h3 className="text-lg font-semibold text-text-primary mb-4">Audience Preview</h3>
              {loadingPreview ? (
                <div className="flex items-center gap-2 text-text-muted">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading audience...
                </div>
              ) : (
                <>
                  <p className="text-sm text-text-muted">Recipients</p>
                  <p className="text-3xl font-bold text-primary mt-1">{audiencePreview?.count || 0}</p>
                  <div className="mt-3 space-y-1 text-xs text-text-muted">
                    <p>SMS: {audiencePreview?.by_channel?.sms || 0}</p>
                    <p>Facebook: {audiencePreview?.by_channel?.facebook || 0}</p>
                    <p>Instagram: {audiencePreview?.by_channel?.instagram || 0}</p>
                  </div>
                  <p className="text-xs text-text-muted mt-3">{audiencePreview?.segment_description || "-"}</p>
                </>
              )}
            </div>

            <div className="card">
              <h3 className="text-lg font-semibold text-text-primary mb-4">Campaign Summary</h3>
              <div className="space-y-2 text-sm">
                <p className="text-text-secondary">
                  <span className="text-text-muted">Type:</span> {campaignKind}
                </p>
                <p className="text-text-secondary">
                  <span className="text-text-muted">Channels:</span> {channels.join(", ")}
                </p>
                <p className="text-text-secondary">
                  <span className="text-text-muted">Recipients:</span> {audiencePreview?.count || 0}
                </p>
              </div>

              <button
                type="submit"
                disabled={loading || !name.trim() || !messageTemplate.trim() || channels.length === 0}
                className="btn btn-primary w-full mt-6"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Send className="w-4 h-4" />
                    {submitLabel}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
