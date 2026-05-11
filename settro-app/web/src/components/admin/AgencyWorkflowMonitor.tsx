"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, CircleDashed, Loader2, RefreshCw, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { AppSelect } from "@/components/ui/app-select";

type StepStatus = "complete" | "active" | "blocked" | "failed" | "pending";

interface RestaurantAgencyState {
  id: string;
  name: string;
  a2p_status: string | null;
  twilio_number_status: string | null;
  agency_setup_status: string | null;
  agency_last_error: string | null;
  agency_last_error_at: string | null;
  a2p_marketing_enabled: boolean | null;
  a2p_brand_type: string | null;
  a2p_compliance_snapshot: Record<string, unknown> | null;
  a2p_compliance_version: string | null;
  twilio_brand_sid: string | null;
  twilio_campaign_sid: string | null;
  twilio_messaging_service_sid: string | null;
  twilio_subaccount_sid: string | null;
  twilio_number: string | null;
  proposed_domain: string | null;
  proposed_domain_tld: string | null;
  proposed_domain_price_usd: number | null;
  domain_purchase_status: string | null;
  domain_order_id: string | null;
  domain_order_status: string | null;
  domain_selected_at: string | null;
  domain_purchased_at: string | null;
  vercel_project_id: string | null;
  vercel_project_name: string | null;
  vercel_deployment_id: string | null;
  vercel_deployment_url: string | null;
  vercel_domain_verified: boolean | null;
  domain_last_error: string | null;
  domain_last_error_at: string | null;
  custom_domain: string | null;
  updated_at: string | null;
}

interface WorkflowRun {
  id: string;
  workflow_key: string;
  status: string;
  current_step: string | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string | null;
}

interface OutboxItem {
  id: string;
  event_type: string;
  status: string;
  attempt_count: number;
  not_before: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string | null;
  processed_at: string | null;
}

interface WorkflowEvent {
  id: number;
  created_at: string;
  level: string;
  event: string;
  message: string | null;
  correlation_id: string | null;
  workflow_run_id: string | null;
  outbox_id: string | null;
  meta: Record<string, unknown> | null;
}

interface RenderDiagnostics {
  latest_event: WorkflowEvent | null;
  recent_events: WorkflowEvent[];
}

interface CampaignRow {
  id: string;
  intent: string;
  twilio_usa2p_sid: string | null;
  twilio_campaign_sid: string | null;
  twilio_campaign_status: string | null;
  payload_snapshot: Record<string, unknown> | null;
  last_error: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  updated_at: string | null;
}

interface AgencyMonitorPayload {
  server_time: string;
  events_table_available: boolean;
  restaurant: RestaurantAgencyState;
  latest_run: WorkflowRun | null;
  outbox: OutboxItem[];
  campaigns: CampaignRow[];
  events: WorkflowEvent[];
  render_diagnostics: RenderDiagnostics | null;
  events_error: string | null;
  latest_run_error?: string | null;
  outbox_error?: string | null;
  campaigns_error?: string | null;
}

interface AgencyWorkflowMonitorProps {
  restaurantId: string;
}

const PROCESS_STEPS = [
  { key: "queued", label: "Queue Claimed", detail: "Eligibility confirmed and workflow run started." },
  { key: "twilio_provisioning", label: "Twilio Provisioning", detail: "Subaccount, number purchase, and messaging service setup." },
  { key: "website_generation", label: "Website Generation", detail: "A2P-compliant website pages generated and stored." },
  { key: "domain_automation", label: "Domain + Hosting", detail: "Domain proposal/purchase and Vercel project deployment." },
  { key: "event_stream_configuration", label: "Event Streams", detail: "Twilio event sink and subscription registration." },
  { key: "a2p_submission", label: "A2P Submission", detail: "Trust Hub, brand registration, and campaign submission." },
  { key: "waiting_for_approval", label: "Carrier Review", detail: "Campaign pending third-party approval." },
  { key: "number_registration", label: "Number Registration", detail: "Number registration approved for campaign." },
  { key: "approved", label: "Active", detail: "A2P approved and number status is active." },
] as const;

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function getLevelBadge(level: string) {
  const normalized = String(level || "info").toLowerCase();
  const config: Record<string, string> = {
    debug: "badge-neutral",
    info: "badge-primary",
    event: "badge-primary",
    warn: "badge-warning",
    error: "badge-error",
  };
  return <span className={cn("badge badge-sm", config[normalized] || "badge-neutral")}>{normalized}</span>;
}

function statusRank(state: RestaurantAgencyState) {
  if (state.a2p_status === "approved" && state.twilio_number_status === "active") return 9;
  if (state.agency_setup_status === "waiting_for_number_registration") return 8;
  if (state.agency_setup_status === "waiting_for_approval") return 7;
  if (state.agency_setup_status === "waiting_for_data") return 6;
  if ((state.domain_purchase_status || "") !== "not_started") return 5;
  if (state.agency_setup_status === "website_generated") return 4;
  if (state.agency_setup_status === "number_provisioned") return 3;
  if (state.agency_setup_status === "queued") return 1;
  if (state.a2p_status === "submitted") return 7;
  if (state.a2p_status === "website_generated") return 4;
  if (state.a2p_status === "data_collected") return 5;
  return 0;
}

function deriveStepStatuses(payload: AgencyMonitorPayload | null) {
  const result: Record<string, StepStatus> = {};
  for (const step of PROCESS_STEPS) {
    result[step.key] = "pending";
  }
  if (!payload) return result;

  const rank = statusRank(payload.restaurant);
  const stepRankMap: Record<string, number> = {
    queued: 1,
    twilio_provisioning: 2,
    website_generation: 3,
    domain_automation: 4,
    event_stream_configuration: 5,
    a2p_submission: 6,
    waiting_for_approval: 7,
    number_registration: 8,
    approved: 9,
  };

  for (const step of PROCESS_STEPS) {
    if (rank > stepRankMap[step.key]) {
      result[step.key] = "complete";
    }
  }

  const run = payload.latest_run;
  if (run?.status === "running" && run.current_step && result[run.current_step] !== "complete") {
    result[run.current_step] = "active";
  }
  if (run?.status === "failed" && run.current_step) {
    result[run.current_step] = "failed";
  }

  if (payload.restaurant.agency_setup_status === "waiting_for_data") {
    result.a2p_submission = "blocked";
  }
  if (payload.restaurant.agency_setup_status === "waiting_for_approval") {
    result.waiting_for_approval = "active";
  }
  if (payload.restaurant.agency_setup_status === "waiting_for_number_registration") {
    result.number_registration = "active";
  }
  if (payload.restaurant.agency_setup_status === "approved" || (payload.restaurant.a2p_status === "approved" && payload.restaurant.twilio_number_status === "active")) {
    result.approved = "complete";
    result.number_registration = "complete";
    result.waiting_for_approval = "complete";
    result.a2p_submission = "complete";
    result.event_stream_configuration = "complete";
    result.twilio_provisioning = "complete";
    result.website_generation = "complete";
    result.queued = "complete";
  }
  if (payload.restaurant.agency_setup_status === "action_required" && run?.current_step) {
    result[run.current_step] = "failed";
  }
  if (payload.restaurant.domain_purchase_status === "action_required" || payload.restaurant.domain_purchase_status === "order_failed") {
    result.domain_automation = "failed";
  }
  if (payload.restaurant.domain_purchase_status === "purchase_pending") {
    result.domain_automation = "active";
  }
  if (payload.restaurant.domain_purchase_status === "ready_for_a2p" || payload.restaurant.domain_purchase_status === "domain_verified") {
    result.domain_automation = "complete";
  }

  return result;
}

function getStepVisual(stepStatus: StepStatus) {
  if (stepStatus === "complete") {
    return {
      icon: <CheckCircle2 className="w-4 h-4 text-green-500" />,
      chip: "badge-success",
      text: "Complete",
      card: "border-green-400/40 bg-green-500/5",
    };
  }
  if (stepStatus === "active") {
    return {
      icon: <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />,
      chip: "badge-primary",
      text: "Active",
      card: "border-blue-400/40 bg-blue-500/5",
    };
  }
  if (stepStatus === "blocked") {
    return {
      icon: <AlertCircle className="w-4 h-4 text-amber-400" />,
      chip: "badge-warning",
      text: "Blocked",
      card: "border-amber-400/40 bg-amber-500/5",
    };
  }
  if (stepStatus === "failed") {
    return {
      icon: <XCircle className="w-4 h-4 text-red-500" />,
      chip: "badge-error",
      text: "Failed",
      card: "border-red-400/40 bg-red-500/5",
    };
  }
  return {
    icon: <CircleDashed className="w-4 h-4 text-text-muted" />,
    chip: "badge-neutral",
    text: "Pending",
    card: "border-border",
  };
}

export default function AgencyWorkflowMonitor({ restaurantId }: AgencyWorkflowMonitorProps) {
  const [data, setData] = useState<AgencyMonitorPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [levelFilter, setLevelFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedEventIds, setExpandedEventIds] = useState<Record<number, boolean>>({});

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurantId}/agency`, {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Failed to load workflow monitor");
      }
      setData(payload as AgencyMonitorPayload);
      setError(null);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : "Failed to load workflow monitor");
    } finally {
      setLoading(false);
      if (!silent) setRefreshing(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = window.setInterval(() => {
      fetchData(true);
    }, 4000);
    return () => window.clearInterval(interval);
  }, [autoRefresh, fetchData]);

  const stepStatuses = useMemo(() => deriveStepStatuses(data), [data]);
  const filteredEvents = useMemo(() => {
    const events = data?.events || [];
    return events.filter((event) => {
      const levelOk = levelFilter === "all" ? true : event.level.toLowerCase() === levelFilter;
      if (!levelOk) return false;
      if (!search.trim()) return true;
      const haystack = `${event.event} ${event.message || ""} ${JSON.stringify(event.meta || {})}`.toLowerCase();
      return haystack.includes(search.trim().toLowerCase());
    });
  }, [data?.events, levelFilter, search]);

  const outboxSummary = useMemo(() => {
    const rows = data?.outbox || [];
    const totals = { pending: 0, processing: 0, failed: 0, processed: 0 };
    for (const row of rows) {
      const status = String(row.status || "").toLowerCase();
      if (status in totals) totals[status as keyof typeof totals] += 1;
    }
    return totals;
  }, [data?.outbox]);

  const toggleExpanded = (eventId: number) => {
    setExpandedEventIds((prev) => ({ ...prev, [eventId]: !prev[eventId] }));
  };

  return (
    <div className="card p-4 space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Agency Live Monitor</h2>
          <p className="text-sm text-text-muted">
            Live workflow graph + event stream for this restaurant&apos;s automation lifecycle.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="label cursor-pointer gap-2">
            <span className="label-text text-xs">Auto Refresh</span>
            <input
              type="checkbox"
              className="toggle toggle-sm"
              checked={autoRefresh}
              onChange={(event) => setAutoRefresh(event.target.checked)}
            />
          </label>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={() => fetchData(false)}
            disabled={refreshing}
          >
            {refreshing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div className="alert alert-error text-sm">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-text-muted">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading monitor data...
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Latest Sync</p>
              <p className="text-sm font-medium">{formatDateTime(data.server_time)}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Latest Run</p>
              <p className="text-sm font-medium">{data.latest_run?.status || "none"}</p>
              <p className="text-xs text-text-muted">{data.latest_run?.current_step || "no active step"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Outbox Queue</p>
              <p className="text-sm font-medium">
                pending {outboxSummary.pending} | failed {outboxSummary.failed}
              </p>
              <p className="text-xs text-text-muted">processing {outboxSummary.processing} | processed {outboxSummary.processed}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Event Feed</p>
              <p className="text-sm font-medium">
                {data.events.length} entries
              </p>
              <p className="text-xs text-text-muted">
                {data.events_table_available ? "DB event log online" : "DB event log unavailable"}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Domain Automation</p>
              <p className="text-sm font-medium">{data.restaurant.domain_purchase_status || "not_started"}</p>
              <p className="text-xs text-text-muted break-all">
                {data.restaurant.custom_domain || data.restaurant.proposed_domain || "no domain yet"}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-border p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-text-primary">Campaign Intents</p>
              {(data.campaigns || []).length === 0 ? (
                <span className="badge badge-neutral badge-sm">none</span>
              ) : (
                data.campaigns.map((campaign) => {
                  const normalizedStatus = String(campaign.twilio_campaign_status || "not_started").toUpperCase();
                  const badgeClass =
                    normalizedStatus === "VERIFIED"
                      ? "badge-success"
                      : normalizedStatus === "FAILED"
                        ? "badge-error"
                        : normalizedStatus === "SUBMITTED" || normalizedStatus === "IN_REVIEW"
                          ? "badge-warning"
                          : "badge-neutral";
                  return (
                    <span key={campaign.id} className={cn("badge badge-sm", badgeClass)}>
                      {campaign.intent}: {normalizedStatus}
                    </span>
                  );
                })
              )}
            </div>
            <p className="text-xs text-text-muted">
              Compliance snapshot {data.restaurant.a2p_compliance_version || "—"} · hash{" "}
              {String((data.restaurant.a2p_compliance_snapshot || {})["hash"] || "—")}
            </p>
          </div>

          {data.render_diagnostics?.latest_event ? (
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-text-primary">Website Render Diagnostics</p>
                {getLevelBadge(data.render_diagnostics.latest_event.level)}
              </div>
              <p className="text-xs text-text-muted mt-1">
                {formatDateTime(data.render_diagnostics.latest_event.created_at)} · {data.render_diagnostics.latest_event.event}
              </p>
              {data.render_diagnostics.latest_event.message ? (
                <p className="text-sm text-text-primary mt-2">{data.render_diagnostics.latest_event.message}</p>
              ) : null}
            </div>
          ) : null}

          {data.latest_run_error || data.outbox_error || data.campaigns_error ? (
            <div className="alert alert-warning text-sm">
              <AlertCircle className="w-4 h-4" />
              <span>
                Partial monitor data unavailable.
                {data.latest_run_error ? ` latest_run: ${data.latest_run_error}.` : ""}
                {data.outbox_error ? ` outbox: ${data.outbox_error}.` : ""}
                {data.campaigns_error ? ` campaigns: ${data.campaigns_error}.` : ""}
              </span>
            </div>
          ) : null}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">Process Diagram</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {PROCESS_STEPS.map((step, index) => {
                const visual = getStepVisual(stepStatuses[step.key]);
                return (
                  <div key={step.key} className={cn("rounded-lg border p-3", visual.card)}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {visual.icon}
                        <p className="text-sm font-medium text-text-primary">
                          {index + 1}. {step.label}
                        </p>
                      </div>
                      <span className={cn("badge badge-sm", visual.chip)}>{visual.text}</span>
                    </div>
                    <p className="mt-2 text-xs text-text-muted">{step.detail}</p>
                  </div>
                );
              })}
            </div>
            {data.restaurant.agency_last_error ? (
              <div className="alert alert-error text-sm">
                <AlertCircle className="w-4 h-4" />
                <span>
                  Last workflow error ({formatDateTime(data.restaurant.agency_last_error_at)}): {data.restaurant.agency_last_error}
                </span>
              </div>
            ) : null}
            {data.restaurant.domain_last_error ? (
              <div className="alert alert-warning text-sm">
                <AlertCircle className="w-4 h-4" />
                <span>
                  Last domain error ({formatDateTime(data.restaurant.domain_last_error_at)}): {data.restaurant.domain_last_error}
                </span>
              </div>
            ) : null}
          </div>

          <div className="space-y-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <h3 className="text-sm font-semibold text-text-primary">Live Event Logs</h3>
              <div className="flex flex-col gap-2 sm:flex-row">
                <AppSelect
                  value={levelFilter}
                  onValueChange={setLevelFilter}
                  triggerClassName="h-9 min-w-[140px] rounded-lg px-3 py-2 text-sm"
                  options={[
                    { value: "all", label: "All Levels" },
                    { value: "event", label: "event" },
                    { value: "info", label: "info" },
                    { value: "warn", label: "warn" },
                    { value: "error", label: "error" },
                    { value: "debug", label: "debug" },
                  ]}
                />
                <input
                  className="input input-sm input-bordered"
                  placeholder="Search event or metadata"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </div>
            {!data.events_table_available ? (
              <div className="alert alert-warning text-sm">
                <AlertCircle className="w-4 h-4" />
                <span>{data.events_error || "agency_workflow_events table not available yet. Apply latest migration."}</span>
              </div>
            ) : null}
            <div className="max-h-[34rem] overflow-auto rounded-lg border border-border">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Level</th>
                    <th>Event</th>
                    <th>Message</th>
                    <th>Context</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEvents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center text-text-muted py-6">
                        No events match current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredEvents.map((event) => {
                      const expanded = Boolean(expandedEventIds[event.id]);
                      return (
                        <tr key={event.id} className="align-top">
                          <td className="whitespace-nowrap">{formatDateTime(event.created_at)}</td>
                          <td>{getLevelBadge(event.level)}</td>
                          <td className="font-mono text-xs">{event.event}</td>
                          <td className="text-xs">{event.message || "—"}</td>
                          <td className="text-xs">
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => toggleExpanded(event.id)}
                            >
                              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              Details
                            </button>
                            {expanded ? (
                              <pre className="mt-1 max-w-[24rem] overflow-auto rounded bg-surface-light p-2 text-[11px]">
                                {JSON.stringify(
                                  {
                                    correlation_id: event.correlation_id,
                                    workflow_run_id: event.workflow_run_id,
                                    outbox_id: event.outbox_id,
                                    meta: event.meta || {},
                                  },
                                  null,
                                  2
                                )}
                              </pre>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
