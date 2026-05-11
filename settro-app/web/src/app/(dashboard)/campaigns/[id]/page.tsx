"use client";

import {
  useCallback,
  useEffect,
  useState,
  use,
  type ComponentType,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Users,
  Send,
  CheckCircle,
  XCircle,
  Clock,
  Loader2,
  Play,
  Trash2,
  MessageSquare,
} from "lucide-react";
import { cn, formatDate, formatDateTime, formatPhoneNumber } from "@/lib/utils";
import { useRestaurantTimeZone } from "@/components/RestaurantTimeZoneProvider";

interface Campaign {
  id: string;
  name: string;
  description: string | null;
  status: string;
  message_template: string;
  campaign_kind: "broadcast" | "offer";
  audience_segment: string;
  channel_targets: Array<"sms" | "facebook" | "instagram">;
  scheduled_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  total_recipients: number;
  sent_count: number;
  delivered_count: number;
  failed_count: number;
  created_at: string;
}

interface Recipient {
  id: string;
  channel: "sms" | "facebook" | "instagram";
  status: string;
  sent_at: string | null;
  delivered_at: string | null;
  failed_at: string | null;
  error_message: string | null;
  contact: {
    id: string;
    name: string | null;
    phone_e164: string | null;
    facebook_user_id: string | null;
    instagram_user_id: string | null;
  } | null;
}

interface Offer {
  id: string;
  title: string;
  reward_type: string;
  reward_value: string;
  cta_keyword: string;
}

export default function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const restaurantTimeZone = useRestaurantTimeZone();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchCampaign = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/campaigns/${id}`);
      if (!response.ok) {
        setCampaign(null);
        setRecipients([]);
        setOffer(null);
        return;
      }

      const data = await response.json();
      setCampaign(data.campaign || null);
      setRecipients(data.recipients || []);
      setOffer(data.offer || null);
    } catch (error) {
      console.error("Error fetching campaign:", error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void fetchCampaign();
  }, [fetchCampaign]);

  const handleSend = async () => {
    if (!confirm("Queue this campaign for send now?")) return;

    setSending(true);
    try {
      const response = await fetch(`/api/campaigns/${id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allow_partial_channels: false }),
      });

      const data = await response.json();
      if (!response.ok) {
        alert(data.error || "Failed to queue campaign send");
        return;
      }

      alert("Campaign queued for dispatch.");
      await fetchCampaign();
    } catch (error) {
      console.error("Error sending campaign:", error);
      alert("Failed to queue campaign send");
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Delete this campaign?")) return;

    setDeleting(true);
    try {
      const response = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json();
        alert(data.error || "Failed to delete campaign");
        return;
      }
      window.location.href = "/campaigns";
    } catch (error) {
      console.error("Error deleting campaign:", error);
      alert("Failed to delete campaign");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return null;
  }

  if (!campaign) {
    return (
      <div className="text-center py-12">
        <p className="text-text-muted">Campaign not found</p>
        <Link href="/campaigns" className="btn btn-primary mt-4">
          Back to Campaigns
        </Link>
      </div>
    );
  }

  const canSend = ["draft", "scheduled"].includes(campaign.status);
  const deliveryRate =
    campaign.sent_count > 0
      ? Math.round((campaign.delivered_count / campaign.sent_count) * 100)
      : 0;

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <Link href="/campaigns" className="p-2 hover:bg-surface-light rounded-lg transition-colors">
            <ArrowLeft className="w-5 h-5 text-text-muted" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-text-primary">{campaign.name}</h1>
              <StatusBadge status={campaign.status} />
            </div>
            {campaign.description && <p className="text-text-secondary mt-1">{campaign.description}</p>}
            <div className="mt-2 flex gap-1 flex-wrap">
              {campaign.channel_targets.map((channel) => (
                <span key={channel} className="text-xs bg-surface-light text-text-secondary px-2 py-0.5 rounded">
                  {channel}
                </span>
              ))}
              {campaign.campaign_kind === "offer" && (
                <span className="text-xs bg-primary/15 text-primary px-2 py-0.5 rounded">offer</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canSend && (
            <button onClick={handleSend} disabled={sending} className="btn btn-primary">
              {sending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Play className="w-4 h-4 mr-2" />}
              Send Now
            </button>
          )}
          {campaign.status !== "sending" && (
            <button onClick={handleDelete} disabled={deleting} className="btn btn-secondary text-red-400">
              {deleting ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : (
                <Trash2 className="w-4 h-4 mr-2" />
              )}
              Delete
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <MetricCard label="Recipients" value={campaign.total_recipients} icon={Users} />
        <MetricCard label="Sent" value={campaign.sent_count} icon={Send} />
        <MetricCard label="Delivered" value={campaign.delivered_count} icon={CheckCircle} />
        <MetricCard label="Delivery Rate" value={`${deliveryRate}%`} icon={Clock} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card">
            <h2 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              Message
            </h2>
            <div className="bg-surface-light rounded-lg p-4">
              <p className="text-text-primary whitespace-pre-wrap">{campaign.message_template}</p>
            </div>
            <p className="text-xs text-text-muted mt-2">
              {campaign.message_template.length} chars ({Math.ceil(campaign.message_template.length / 160)} SMS segments)
            </p>
          </div>

          {offer && (
            <div className="card">
              <h2 className="text-lg font-semibold text-text-primary mb-3">Offer</h2>
              <div className="space-y-2 text-sm text-text-secondary">
                <p>
                  <span className="text-text-muted">Title:</span> {offer.title}
                </p>
                <p>
                  <span className="text-text-muted">Reward:</span> {offer.reward_type} ({offer.reward_value})
                </p>
                <p>
                  <span className="text-text-muted">CTA:</span> {offer.cta_keyword}
                </p>
              </div>
            </div>
          )}

          <div className="card">
            <h2 className="text-lg font-semibold text-text-primary mb-4">Deliveries</h2>

            {recipients.length === 0 ? (
              <div className="text-center py-8 bg-surface-light rounded-lg">
                <Users className="w-8 h-8 text-text-muted mx-auto mb-2" />
                <p className="text-text-muted">
                  {canSend ? "Deliveries populate once queued." : "No delivery rows found."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-3 px-4 text-text-secondary font-medium">Contact</th>
                      <th className="text-left py-3 px-4 text-text-secondary font-medium">Channel</th>
                      <th className="text-left py-3 px-4 text-text-secondary font-medium">Status</th>
                      <th className="text-left py-3 px-4 text-text-secondary font-medium">Sent</th>
                      <th className="text-left py-3 px-4 text-text-secondary font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recipients.map((recipient) => (
                      <tr key={recipient.id} className="border-b border-border/50 last:border-0">
                        <td className="py-3 px-4">
                          <div>
                            <p className="text-text-primary font-medium">{recipient.contact?.name || "Unknown"}</p>
                            <p className="text-sm text-text-muted">
                              {recipient.channel === "sms"
                                ? recipient.contact?.phone_e164
                                  ? formatPhoneNumber(recipient.contact.phone_e164)
                                  : "-"
                                : recipient.channel === "facebook"
                                  ? recipient.contact?.facebook_user_id || "-"
                                  : recipient.contact?.instagram_user_id || "-"}
                            </p>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-text-secondary text-sm">{recipient.channel}</td>
                        <td className="py-3 px-4">
                          <RecipientStatusBadge status={recipient.status} />
                        </td>
                        <td className="py-3 px-4 text-text-muted text-sm">
                          {recipient.sent_at ? formatDateTime(recipient.sent_at, restaurantTimeZone) : "-"}
                        </td>
                        <td className="py-3 px-4">
                          {recipient.error_message ? (
                            <span className="text-sm text-red-400">{recipient.error_message}</span>
                          ) : (
                            <span className="text-sm text-text-muted">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="card">
            <h3 className="text-lg font-semibold text-text-primary mb-4">Campaign Info</h3>
            <div className="space-y-3 text-sm">
              <InfoRow label="Status" value={<StatusBadge status={campaign.status} />} />
              <InfoRow label="Audience" value={formatSegmentName(campaign.audience_segment)} />
              <InfoRow label="Created" value={formatDate(campaign.created_at, restaurantTimeZone)} />
              {campaign.scheduled_at && <InfoRow label="Scheduled" value={formatDateTime(campaign.scheduled_at, restaurantTimeZone)} />}
              {campaign.started_at && <InfoRow label="Started" value={formatDateTime(campaign.started_at, restaurantTimeZone)} />}
              {campaign.completed_at && <InfoRow label="Completed" value={formatDateTime(campaign.completed_at, restaurantTimeZone)} />}
            </div>
          </div>

          {(campaign.status === "completed" || campaign.status === "completed_partial" || campaign.status === "failed") && (
            <div className="card">
              <h3 className="text-lg font-semibold text-text-primary mb-4">Results</h3>
              <div className="space-y-3 text-sm">
                <ResultRow label="Total" value={campaign.total_recipients} />
                <ResultRow label="Delivered" value={campaign.delivered_count} success />
                <ResultRow label="Failed" value={campaign.failed_count} error />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number | string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <div className="card">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-text-muted text-sm">{label}</p>
          <p className="text-3xl font-bold text-primary mt-1">{value}</p>
        </div>
        <div className="p-2 rounded-lg bg-surface-light text-primary">
          <Icon className="w-5 h-5" />
        </div>
      </div>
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

function RecipientStatusBadge({ status }: { status: string }) {
  if (status === "delivered") {
    return (
      <span className="flex items-center gap-1 text-green-400 text-sm">
        <CheckCircle className="w-4 h-4" />
        Delivered
      </span>
    );
  }

  if (status === "failed" || status === "blocked") {
    return (
      <span className="flex items-center gap-1 text-red-400 text-sm">
        <XCircle className="w-4 h-4" />
        {status}
      </span>
    );
  }

  if (status === "pending") {
    return (
      <span className="flex items-center gap-1 text-yellow-300 text-sm">
        <Clock className="w-4 h-4" />
        Pending
      </span>
    );
  }

  return <span className="text-text-muted text-sm">{status}</span>;
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-text-muted">{label}</span>
      <span className="text-text-primary">{value}</span>
    </div>
  );
}

function ResultRow({
  label,
  value,
  success,
  error,
}: {
  label: string;
  value: number;
  success?: boolean;
  error?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-text-muted">{label}</span>
      <span
        className={cn(
          "font-medium",
          success ? "text-green-400" : error ? "text-red-400" : "text-text-primary"
        )}
      >
        {value}
      </span>
    </div>
  );
}

function formatSegmentName(segment: string): string {
  return segment
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
