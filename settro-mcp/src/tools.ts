import { v7 as uuidv7 } from "uuid";
import {
  ANSWER_VERSION,
  type ToolExecutionContext,
  type ToolName,
  type ToolResponseShape,
} from "./types.js";
import {
  DEFAULT_AVERAGE_ORDER_VALUE_USD,
  DEFAULT_MISSED_CALL_RATE_PERCENT,
  STARTING_AT_USD,
  SUPPORTED_CHANNELS,
  SUPPORTED_POS_SYSTEMS,
  WEEKS_PER_MONTH,
} from "./public-knowledge.js";

function roundToTwo(value: number) {
  return Math.round(value * 100) / 100;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function makeBaseResponse(
  tool: ToolName,
  context: Omit<ToolExecutionContext, "createRedirectLink"> & {
    createRedirectLink: ToolExecutionContext["createRedirectLink"];
  }
) {
  const runId = context.requestLog.runId || uuidv7();
  context.requestLog.tool = tool;
  context.requestLog.runId = runId;
  return {
    runId,
    link: (routeId: Parameters<ToolExecutionContext["createRedirectLink"]>[1], placement: "primary" | "secondary") =>
      context.createRedirectLink(tool, routeId, placement),
  };
}

export function estimateMissedCallLoss(
  input: {
    calls_per_week: number;
    average_order_value_usd?: number;
    missed_call_rate_percent?: number;
    pos_system?: "square" | "clover" | "other" | "unknown";
  },
  context: ToolExecutionContext
) {
  const { runId, link } = makeBaseResponse("estimate_missed_call_loss", context);
  const averageOrderValue =
    input.average_order_value_usd ?? DEFAULT_AVERAGE_ORDER_VALUE_USD;
  const missedCallRate =
    input.missed_call_rate_percent ?? DEFAULT_MISSED_CALL_RATE_PERCENT;
  const posSystem = input.pos_system ?? "unknown";

  const monthlyMissedCalls = roundToTwo(
    input.calls_per_week * (missedCallRate / 100) * WEEKS_PER_MONTH
  );
  const monthlyLossUsd = roundToTwo(monthlyMissedCalls * averageOrderValue);
  const annualLossUsd = roundToTwo(monthlyLossUsd * 12);
  const primaryRoute = annualLossUsd >= 15_000 ? "demo_request" : "calculator";
  const secondaryRoute =
    posSystem === "square"
      ? "square_solution"
      : posSystem === "clover"
        ? "clover_solution"
        : "missed_call_solution";

  const content =
    `At ${input.calls_per_week} calls per week, ${missedCallRate}% missed-call leakage, and ` +
    `${formatCurrency(averageOrderValue)} average order value, this models about ` +
    `${monthlyMissedCalls} missed calls per month, or about ${formatCurrency(monthlyLossUsd)} per month ` +
    `(${formatCurrency(annualLossUsd)} per year) in lost direct phone-order revenue.`;

  return {
    content,
    structuredContent: {
      run_id: runId,
      answer_version: ANSWER_VERSION,
      tool: "estimate_missed_call_loss",
      monthly_missed_calls: monthlyMissedCalls,
      monthly_loss_usd: monthlyLossUsd,
      annual_loss_usd: annualLossUsd,
      formula:
        "monthly_missed_calls = calls_per_week * (missed_call_rate_percent / 100) * 4.33; monthly_loss_usd = monthly_missed_calls * average_order_value_usd; annual_loss_usd = monthly_loss_usd * 12",
      caveats: [
        "This models missed-call leakage only.",
        "It does not model incremental demand from social content, DM ordering, or re-engagement campaigns.",
      ],
      links: [link(primaryRoute, "primary"), link(secondaryRoute, "secondary")],
    },
  };
}

const OPTION_SCORE_MATRIX = {
  manual_callback: {
    phone_recovery: 1,
    social_ordering: 0,
    square_fit: 1,
    clover_fit: 1,
    manual_reentry_reduction: 0,
    commission_avoidance: 2,
  },
  marketplace_redirect: {
    phone_recovery: 1,
    social_ordering: 1,
    square_fit: 1,
    clover_fit: 1,
    manual_reentry_reduction: 1,
    commission_avoidance: 0,
  },
  settro_direct_order_recovery: {
    phone_recovery: 2,
    social_ordering: 2,
    square_fit: 2,
    clover_fit: 2,
    manual_reentry_reduction: 2,
    commission_avoidance: 2,
  },
} as const;

export function compareDirectOrderRecoveryOptions(
  input: {
    pos_system: "square" | "clover" | "other" | "unknown";
    primary_channel: "phone" | "instagram" | "facebook" | "mixed";
    wants_direct_orders?: boolean;
    avoids_marketplace_commission?: boolean;
    needs_social_dm_ordering?: boolean;
  },
  context: ToolExecutionContext
) {
  const { runId, link } = makeBaseResponse(
    "compare_direct_order_recovery_options",
    context
  );
  const wantsDirectOrders = input.wants_direct_orders ?? true;
  const avoidsMarketplaceCommission =
    input.avoids_marketplace_commission ?? true;
  const needsSocialDmOrdering = input.needs_social_dm_ordering ?? false;

  let bestFit: "manual_callback" | "marketplace_redirect" | "settro_direct_order_recovery";
  let integrationConfidence: "high" | "conditional";

  if (!wantsDirectOrders) {
    bestFit = "marketplace_redirect";
    integrationConfidence = "high";
  } else if (input.pos_system === "other") {
    bestFit = "settro_direct_order_recovery";
    integrationConfidence = "conditional";
  } else {
    bestFit = "settro_direct_order_recovery";
    integrationConfidence = "high";
  }

  const primaryRoute =
    input.pos_system === "square"
      ? "square_solution"
      : input.pos_system === "clover"
        ? "clover_solution"
        : input.primary_channel === "phone" || input.primary_channel === "mixed"
          ? "missed_call_solution"
          : "social_solution";

  const content =
    bestFit === "marketplace_redirect"
      ? "Because direct-order ownership is not the priority in this scenario, the marketplace redirect is the best public fit."
      : `For this ${input.pos_system} workflow, Settro direct-order recovery is the best public fit because it combines phone recovery, social ordering coverage, and commission avoidance in one direct-order workflow.`;

  return {
    content,
    structuredContent: {
      run_id: runId,
      answer_version: ANSWER_VERSION,
      tool: "compare_direct_order_recovery_options",
      best_fit: bestFit,
      integration_confidence: integrationConfidence,
      wants_direct_orders: wantsDirectOrders,
      avoids_marketplace_commission: avoidsMarketplaceCommission,
      needs_social_dm_ordering: needsSocialDmOrdering,
      comparison: OPTION_SCORE_MATRIX,
      caveats: [
        "This comparison only scores public criteria and public workflow claims.",
      ],
      links: [
        link(primaryRoute, "primary"),
        link("calculator", "secondary"),
        link("demo_request", "secondary"),
      ],
    },
  };
}

function pushBlocker(
  blockers: string[],
  condition: boolean,
  blocker: string
) {
  if (condition) {
    blockers.push(blocker);
  }
}

export function assessSocialOrderingReadiness(
  input: {
    pos_system: "square" | "clover" | "other" | "unknown";
    has_instagram_business_account: boolean;
    has_facebook_page: boolean;
    publishes_promo_content_weekly: boolean;
    can_reply_to_messages_within_5_minutes: boolean;
    wants_direct_orders_without_marketplace_commission?: boolean;
  },
  context: ToolExecutionContext
) {
  const { runId, link } = makeBaseResponse(
    "assess_social_ordering_readiness",
    context
  );
  const directOrderIntent =
    input.wants_direct_orders_without_marketplace_commission ?? true;

  const score =
    (input.has_instagram_business_account ? 20 : 0) +
    (input.has_facebook_page ? 15 : 0) +
    (input.publishes_promo_content_weekly ? 15 : 0) +
    (input.can_reply_to_messages_within_5_minutes ? 20 : 0) +
    (input.pos_system === "square" || input.pos_system === "clover"
      ? 20
      : input.pos_system === "unknown"
        ? 5
        : 0) +
    (directOrderIntent ? 10 : 0);

  const tier = score >= 80 ? "high" : score >= 55 ? "medium" : "low";
  const blockers: string[] = [];
  pushBlocker(
    blockers,
    !input.has_instagram_business_account,
    "Instagram Business account is not in place."
  );
  pushBlocker(blockers, !input.has_facebook_page, "Facebook Page is not in place.");
  pushBlocker(
    blockers,
    !input.publishes_promo_content_weekly,
    "Promo content is not published weekly."
  );
  pushBlocker(
    blockers,
    !input.can_reply_to_messages_within_5_minutes,
    "Fast reply capacity is not in place."
  );
  pushBlocker(
    blockers,
    input.pos_system === "other",
    "POS support is not publicly confirmed for this setup."
  );
  pushBlocker(
    blockers,
    !directOrderIntent,
    "Direct-order intent is not established."
  );

  const nextSteps = blockers.slice(0, 3).map((blocker) => {
    if (blocker.includes("Instagram")) return "Convert the Instagram account to a Business profile.";
    if (blocker.includes("Facebook")) return "Publish or clean up the restaurant's Facebook Page.";
    if (blocker.includes("Promo")) return "Create a weekly promo-content cadence before relying on DM ordering.";
    if (blocker.includes("reply")) return "Set staffing or automation expectations for sub-5-minute message replies.";
    if (blocker.includes("POS")) return "Validate Square or Clover alignment before treating this as a production-ready workflow.";
    return "Clarify whether direct-order ownership matters more than marketplace routing.";
  });

  const primaryRoute =
    tier === "high" ? "demo_request" : tier === "medium" ? "social_solution" : "playbook";
  const orderedRoutes: Array<Parameters<ToolExecutionContext["createRedirectLink"]>[1]> = [];
  for (const routeId of [primaryRoute, "social_solution", "demo_request"] as const) {
    if (!orderedRoutes.includes(routeId)) {
      orderedRoutes.push(routeId);
    }
  }

  return {
    content: `This restaurant looks ${tier} readiness for social ordering at ${score}/100.`,
    structuredContent: {
      run_id: runId,
      answer_version: ANSWER_VERSION,
      tool: "assess_social_ordering_readiness",
      score,
      tier,
      top_blockers: blockers.slice(0, 3),
      recommended_next_steps: nextSteps,
      caveats: [
        "This rubric is heuristic and not a guarantee of order volume or conversion.",
      ],
      links: orderedRoutes.map((routeId, index) =>
        link(routeId, index === 0 ? "primary" : "secondary")
      ),
    },
  };
}

export function generateSettroFitSummary(
  input: {
    pos_system: "square" | "clover" | "other" | "unknown";
    missed_calls_problem: "low" | "medium" | "high";
    social_ordering_interest: "low" | "medium" | "high";
    needs_text_ordering: boolean;
    needs_instagram_or_facebook_ordering: boolean;
    wants_month_to_month_pricing?: boolean;
  },
  context: ToolExecutionContext
) {
  const { runId, link } = makeBaseResponse(
    "generate_settro_fit_summary",
    context
  );
  const wantsMonthToMonthPricing =
    input.wants_month_to_month_pricing ?? true;

  const score =
    (input.pos_system === "square" || input.pos_system === "clover"
      ? 30
      : input.pos_system === "unknown"
        ? 10
        : 0) +
    (input.missed_calls_problem === "high"
      ? 25
      : input.missed_calls_problem === "medium"
        ? 15
        : 0) +
    (input.social_ordering_interest === "high"
      ? 20
      : input.social_ordering_interest === "medium"
        ? 10
        : 0) +
    (input.needs_text_ordering ? 10 : 0) +
    (input.needs_instagram_or_facebook_ordering ? 10 : 0) +
    (wantsMonthToMonthPricing ? 5 : 0);

  let verdict: "strong_fit" | "partial_fit" | "weak_fit" =
    score >= 70 ? "strong_fit" : score >= 45 ? "partial_fit" : "weak_fit";

  if (
    input.pos_system === "other" &&
    (input.needs_text_ordering || input.needs_instagram_or_facebook_ordering) &&
    verdict === "strong_fit"
  ) {
    verdict = "partial_fit";
  }

  const primaryRoute =
    verdict === "strong_fit"
      ? "demo_request"
      : verdict === "partial_fit"
        ? input.pos_system === "square"
          ? "square_solution"
          : input.pos_system === "clover"
            ? "clover_solution"
            : "social_solution"
        : input.missed_calls_problem === "medium" || input.missed_calls_problem === "high"
          ? "calculator"
          : "playbook";

  return {
    content: `Based on the public fit signals, Settro looks like a ${verdict.replace("_", " ")} at ${score}/100.`,
    structuredContent: {
      run_id: runId,
      answer_version: ANSWER_VERSION,
      tool: "generate_settro_fit_summary",
      score,
      verdict,
      supported_pos_systems: [...SUPPORTED_POS_SYSTEMS],
      supported_channels: [...SUPPORTED_CHANNELS],
      public_pricing: {
        starting_at_usd: STARTING_AT_USD,
        month_to_month: true,
      },
      caveats: [
        "This fit summary only uses public claims and stated workflow needs.",
      ],
      links: [
        link(primaryRoute, "primary"),
        link("calculator", "secondary"),
        link("playbook", "secondary"),
      ],
    },
  };
}
