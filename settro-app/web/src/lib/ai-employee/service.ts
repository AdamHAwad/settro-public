import { createAdminClient } from "@/lib/supabase/admin";
import {
  getBusyHourPredictionsData,
  getCustomerFeedbackData,
  getDashboardData,
  getMissedCallRecoveryMetrics,
  getOrderSourcesData,
  getPopularItemsData,
  getSocialConnectionData,
  type BusyHourPredictionsData,
  type CustomerFeedbackData,
  type DashboardData,
  type MissedCallRecoveryMetrics,
  type PopularItemsData,
  type SocialConnectionData,
} from "@/lib/dashboard/query-loaders";
import type { TimeFrame } from "@/lib/dashboard/timeframe";
import {
  getAiEmployeeModelConfig,
} from "@/lib/ai-employee/config";
import {
  completeOpenRouterJson,
  completeOpenRouterText,
} from "@/lib/ai-employee/openrouter";
import type {
  AiEmployeeActionHistoryItem,
  AiEmployeeApprovalItem,
  AiEmployeeChatBootstrap,
  AiEmployeeChatResponse,
  AiEmployeeConsolePayload,
  AiEmployeeEvidenceItem,
  AiEmployeeObservation,
  AiEmployeePerformanceSignal,
  AiEmployeeRecommendationAction,
  AiEmployeeRecommendationItem,
  AiEmployeeRestaurantContext,
  AiEmployeeRunDetailPayload,
  AiEmployeeRunResult,
  AiEmployeeRunStatus,
  AiEmployeeRunSummary,
  AiEmployeeSignalBundle,
} from "@/lib/ai-employee/types";
import {
  AI_EMPLOYEE_ACTIVE_PLAYBOOK,
  AI_EMPLOYEE_ANALYSIS_TIMEFRAME,
  AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
} from "@/lib/ai-employee/types";

const ANALYSIS_TIMEFRAME = AI_EMPLOYEE_ANALYSIS_TIMEFRAME as TimeFrame;

const DEFAULT_GOAL_SUMMARY =
  "Review recent restaurant performance and recommend next operator actions.";

type RunRow = {
  id: string;
  trigger_source: string;
  run_type: string;
  status: AiEmployeeRunStatus;
  goal_summary: string | null;
  input_payload: Record<string, unknown> | null;
  output_summary: Record<string, unknown> | null;
  model_provider: string;
  model_name: string;
  request_id: string;
  started_at: string;
  completed_at: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
};

type RecommendationRow = {
  id: string;
  run_id: string;
  recommendation_type: string;
  title: string;
  reason: string;
  evidence: unknown;
  proposed_actions: unknown;
  status: AiEmployeeRecommendationItem["status"];
  created_at: string;
  acted_at: string | null;
};

type ApprovalRow = {
  id: string;
  source_run_id: string | null;
  approval_type: string;
  title: string;
  summary: string;
  status: AiEmployeeApprovalItem["status"];
  requested_channels: string[] | null;
  expires_at: string | null;
  acted_at: string | null;
};

type ActionLogRow = {
  id: string;
  run_id: string | null;
  entry_type: string;
  title: string;
  summary: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type MemoryNamespaceRow = {
  id: string;
  last_ingested_at: string | null;
  last_consolidated_at: string | null;
  last_queried_at: string | null;
};

type MemoryRow = {
  id: string;
  source_type: string;
  source_ref: string;
  source_run_id: string | null;
  summary: string;
  raw_payload: Record<string, unknown> | null;
  importance: number;
  created_at: string;
};

interface RestaurantSignalInputs {
  dashboard: DashboardData;
  social: SocialConnectionData;
  popular: PopularItemsData;
  feedback: CustomerFeedbackData;
  busyHours: BusyHourPredictionsData;
  missedCalls: MissedCallRecoveryMetrics;
  orderSources: Awaited<ReturnType<typeof getOrderSourcesData>>;
}

interface ChatInput {
  message: string;
  requestId: string;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toIsoNow(): string {
  return new Date().toISOString();
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  }).format(value);
}

function getRelativeRunState(run: AiEmployeeRunSummary | null): string {
  if (!run) {
    return "No analysis captured yet";
  }
  if (run.status === "running" || run.status === "queued") {
    return "Analysis running";
  }
  if (run.status === "failed") {
    return "Last analysis failed";
  }
  return "Analysis ready";
}

function mapRecommendationRow(
  row: RecommendationRow
): AiEmployeeRecommendationItem {
  const evidence = asArray<AiEmployeeEvidenceItem>(row.evidence);
  const actions = asArray<AiEmployeeRecommendationAction>(row.proposed_actions);
  const priorityScore = Number(
    evidence.find((item) => item.metric === "__priority_score")?.value || 0
  );

  return {
    id: row.id,
    run_id: row.run_id,
    recommendation_type: row.recommendation_type,
    title: row.title,
    reason: row.reason,
    status: row.status,
    priority_score: Number.isFinite(priorityScore) ? priorityScore : 0,
    created_at: row.created_at,
    acted_at: row.acted_at,
    why_prompt:
      String(
        asRecord(actions.find((item) => item.kind === "chat") || {}).href || ""
      ).trim() || `Why is "${row.title}" important right now?`,
    related_href:
      String(
        asRecord(actions.find((item) => item.kind === "link") || {}).href || ""
      ).trim() || null,
    evidence: evidence.filter((item) => item.metric !== "__priority_score"),
    proposed_actions: actions,
  };
}

function mapApprovalRow(row: ApprovalRow): AiEmployeeApprovalItem {
  return {
    id: row.id,
    source_run_id: row.source_run_id,
    approval_type: row.approval_type,
    title: row.title,
    summary: row.summary,
    status: row.status,
    requested_channels: row.requested_channels || [],
    expires_at: row.expires_at,
    acted_at: row.acted_at,
  };
}

function mapActionLogRow(row: ActionLogRow): AiEmployeeActionHistoryItem {
  return {
    id: row.id,
    run_id: row.run_id,
    entry_type: row.entry_type,
    title: row.title,
    summary: row.summary,
    metadata: row.metadata || {},
    created_at: row.created_at,
  };
}

function mapRunRow(
  row: RunRow,
  recommendations: AiEmployeeRecommendationItem[]
): AiEmployeeRunSummary {
  const consultedKnowledgeSources = asArray<string>(
    asRecord(row.input_payload).knowledge_sources
  );

  return {
    id: row.id,
    request_id: row.request_id,
    run_type: row.run_type,
    trigger_source: row.trigger_source,
    status: row.status,
    goal_summary: row.goal_summary,
    model_provider: row.model_provider,
    model_name: row.model_name,
    started_at: row.started_at,
    completed_at: row.completed_at,
    error_code: row.error_code,
    error_message: row.error_message,
    recommendation_count: recommendations.length,
    consulted_knowledge_sources: consultedKnowledgeSources,
  };
}

async function loadRestaurantSignals(
  context: AiEmployeeRestaurantContext
): Promise<RestaurantSignalInputs> {
  const restaurantId = context.restaurantId;
  const timeZone = context.restaurantTimeZone;

  const [
    dashboard,
    social,
    popular,
    feedback,
    busyHours,
    missedCalls,
    orderSources,
  ] = await Promise.all([
    getDashboardData(restaurantId, ANALYSIS_TIMEFRAME, timeZone),
    getSocialConnectionData(restaurantId),
    getPopularItemsData(restaurantId, ANALYSIS_TIMEFRAME),
    getCustomerFeedbackData(restaurantId, ANALYSIS_TIMEFRAME),
    getBusyHourPredictionsData(restaurantId, ANALYSIS_TIMEFRAME, timeZone),
    getMissedCallRecoveryMetrics(restaurantId, ANALYSIS_TIMEFRAME),
    getOrderSourcesData(restaurantId, ANALYSIS_TIMEFRAME),
  ]);

  return {
    dashboard,
    social,
    popular,
    feedback,
    busyHours,
    missedCalls,
    orderSources,
  };
}

function buildRecommendationActions(
  relatedHref: string | null,
  whyPrompt: string
): AiEmployeeRecommendationAction[] {
  const actions: AiEmployeeRecommendationAction[] = [
    {
      label: "Ask why",
      kind: "chat",
      href: whyPrompt,
    },
    {
      label: "Not now",
      kind: "dismiss",
    },
  ];

  if (relatedHref) {
    actions.unshift({
      label: "Open related surface",
      kind: "link",
      href: relatedHref,
    });
  }

  return actions;
}

function buildPerformanceSignals(
  context: AiEmployeeRestaurantContext,
  inputs: RestaurantSignalInputs
): AiEmployeePerformanceSignal[] {
  const topRevenueItem = inputs.popular.byRevenue[0] || null;
  const topSource =
    [...inputs.orderSources].sort((a, b) => b.percentage - a.percentage)[0] ||
    null;
  const channelReadyCount = [
    context.facebookConnected,
    context.instagramConnected,
  ].filter(Boolean).length;

  return [
    {
      id: "missed-call-recovery",
      label: "Missed-call recovery",
      value: `${inputs.missedCalls.convertedToOrders}/${inputs.missedCalls.totalMissedCalls} recovered`,
      detail: `${inputs.missedCalls.conversionRate}% conversion and ${formatCurrency(
        inputs.missedCalls.revenueRecovered
      )} recovered`,
      tone:
        inputs.missedCalls.totalMissedCalls > 0 &&
        inputs.missedCalls.conversionRate < 45
          ? "warning"
          : "positive",
      source_ref: "dashboard_signal_snapshot:missed_call_recovery",
    },
    {
      id: "top-item-momentum",
      label: "Top item momentum",
      value: topRevenueItem
        ? `${topRevenueItem.name}`
        : "No completed order item data",
      detail: topRevenueItem
        ? `${formatCurrency(topRevenueItem.revenue)} revenue, ${
            topRevenueItem.count
          } items sold`
        : "Run more completed orders through the dashboard to surface item trends.",
      tone: topRevenueItem ? "positive" : "neutral",
      source_ref: "dashboard_signal_snapshot:popular_items",
    },
    {
      id: "customer-sentiment",
      label: "Customer sentiment",
      value: `${inputs.feedback.stats.averageRating.toFixed(1)} avg`,
      detail: `${inputs.feedback.stats.totalFeedback} feedback entries in ${AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL.toLowerCase()}`,
      tone:
        inputs.feedback.stats.totalFeedback > 0 &&
        inputs.feedback.stats.averageRating < 4.3
          ? "warning"
          : "positive",
      source_ref: "dashboard_signal_snapshot:customer_feedback",
    },
    {
      id: "peak-demand-window",
      label: "Peak demand window",
      value:
        inputs.busyHours.busiestDay && inputs.busyHours.busiestHour
          ? `${inputs.busyHours.busiestDay.day} · ${inputs.busyHours.busiestHour.hour}`
          : "Not enough completed-order history",
      detail:
        inputs.busyHours.busiestDay && inputs.busyHours.busiestHour
          ? `${inputs.busyHours.busiestDay.orders} completed orders on the busiest day`
          : "Busy-hour projections will populate as more completed orders arrive.",
      tone:
        inputs.busyHours.busiestDay && inputs.busyHours.busiestHour
          ? "neutral"
          : "blocked",
      source_ref: "dashboard_signal_snapshot:busy_hours",
    },
    {
      id: "order-source-mix",
      label: "Order source mix",
      value: topSource ? `${topSource.source} ${topSource.percentage}%` : "No source mix yet",
      detail: topSource
        ? `${topSource.count} completed orders from the leading source`
        : "Order source breakdown will appear after completed orders sync.",
      tone:
        topSource && topSource.percentage >= 55 ? "warning" : "neutral",
      source_ref: "dashboard_signal_snapshot:order_sources",
    },
    {
      id: "channel-readiness",
      label: "Channel readiness",
      value:
        channelReadyCount === 2
          ? "Facebook + Instagram connected"
          : `${channelReadyCount}/2 social channels connected`,
      detail:
        channelReadyCount === 2
          ? "Both social inboxes are available for future AI Employee coverage."
          : "Finish social setup before expanding the operator console to more channels.",
      tone: channelReadyCount === 2 ? "positive" : "blocked",
      source_ref: "restaurant_settings:social_connections",
    },
  ];
}

function buildObservations(
  context: AiEmployeeRestaurantContext,
  inputs: RestaurantSignalInputs,
  memories: MemoryRow[]
): AiEmployeeObservation[] {
  const performanceSignals = buildPerformanceSignals(context, inputs);
  const observations: AiEmployeeObservation[] = [];
  const loweredDismissals = new Set(
    memories
      .filter((memory) => memory.source_type === "recommendation_dismissal")
      .map((memory) =>
        String(asRecord(memory.raw_payload).recommendation_type || "").trim()
      )
      .filter(Boolean)
  );

  const addObservation = (observation: AiEmployeeObservation) => {
    if (loweredDismissals.has(observation.recommendation_type)) {
      observation.priority_score = Math.max(0, observation.priority_score - 8);
      observation.reason = `${observation.reason} This theme was previously dismissed, so it is intentionally ranked lower unless the signal stays strong.`;
    }
    observations.push(observation);
  };

  if (inputs.missedCalls.totalMissedCalls > 0) {
    const recommendationType = "missed_call_recovery";
    const title =
      inputs.missedCalls.conversionRate < 45
        ? "Tighten missed-call recovery coverage"
        : "Scale the missed-call recovery playbook";
    const reason = `${inputs.missedCalls.totalMissedCalls} missed calls produced ${inputs.missedCalls.convertedToOrders} completed orders and ${formatCurrency(
      inputs.missedCalls.revenueRecovered
    )} recovered in ${AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL.toLowerCase()}.`;
    const priorityScore =
      92 - Math.min(40, inputs.missedCalls.conversionRate / 2);
    const whyPrompt =
      "Why is missed-call recovery the right place to focus next, and what evidence supports it?";

    addObservation({
      id: recommendationType,
      recommendation_type: recommendationType,
      title,
      reason,
      priority_score: Math.round(priorityScore),
      related_href: "/phone",
      why_prompt: whyPrompt,
      evidence: [
        {
          source_label: "Missed-call recovery",
          source_ref: "dashboard_signal_snapshot:missed_call_recovery",
          metric: "Missed calls",
          value: String(inputs.missedCalls.totalMissedCalls),
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
        {
          source_label: "Missed-call recovery",
          source_ref: "dashboard_signal_snapshot:missed_call_recovery",
          metric: "Recovered revenue",
          value: formatCurrency(inputs.missedCalls.revenueRecovered),
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
        {
          source_label: "Missed-call recovery",
          source_ref: "dashboard_signal_snapshot:missed_call_recovery",
          metric: "Conversion rate",
          value: `${inputs.missedCalls.conversionRate}%`,
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
      ],
      proposed_actions: buildRecommendationActions("/phone", whyPrompt),
    });
  }

  const topRevenueItem = inputs.popular.byRevenue[0] || null;
  if (topRevenueItem) {
    const recommendationType = "top_item_momentum";
    const trendCopy =
      topRevenueItem.trend === "up"
        ? `Demand is up ${topRevenueItem.trendPercent}% versus the previous period.`
        : "This item is already carrying the most revenue.";
    const whyPrompt = `Why is ${topRevenueItem.name} worth featuring right now?`;

    addObservation({
      id: recommendationType,
      recommendation_type: recommendationType,
      title: `Lean into ${topRevenueItem.name} while demand is strongest`,
      reason: `${topRevenueItem.name} leads current revenue at ${formatCurrency(
        topRevenueItem.revenue
      )} across ${topRevenueItem.count} sold items. ${trendCopy}`,
      priority_score:
        topRevenueItem.trend === "up"
          ? 78 + Math.min(12, topRevenueItem.trendPercent / 5)
          : 68,
      related_href: "/campaigns",
      why_prompt: whyPrompt,
      evidence: [
        {
          source_label: "Popular items",
          source_ref: "dashboard_signal_snapshot:popular_items",
          metric: "Item revenue",
          value: formatCurrency(topRevenueItem.revenue),
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
        {
          source_label: "Popular items",
          source_ref: "dashboard_signal_snapshot:popular_items",
          metric: "Items sold",
          value: String(topRevenueItem.count),
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
        {
          source_label: "Popular items",
          source_ref: "dashboard_signal_snapshot:popular_items",
          metric: "Trend",
          value:
            topRevenueItem.trend === "stable"
              ? "Stable"
              : `${topRevenueItem.trend} ${topRevenueItem.trendPercent}%`,
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
      ],
      proposed_actions: buildRecommendationActions("/campaigns", whyPrompt),
    });
  }

  if (inputs.feedback.stats.totalFeedback > 0) {
    const lowRatingExample = inputs.feedback.recentFeedback.find(
      (item) => item.rating <= 3 && item.comment
    );
    const recommendationType = "feedback_watch";
    const avgRating = Number(inputs.feedback.stats.averageRating.toFixed(1));
    const title =
      avgRating < 4.3
        ? "Close the loop on recent customer friction"
        : "Turn strong customer proof into operating guidance";
    const whyPrompt =
      "What did the recent feedback say, and why does it matter to the current plan?";

    addObservation({
      id: recommendationType,
      recommendation_type: recommendationType,
      title,
      reason:
        avgRating < 4.3
          ? `Average rating is ${avgRating} across ${inputs.feedback.stats.totalFeedback} feedback entries, which is below a strong operating target.`
          : `${inputs.feedback.stats.totalFeedback} recent feedback entries provide proof points that can sharpen messaging and service expectations.`,
      priority_score: avgRating < 4.3 ? 80 : 58,
      related_href: "/dashboard",
      why_prompt: whyPrompt,
      evidence: [
        {
          source_label: "Customer feedback",
          source_ref: "dashboard_signal_snapshot:customer_feedback",
          metric: "Average rating",
          value: `${avgRating}/5`,
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
        {
          source_label: "Customer feedback",
          source_ref: "dashboard_signal_snapshot:customer_feedback",
          metric: "Feedback count",
          value: String(inputs.feedback.stats.totalFeedback),
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
          note: lowRatingExample?.comment
            ? `Example: ${lowRatingExample.comment}`
            : null,
        },
      ],
      proposed_actions: buildRecommendationActions("/dashboard", whyPrompt),
    });
  }

  if (inputs.busyHours.busiestDay && inputs.busyHours.busiestHour) {
    const recommendationType = "busy_hour_preparation";
    const topPrediction = inputs.busyHours.predictions[0] || null;
    const whyPrompt =
      "Which demand window is the biggest operational pressure point right now?";

    addObservation({
      id: recommendationType,
      recommendation_type: recommendationType,
      title: `Prep for ${inputs.busyHours.busiestDay.day} ${inputs.busyHours.busiestHour.hour} demand peaks`,
      reason: `Completed-order history clusters around ${inputs.busyHours.busiestDay.day} and ${inputs.busyHours.busiestHour.hour}, so this is the best window to tighten staffing, menu availability, and response timing.`,
      priority_score: 56,
      related_href: "/dashboard",
      why_prompt: whyPrompt,
      evidence: [
        {
          source_label: "Busy-hour projections",
          source_ref: "dashboard_signal_snapshot:busy_hours",
          metric: "Busiest day",
          value: `${inputs.busyHours.busiestDay.day} (${inputs.busyHours.busiestDay.orders} orders)`,
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
        {
          source_label: "Busy-hour projections",
          source_ref: "dashboard_signal_snapshot:busy_hours",
          metric: "Busiest hour",
          value: inputs.busyHours.busiestHour.hour,
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
          note: topPrediction
            ? `Next prediction: ${topPrediction.dayName} ${topPrediction.predictedOrders} orders`
            : null,
        },
      ],
      proposed_actions: buildRecommendationActions("/dashboard", whyPrompt),
    });
  }

  const topSource =
    [...inputs.orderSources].sort((a, b) => b.percentage - a.percentage)[0] ||
    null;
  if (topSource && topSource.count > 0) {
    const recommendationType = "channel_mix";
    const whyPrompt =
      "What does the current order source mix say about channel concentration or opportunity?";

    addObservation({
      id: recommendationType,
      recommendation_type: recommendationType,
      title:
        topSource.percentage >= 55
          ? `Reduce dependence on ${topSource.source}`
          : `Double down on ${topSource.source} where demand already converts`,
      reason:
        topSource.percentage >= 55
          ? `${topSource.source} accounts for ${topSource.percentage}% of completed orders, which leaves the restaurant exposed if that source softens.`
          : `${topSource.source} already contributes ${topSource.percentage}% of completed orders and is the clearest channel to learn from before expanding elsewhere.`,
      priority_score: topSource.percentage >= 55 ? 64 : 52,
      related_href: "/dashboard",
      why_prompt: whyPrompt,
      evidence: [
        {
          source_label: "Order source mix",
          source_ref: "dashboard_signal_snapshot:order_sources",
          metric: "Top source share",
          value: `${topSource.source} ${topSource.percentage}%`,
          time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
          freshness_at: null,
        },
      ],
      proposed_actions: buildRecommendationActions("/dashboard", whyPrompt),
    });
  }

  const missingChannels = [
    !context.facebookConnected ? "Facebook" : null,
    !context.instagramConnected ? "Instagram" : null,
  ].filter(Boolean) as string[];

  if (missingChannels.length > 0) {
    const recommendationType = "channel_readiness";
    const whyPrompt =
      "Why is social channel setup blocking broader AI Employee coverage?";

    addObservation({
      id: recommendationType,
      recommendation_type: recommendationType,
      title: "Finish social channel setup before expanding coverage",
      reason: `${missingChannels.join(
        " and "
      )} is not connected yet, so the console cannot give a complete cross-channel operating picture inside the current restaurant scope.`,
      priority_score: 86,
      related_href: "/settings",
      why_prompt: whyPrompt,
      evidence: [
        {
          source_label: "Restaurant settings",
          source_ref: "restaurant_settings:social_connections",
          metric: "Missing channels",
          value: missingChannels.join(", "),
          time_window: "Current configuration",
          freshness_at: null,
        },
      ],
      proposed_actions: buildRecommendationActions("/settings", whyPrompt),
    });
  }

  const uniqueByType = new Map<string, AiEmployeeObservation>();
  for (const observation of observations) {
    const current = uniqueByType.get(observation.recommendation_type);
    if (!current || current.priority_score < observation.priority_score) {
      uniqueByType.set(observation.recommendation_type, observation);
    }
  }

  return [...uniqueByType.values()].sort(
    (left, right) => right.priority_score - left.priority_score
  );
}

async function ensureKnowledgeSources(restaurantId: string) {
  const admin = createAdminClient();
  const nowIso = toIsoNow();

  await admin.from("ai_employee_knowledge_sources").upsert(
    [
      {
        restaurant_id: restaurantId,
        source_type: "dashboard_signal_snapshot",
        source_ref: "dashboard_signal_snapshot",
        scope: "restaurant",
        status: "active",
        freshness_at: nowIso,
        metadata: {
          analysis_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
        },
      },
      {
        restaurant_id: restaurantId,
        source_type: "restaurant_settings",
        source_ref: "restaurant_settings",
        scope: "restaurant",
        status: "active",
        freshness_at: nowIso,
        metadata: {
          social_connections: true,
        },
      },
    ],
    {
      onConflict: "restaurant_id,source_type,source_ref",
    }
  );
}

async function ensureMemoryNamespace(
  restaurantId: string
): Promise<MemoryNamespaceRow> {
  const admin = createAdminClient();
  const selectColumns =
    "id, last_ingested_at, last_consolidated_at, last_queried_at";
  const { data: existing } = await admin
    .from("ai_employee_memory_namespaces")
    .select(selectColumns)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();

  if (existing) {
    return existing as MemoryNamespaceRow;
  }

  const modelConfig = getAiEmployeeModelConfig();
  const { data, error } = await admin
    .from("ai_employee_memory_namespaces")
    .insert({
      restaurant_id: restaurantId,
      status: "active",
      planning_model_provider: modelConfig.provider,
      planning_model_name: modelConfig.planningModel,
      memory_model_provider: modelConfig.provider,
      memory_model_name: modelConfig.memoryModel,
      consolidation_config: {
        enabled: false,
      },
      retention_policy: {
        scope: "restaurant",
        phase: 1,
      },
    })
    .select(selectColumns)
    .single();

  if (error) {
    if (
      String((error as { code?: string }).code || "") === "23505" ||
      String((error as { message?: string }).message || "").includes(
        "ai_employee_memory_namespaces_restaurant_unique"
      )
    ) {
      const { data: racedNamespace } = await admin
        .from("ai_employee_memory_namespaces")
        .select(selectColumns)
        .eq("restaurant_id", restaurantId)
        .maybeSingle();

      if (racedNamespace) {
        return racedNamespace as MemoryNamespaceRow;
      }
    }

    throw error;
  }

  if (!data) {
    throw new Error("Failed to create AI Employee memory namespace");
  }

  return data as MemoryNamespaceRow;
}

async function loadRecentMemories(
  restaurantId: string,
  namespaceId: string
): Promise<MemoryRow[]> {
  const admin = createAdminClient();

  const { data } = await admin
    .from("ai_employee_memories")
    .select(
      "id, source_type, source_ref, source_run_id, summary, raw_payload, importance, created_at"
    )
    .eq("restaurant_id", restaurantId)
    .eq("namespace_id", namespaceId)
    .eq("status", "active")
    .order("importance", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(12);

  await admin
    .from("ai_employee_memory_namespaces")
    .update({ last_queried_at: toIsoNow() })
    .eq("id", namespaceId)
    .eq("restaurant_id", restaurantId);

  return (data || []) as MemoryRow[];
}

async function insertMemoryEntries(
  restaurantId: string,
  namespaceId: string,
  entries: Array<{
    sourceType: string;
    sourceRef: string;
    sourceRunId?: string | null;
    summary: string;
    rawPayload: Record<string, unknown>;
    importance?: number;
    dedupeKey?: string | null;
  }>
) {
  if (entries.length === 0) {
    return;
  }

  const admin = createAdminClient();
  const nowIso = toIsoNow();
  const insertRows: Array<Record<string, unknown>> = [];

  for (const entry of entries) {
    const baseRow = {
      restaurant_id: restaurantId,
      namespace_id: namespaceId,
      source_type: entry.sourceType,
      source_ref: entry.sourceRef,
      source_run_id: entry.sourceRunId || null,
      raw_payload: entry.rawPayload,
      summary: entry.summary,
      importance: entry.importance ?? 50,
      status: "active",
      dedupe_key: entry.dedupeKey || null,
    };

    if (!entry.dedupeKey) {
      insertRows.push({
        ...baseRow,
        created_at: nowIso,
      });
      continue;
    }

    const { data: existingMemory, error: existingMemoryError } = await admin
      .from("ai_employee_memories")
      .select("id")
      .eq("restaurant_id", restaurantId)
      .eq("namespace_id", namespaceId)
      .eq("dedupe_key", entry.dedupeKey)
      .maybeSingle();

    if (existingMemoryError) {
      throw existingMemoryError;
    }

    if (existingMemory?.id) {
      const { error: updateError } = await admin
        .from("ai_employee_memories")
        .update(baseRow)
        .eq("id", existingMemory.id)
        .eq("restaurant_id", restaurantId)
        .eq("namespace_id", namespaceId);

      if (updateError) {
        throw updateError;
      }

      continue;
    }

    insertRows.push({
      ...baseRow,
      created_at: nowIso,
    });
  }

  if (insertRows.length > 0) {
    const { error: insertError } = await admin
      .from("ai_employee_memories")
      .insert(insertRows);

    if (insertError) {
      throw insertError;
    }
  }

  await admin
    .from("ai_employee_memory_namespaces")
    .update({ last_ingested_at: nowIso })
    .eq("id", namespaceId)
    .eq("restaurant_id", restaurantId);
}

async function persistMemoryEntriesSafely(input: {
  restaurantId: string;
  namespaceId: string;
  requestId: string;
  operation: string;
  runId?: string | null;
  entries: Array<{
    sourceType: string;
    sourceRef: string;
    sourceRunId?: string | null;
    summary: string;
    rawPayload: Record<string, unknown>;
    importance?: number;
    dedupeKey?: string | null;
  }>;
}) {
  if (input.entries.length === 0) {
    return;
  }

  try {
    await insertMemoryEntries(
      input.restaurantId,
      input.namespaceId,
      input.entries
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown memory persistence error";
    console.error("[AI Employee] secondary persistence failed", {
      restaurantId: input.restaurantId,
      runId: input.runId || null,
      requestId: input.requestId,
      operation: input.operation,
      error: message,
    });
  }
}

function serializeObservationEvidence(
  observation: AiEmployeeObservation
): AiEmployeeEvidenceItem[] {
  return [
    ...observation.evidence,
    {
      source_label: "Internal",
      source_ref: "internal:priority",
      metric: "__priority_score",
      value: String(Math.round(observation.priority_score)),
      time_window: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
      freshness_at: null,
    },
  ];
}

async function rephraseObservationsWithModel(
  context: AiEmployeeRestaurantContext,
  observations: AiEmployeeObservation[],
  memories: MemoryRow[]
): Promise<AiEmployeeObservation[]> {
  const modelConfig = getAiEmployeeModelConfig();
  if (!modelConfig.hasOpenRouterKey || observations.length === 0) {
    return observations;
  }

  try {
    const response = await completeOpenRouterJson<{
      recommendations: Array<{
        id: string;
        title: string;
        reason: string;
        priority_score: number;
      }>;
    }>({
      model: modelConfig.planningModel,
      maxTokens: 1400,
      messages: [
        {
          role: "system",
          content:
            "You are Settro's Phase 1 AI Employee planner. Stay recommendation-only. Never suggest generating, publishing, sending, scheduling, or autonomously executing work. Re-rank and tighten the supplied observations for an operator console. Return valid JSON only.",
        },
        {
          role: "user",
          content: JSON.stringify({
            restaurant_name: context.restaurantName,
            phase_boundary: "recommendation_only",
            observations: observations.map((item) => ({
              id: item.id,
              title: item.title,
              reason: item.reason,
              priority_score: item.priority_score,
              related_href: item.related_href,
              evidence: item.evidence,
            })),
            recent_memory_hints: memories.slice(0, 5).map((memory) => ({
              source_type: memory.source_type,
              summary: memory.summary,
            })),
          }),
        },
      ],
    });

    const rewritten = new Map(
      (response.recommendations || []).map((item) => [item.id, item])
    );

    return observations
      .map((item) => {
        const next = rewritten.get(item.id);
        if (!next) {
          return item;
        }
        return {
          ...item,
          title: String(next.title || item.title).trim() || item.title,
          reason: String(next.reason || item.reason).trim() || item.reason,
          priority_score: Number.isFinite(next.priority_score)
            ? Number(next.priority_score)
            : item.priority_score,
        };
      })
      .sort((left, right) => right.priority_score - left.priority_score);
  } catch (error) {
    console.warn("[AI Employee] planner fallback to deterministic copy", error);
    return observations;
  }
}

function buildChatBootstrap(
  recommendations: AiEmployeeRecommendationItem[]
): AiEmployeeChatBootstrap {
  if (recommendations.length === 0) {
    return {
      intro:
        "Ask for the reasoning behind the latest signals, or refresh the analysis to generate a new recommendation run.",
      suggestions: [
        "Refresh the analysis",
        "What signals are most important right now?",
        "Why is channel readiness blocked?",
      ],
    };
  }

  return {
    intro:
      "Use chat to interrogate the current plan, ask why a recommendation is ranked highly, or request a fresh recommendation-only analysis.",
    suggestions: [
      "Why is this the top priority?",
      "What evidence supports the current plan?",
      "Refresh and re-rank the analysis",
    ],
  };
}

async function insertActionLog(input: {
  restaurantId: string;
  runId?: string | null;
  entryType: string;
  title: string;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  const admin = createAdminClient();
  await admin.from("ai_employee_action_logs").insert({
    restaurant_id: input.restaurantId,
    run_id: input.runId || null,
    entry_type: input.entryType,
    title: input.title,
    summary: input.summary,
    metadata: input.metadata || {},
  });
}

async function fetchLatestRun(
  restaurantId: string
): Promise<RunRow | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("ai_employee_runs")
    .select(
      "id, trigger_source, run_type, status, goal_summary, input_payload, output_summary, model_provider, model_name, request_id, started_at, completed_at, error_code, error_message, created_at"
    )
    .eq("restaurant_id", restaurantId)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as RunRow | null) || null;
}

async function fetchRecommendationsForRun(
  restaurantId: string,
  runId: string,
  options: { includeDismissed?: boolean } = {}
): Promise<AiEmployeeRecommendationItem[]> {
  const admin = createAdminClient();
  let query = admin
    .from("ai_employee_recommendations")
    .select(
      "id, run_id, recommendation_type, title, reason, evidence, proposed_actions, status, created_at, acted_at"
    )
    .eq("restaurant_id", restaurantId)
    .eq("run_id", runId);

  if (!options.includeDismissed) {
    query = query.in("status", ["active", "accepted"]);
  }

  const { data } = await query.order("created_at", { ascending: true });

  return (data || []).map((row) => mapRecommendationRow(row as RecommendationRow));
}

async function fetchPendingApprovals(
  restaurantId: string
): Promise<AiEmployeeApprovalItem[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("ai_employee_approval_requests")
    .select(
      "id, source_run_id, approval_type, title, summary, status, requested_channels, expires_at, acted_at"
    )
    .eq("restaurant_id", restaurantId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(8);

  return (data || []).map((row) => mapApprovalRow(row as ApprovalRow));
}

async function fetchActionHistory(
  restaurantId: string
): Promise<AiEmployeeActionHistoryItem[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("ai_employee_action_logs")
    .select("id, run_id, entry_type, title, summary, metadata, created_at")
    .eq("restaurant_id", restaurantId)
    .order("created_at", { ascending: false })
    .limit(12);

  return (data || []).map((row) => mapActionLogRow(row as ActionLogRow));
}

export async function getAiEmployeeSignalBundle(
  context: AiEmployeeRestaurantContext
): Promise<AiEmployeeSignalBundle> {
  const namespace = await ensureMemoryNamespace(context.restaurantId);
  const memories = await loadRecentMemories(context.restaurantId, namespace.id);
  const signalInputs = await loadRestaurantSignals(context);
  const performanceSignals = buildPerformanceSignals(context, signalInputs);
  const observations = buildObservations(context, signalInputs, memories);

  return {
    performanceSignals,
    observations,
  };
}

export async function getAiEmployeeConsolePayload(input: {
  context: AiEmployeeRestaurantContext;
  requestId: string;
}): Promise<AiEmployeeConsolePayload> {
  const signalBundle = await getAiEmployeeSignalBundle(input.context);
  const latestRun = await fetchLatestRun(input.context.restaurantId);
  const recommendations = latestRun
    ? await fetchRecommendationsForRun(input.context.restaurantId, latestRun.id)
    : [];
  const pendingApprovals = await fetchPendingApprovals(input.context.restaurantId);
  const actionHistory = await fetchActionHistory(input.context.restaurantId);
  const latestRunSummary = latestRun
    ? mapRunRow(latestRun, recommendations)
    : null;

  return {
    status_strip: {
      phase_label: "Recommendation only",
      latest_run_state: getRelativeRunState(latestRunSummary),
      latest_run_status: latestRunSummary?.status || null,
      latest_run_at:
        latestRunSummary?.completed_at || latestRunSummary?.started_at || null,
      analysis_window_label: AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL,
      request_id: latestRunSummary?.request_id || null,
    },
    recommendations,
    pending_approvals: pendingApprovals,
    performance_signals: signalBundle.performanceSignals,
    action_history: actionHistory,
    latest_run: latestRunSummary,
    chat_bootstrap: buildChatBootstrap(recommendations),
    request_id: input.requestId,
  };
}

export async function runAiEmployeeOverviewSignalSummary(input: {
  context: AiEmployeeRestaurantContext;
  requestId: string;
  triggerSource: string;
  goalSummary?: string | null;
}): Promise<AiEmployeeRunResult> {
  const admin = createAdminClient();
  const modelConfig = getAiEmployeeModelConfig();
  const namespace = await ensureMemoryNamespace(input.context.restaurantId);
  const existingMemories = await loadRecentMemories(
    input.context.restaurantId,
    namespace.id
  );
  await ensureKnowledgeSources(input.context.restaurantId);

  const { data: runData, error: runError } = await admin
    .from("ai_employee_runs")
    .insert({
      restaurant_id: input.context.restaurantId,
      trigger_source: input.triggerSource,
      run_type: AI_EMPLOYEE_ACTIVE_PLAYBOOK,
      status: "running",
      goal_summary: input.goalSummary || DEFAULT_GOAL_SUMMARY,
      input_payload: {
        analysis_timeframe: ANALYSIS_TIMEFRAME,
        knowledge_sources: [
          "dashboard_signal_snapshot",
          "restaurant_settings",
        ],
      },
      output_summary: {},
      model_provider: modelConfig.hasOpenRouterKey
        ? modelConfig.provider
        : "deterministic",
      model_name: modelConfig.hasOpenRouterKey
        ? modelConfig.planningModel
        : "deterministic:fallback",
      request_id: input.requestId,
      started_at: toIsoNow(),
    })
    .select(
      "id, trigger_source, run_type, status, goal_summary, input_payload, output_summary, model_provider, model_name, request_id, started_at, completed_at, error_code, error_message, created_at"
    )
    .single();

  if (runError || !runData) {
    throw runError || new Error("Failed to create AI Employee run");
  }

  const run = runData as RunRow;

  try {
    const signals = await loadRestaurantSignals(input.context);
    const performanceSignals = buildPerformanceSignals(input.context, signals);
    const observations = buildObservations(
      input.context,
      signals,
      existingMemories
    );
    const rewrittenObservations = await rephraseObservationsWithModel(
      input.context,
      observations,
      existingMemories
    );
    const selectedObservations = rewrittenObservations.slice(0, 4);
    const recommendationRows = selectedObservations.map((observation) => ({
      restaurant_id: input.context.restaurantId,
      run_id: run.id,
      recommendation_type: observation.recommendation_type,
      title: observation.title,
      reason: observation.reason,
      evidence: serializeObservationEvidence(observation),
      proposed_actions: observation.proposed_actions,
      status: "active",
    }));

    const { data: insertedRecommendations, error: recommendationError } =
      await admin
        .from("ai_employee_recommendations")
        .insert(recommendationRows)
        .select(
          "id, run_id, recommendation_type, title, reason, evidence, proposed_actions, status, created_at, acted_at"
        );

    if (recommendationError) {
      throw recommendationError;
    }

    const mappedRecommendations = (insertedRecommendations || []).map((row) =>
      mapRecommendationRow(row as RecommendationRow)
    );

    const consultedKnowledgeSources = [
      "dashboard_signal_snapshot",
      "restaurant_settings",
    ];

    await admin
      .from("ai_employee_runs")
      .update({
        status: "completed",
        completed_at: toIsoNow(),
        input_payload: {
          analysis_timeframe: ANALYSIS_TIMEFRAME,
          knowledge_sources: consultedKnowledgeSources,
          consulted_memory_count: existingMemories.length,
          signal_snapshot: {
            missed_call_recovery: signals.missedCalls,
            order_sources: signals.orderSources,
            social_connections: signals.social,
          },
        },
        output_summary: {
          summary: {
            recommendation_count: mappedRecommendations.length,
            recommendation_titles: mappedRecommendations.map(
              (item) => item.title
            ),
          },
          performance_signals: performanceSignals,
        },
      })
      .eq("id", run.id)
      .eq("restaurant_id", input.context.restaurantId);

    await insertActionLog({
      restaurantId: input.context.restaurantId,
      runId: run.id,
      entryType: "run_completed",
      title: "Analysis refreshed",
      summary: `Generated ${mappedRecommendations.length} recommendation(s) from current dashboard signals.`,
      metadata: {
        request_id: input.requestId,
        recommendation_count: mappedRecommendations.length,
      },
    });

    await persistMemoryEntriesSafely({
      restaurantId: input.context.restaurantId,
      namespaceId: namespace.id,
      requestId: input.requestId,
      operation: "run_memory_ingest",
      runId: run.id,
      entries: [
      {
        sourceType: "dashboard_signal_snapshot",
        sourceRef: `run:${run.id}:signals`,
        sourceRunId: run.id,
        summary: `Captured dashboard signal snapshot for ${AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL.toLowerCase()}.`,
        rawPayload: {
          dashboard: signals.dashboard,
          social: signals.social,
          popular: signals.popular,
          feedback: signals.feedback,
          busy_hours: signals.busyHours,
          missed_calls: signals.missedCalls,
          order_sources: signals.orderSources,
        },
        importance: 70,
        dedupeKey: `run:${run.id}:signals`,
      },
      ...mappedRecommendations.map((recommendation) => ({
        sourceType: "recommendation",
        sourceRef: `recommendation:${recommendation.id}`,
        sourceRunId: run.id,
        summary: `${recommendation.title}: ${recommendation.reason}`,
        rawPayload: {
          recommendation_id: recommendation.id,
          recommendation_type: recommendation.recommendation_type,
          evidence: recommendation.evidence,
        },
        importance: Math.max(40, Math.round(recommendation.priority_score)),
        dedupeKey: `recommendation:${recommendation.id}`,
      })),
      ],
    });

    console.info("[AI Employee] run completed", {
      restaurantId: input.context.restaurantId,
      runId: run.id,
      requestId: input.requestId,
      recommendationCount: mappedRecommendations.length,
      triggerSource: input.triggerSource,
    });

    return {
      run_id: run.id,
      request_id: input.requestId,
      status: "completed",
      recommendations: mappedRecommendations,
      performance_signals: performanceSignals,
      consulted_knowledge_sources: consultedKnowledgeSources,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown AI Employee error";
    await admin
      .from("ai_employee_runs")
      .update({
        status: "failed",
        completed_at: toIsoNow(),
        error_code: "run_failed",
        error_message: message,
      })
      .eq("id", run.id)
      .eq("restaurant_id", input.context.restaurantId);

    await insertActionLog({
      restaurantId: input.context.restaurantId,
      runId: run.id,
      entryType: "run_failed",
      title: "Analysis failed",
      summary: message,
      metadata: {
        request_id: input.requestId,
        error_code: "run_failed",
      },
    });

    console.error("[AI Employee] run failed", {
      restaurantId: input.context.restaurantId,
      runId: run.id,
      requestId: input.requestId,
      error: message,
    });

    throw error;
  }
}

export async function getAiEmployeeRunDetail(input: {
  context: AiEmployeeRestaurantContext;
  runId: string;
  requestId: string;
}): Promise<AiEmployeeRunDetailPayload | null> {
  const admin = createAdminClient();
  const { data: runData } = await admin
    .from("ai_employee_runs")
    .select(
      "id, trigger_source, run_type, status, goal_summary, input_payload, output_summary, model_provider, model_name, request_id, started_at, completed_at, error_code, error_message, created_at"
    )
    .eq("id", input.runId)
    .eq("restaurant_id", input.context.restaurantId)
    .maybeSingle();

  if (!runData) {
    return null;
  }

  const recommendations = await fetchRecommendationsForRun(
    input.context.restaurantId,
    input.runId,
    { includeDismissed: true }
  );
  const adminHistory = createAdminClient();
  const { data: actionHistoryRows } = await adminHistory
    .from("ai_employee_action_logs")
    .select("id, run_id, entry_type, title, summary, metadata, created_at")
    .eq("restaurant_id", input.context.restaurantId)
    .eq("run_id", input.runId)
    .order("created_at", { ascending: false });

  return {
    run: mapRunRow(runData as RunRow, recommendations),
    recommendations,
    action_history: (actionHistoryRows || []).map((row) =>
      mapActionLogRow(row as ActionLogRow)
    ),
    request_id: input.requestId,
  };
}

export async function dismissAiEmployeeRecommendation(input: {
  context: AiEmployeeRestaurantContext;
  recommendationId: string;
  requestId: string;
}) {
  const admin = createAdminClient();
  const { data: recommendation } = await admin
    .from("ai_employee_recommendations")
    .select(
      "id, run_id, recommendation_type, title, reason, evidence, proposed_actions, status, created_at, acted_at"
    )
    .eq("id", input.recommendationId)
    .eq("restaurant_id", input.context.restaurantId)
    .maybeSingle();

  if (!recommendation) {
    return null;
  }

  const nowIso = toIsoNow();
  await admin
    .from("ai_employee_recommendations")
    .update({
      status: "dismissed",
      acted_at: nowIso,
    })
    .eq("id", input.recommendationId)
    .eq("restaurant_id", input.context.restaurantId);

  await insertActionLog({
    restaurantId: input.context.restaurantId,
    runId: String(recommendation.run_id || ""),
    entryType: "recommendation_dismissed",
    title: "Recommendation dismissed",
    summary: `Dismissed "${recommendation.title}".`,
    metadata: {
      request_id: input.requestId,
      recommendation_id: input.recommendationId,
      recommendation_type: recommendation.recommendation_type,
    },
  });

  const namespace = await ensureMemoryNamespace(input.context.restaurantId);
  await persistMemoryEntriesSafely({
    restaurantId: input.context.restaurantId,
    namespaceId: namespace.id,
    requestId: input.requestId,
    operation: "recommendation_dismissal",
    runId: recommendation.run_id,
    entries: [
      {
        sourceType: "recommendation_dismissal",
        sourceRef: `recommendation_dismissal:${input.recommendationId}`,
        sourceRunId: recommendation.run_id,
        summary: `Dismissed recommendation "${recommendation.title}".`,
        rawPayload: {
          recommendation_id: input.recommendationId,
          recommendation_type: recommendation.recommendation_type,
          title: recommendation.title,
        },
        importance: 35,
        dedupeKey: `recommendation_dismissal:${recommendation.recommendation_type}`,
      },
    ],
  });

  return {
    success: true,
    request_id: input.requestId,
  };
}

export async function createSyntheticAiEmployeeApprovalRequest(input: {
  context: AiEmployeeRestaurantContext;
  requestId: string;
  runId: string;
  approvalType: string;
  title: string;
  summary: string;
  payload?: Record<string, unknown>;
  requestedChannels?: string[];
  expiresAt?: string | null;
}) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ai_employee_approval_requests")
    .insert({
      restaurant_id: input.context.restaurantId,
      source_run_id: input.runId,
      approval_type: input.approvalType,
      title: input.title,
      summary: input.summary,
      payload: input.payload || {
        synthetic: true,
        execution_blocked: true,
      },
      status: "pending",
      requested_channels: input.requestedChannels || [],
      expires_at: input.expiresAt || null,
    })
    .select(
      "id, source_run_id, approval_type, title, summary, status, requested_channels, expires_at, acted_at"
    )
    .single();

  if (error || !data) {
    throw error || new Error("Failed to create synthetic approval request");
  }

  await insertActionLog({
    restaurantId: input.context.restaurantId,
    runId: input.runId,
    entryType: "approval_requested",
    title: "Approval requested",
    summary: input.summary,
    metadata: {
      request_id: input.requestId,
      approval_id: data.id,
      approval_type: input.approvalType,
      synthetic: true,
      execution_blocked: true,
    },
  });

  return mapApprovalRow(data as ApprovalRow);
}

export async function decideAiEmployeeApproval(input: {
  context: AiEmployeeRestaurantContext;
  approvalId: string;
  decision: "approved" | "rejected";
  requestId: string;
}) {
  const admin = createAdminClient();
  const { data: approval } = await admin
    .from("ai_employee_approval_requests")
    .select(
      "id, source_run_id, approval_type, title, summary, status, requested_channels, expires_at, acted_at"
    )
    .eq("id", input.approvalId)
    .eq("restaurant_id", input.context.restaurantId)
    .maybeSingle();

  if (!approval) {
    return null;
  }

  const nowIso = toIsoNow();
  const { error: approvalUpdateError } = await admin
    .from("ai_employee_approval_requests")
    .update({
      status: input.decision,
      acted_at: nowIso,
      acted_by: input.context.userId,
    })
    .eq("id", input.approvalId)
    .eq("restaurant_id", input.context.restaurantId);

  if (approvalUpdateError) {
    throw approvalUpdateError;
  }

  await insertActionLog({
    restaurantId: input.context.restaurantId,
    runId: approval.source_run_id,
    entryType: "approval_decided",
    title: input.decision === "approved" ? "Approval accepted" : "Approval rejected",
    summary: `${input.decision === "approved" ? "Approved" : "Rejected"} "${
      approval.title
    }".`,
    metadata: {
      request_id: input.requestId,
      approval_id: input.approvalId,
      decision: input.decision,
      execution_blocked: true,
    },
  });

  const namespace = await ensureMemoryNamespace(input.context.restaurantId);
  await persistMemoryEntriesSafely({
    restaurantId: input.context.restaurantId,
    namespaceId: namespace.id,
    requestId: input.requestId,
    operation: "approval_decision",
    runId: approval.source_run_id,
    entries: [
      {
        sourceType: "approval_decision",
        sourceRef: `approval_decision:${input.approvalId}`,
        sourceRunId: approval.source_run_id,
        summary: `${input.decision} approval request "${approval.title}".`,
        rawPayload: {
          approval_id: input.approvalId,
          decision: input.decision,
          execution_blocked: true,
        },
        importance: 42,
        dedupeKey: `approval_decision:${input.approvalId}`,
      },
    ],
  });

  return {
    success: true,
    request_id: input.requestId,
    execution_blocked: true,
  };
}

async function buildDeterministicChatReply(input: {
  message: string;
  latestRun: AiEmployeeRunSummary | null;
  recommendations: AiEmployeeRecommendationItem[];
  performanceSignals: AiEmployeePerformanceSignal[];
  memories: MemoryRow[];
}): Promise<{ reply: string; provenance: string[] }> {
  const lowered = input.message.toLowerCase();
  const topRecommendation = input.recommendations[0] || null;

  if (!input.latestRun && input.recommendations.length === 0) {
    return {
      reply:
        "No analysis has been captured yet. Use Refresh analysis to create the first recommendation-only run for this restaurant.",
      provenance: ["console_state:no_run"],
    };
  }

  if (lowered.includes("why")) {
    if (!topRecommendation) {
      return {
        reply:
          "The latest run completed, but there is no active recommendation to explain right now.",
        provenance: ["recommendations:none_active"],
      };
    }

    const leadEvidence = topRecommendation.evidence
      .slice(0, 2)
      .map((item) => `${item.metric}: ${item.value}`)
      .join("; ");

    return {
      reply: `${topRecommendation.title} is ranked highest because ${topRecommendation.reason} Key evidence: ${leadEvidence}.`,
      provenance: topRecommendation.evidence.map((item) => item.source_ref),
    };
  }

  if (lowered.includes("evidence")) {
    const targetRecommendation = topRecommendation;
    if (!targetRecommendation) {
      return {
        reply: "There is no active recommendation evidence to surface yet.",
        provenance: ["recommendations:none_active"],
      };
    }

    return {
      reply: targetRecommendation.evidence
        .map(
          (item) =>
            `${item.source_label}: ${item.metric} was ${item.value} during ${item.time_window}.`
        )
        .join(" "),
      provenance: targetRecommendation.evidence.map((item) => item.source_ref),
    };
  }

  const strongSignals = input.performanceSignals
    .slice(0, 3)
    .map((signal) => `${signal.label}: ${signal.value}`)
    .join("; ");

  return {
    reply: `The current plan is anchored to these signals: ${strongSignals}. Ask “why” for recommendation rationale or “evidence” for the supporting metrics.`,
    provenance: input.performanceSignals.map((signal) => signal.source_ref),
  };
}

async function buildModeledChatReply(input: {
  message: string;
  recommendations: AiEmployeeRecommendationItem[];
  performanceSignals: AiEmployeePerformanceSignal[];
  memories: MemoryRow[];
}): Promise<string | null> {
  const modelConfig = getAiEmployeeModelConfig();
  if (!modelConfig.hasOpenRouterKey) {
    return null;
  }

  try {
    const reply = await completeOpenRouterText({
      model: modelConfig.memoryModel,
      maxTokens: 700,
      messages: [
        {
          role: "system",
          content:
            "You are Settro's Phase 1 AI Employee console assistant. Stay tenant-scoped and recommendation-only. Do not suggest autonomous sends, publishes, schedules, or draft generation. Answer only from the provided signals, recommendations, and memory summaries.",
        },
        {
          role: "user",
          content: JSON.stringify({
            message: input.message,
            recommendations: input.recommendations.map((item) => ({
              title: item.title,
              reason: item.reason,
              evidence: item.evidence,
            })),
            performance_signals: input.performanceSignals,
            memories: input.memories.slice(0, 6).map((memory) => ({
              source_type: memory.source_type,
              summary: memory.summary,
            })),
          }),
        },
      ],
    });

    return reply;
  } catch (error) {
    console.warn("[AI Employee] memory-model chat fallback", error);
    return null;
  }
}

export async function answerAiEmployeeChat(input: {
  context: AiEmployeeRestaurantContext;
  chat: ChatInput;
}): Promise<AiEmployeeChatResponse> {
  const message = input.chat.message.trim();
  if (!message) {
    return {
      reply: "Ask for the rationale behind the current plan or request a fresh analysis.",
      request_id: input.chat.requestId,
      provenance: ["chat:empty"],
    };
  }

  const lowered = message.toLowerCase();
  if (
    lowered.includes("refresh") ||
    lowered.includes("re-rank") ||
    lowered.includes("rerank") ||
    lowered.includes("replan") ||
    lowered.includes("analyze again")
  ) {
    const run = await runAiEmployeeOverviewSignalSummary({
      context: input.context,
      requestId: input.chat.requestId,
      triggerSource: "chat_replan",
      goalSummary: DEFAULT_GOAL_SUMMARY,
    });

    return {
      reply: `I refreshed the recommendation-only analysis and generated ${run.recommendations.length} recommendation(s).`,
      request_id: input.chat.requestId,
      run_id: run.run_id,
      created_run: true,
      provenance: run.consulted_knowledge_sources,
    };
  }

  const namespace = await ensureMemoryNamespace(input.context.restaurantId);
  const memories = await loadRecentMemories(
    input.context.restaurantId,
    namespace.id
  );
  const latestRunRow = await fetchLatestRun(input.context.restaurantId);
  const recommendations = latestRunRow
    ? await fetchRecommendationsForRun(input.context.restaurantId, latestRunRow.id)
    : [];
  const latestRun = latestRunRow ? mapRunRow(latestRunRow, recommendations) : null;
  const performanceSignals = (
    await getAiEmployeeSignalBundle(input.context)
  ).performanceSignals;

  const modeledReply = await buildModeledChatReply({
    message,
    recommendations,
    performanceSignals,
    memories,
  });

  if (modeledReply) {
    await insertActionLog({
      restaurantId: input.context.restaurantId,
      runId: latestRun?.id || null,
      entryType: "chat_reply",
      title: "Chat explanation answered",
      summary: message,
      metadata: {
        request_id: input.chat.requestId,
      },
    });

    return {
      reply: modeledReply,
      request_id: input.chat.requestId,
      run_id: latestRun?.id || null,
      provenance: [
        ...new Set([
          ...recommendations.flatMap((item) => item.evidence.map((e) => e.source_ref)),
          ...memories.map((memory) => memory.source_ref),
        ]),
      ],
    };
  }

  const deterministic = await buildDeterministicChatReply({
    message,
    latestRun,
    recommendations,
    performanceSignals,
    memories,
  });

  await insertActionLog({
    restaurantId: input.context.restaurantId,
    runId: latestRun?.id || null,
    entryType: "chat_reply",
    title: "Chat explanation answered",
    summary: message,
    metadata: {
      request_id: input.chat.requestId,
      fallback: true,
    },
  });

  return {
    reply: deterministic.reply,
    request_id: input.chat.requestId,
    run_id: latestRun?.id || null,
    provenance: deterministic.provenance,
  };
}
