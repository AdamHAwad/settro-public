import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  installWebModuleHooks,
  setWebModuleMocks,
} from "../helpers/web-module-hooks.mjs";
import { createAiEmployeeFakeAdmin } from "../helpers/ai-employee-fake-admin.mjs";

installWebModuleHooks();

const serviceModuleUrl = pathToFileURL(
  path.resolve(
    process.cwd(),
    "web/src/lib/ai-employee/service.ts"
  )
).href;

const baseContext = {
  userId: "user-1",
  restaurantId: "restaurant-1",
  restaurantName: "Test Bistro",
  restaurantTimeZone: "America/New_York",
  subscriptionPlan: "pro",
  facebookConnected: false,
  instagramConnected: true,
};

function buildSignalMocks() {
  return {
    getDashboardData: async () => ({
      totals: { revenue: 12850 },
    }),
    getSocialConnectionData: async () => ({
      facebook: null,
      instagram: { connected: true },
    }),
    getPopularItemsData: async () => ({
      byRevenue: [
        {
          name: "Spicy Rigatoni",
          revenue: 1840,
          count: 92,
          trend: "up",
          trendPercent: 18,
        },
      ],
    }),
    getCustomerFeedbackData: async () => ({
      stats: {
        averageRating: 4.1,
        totalFeedback: 14,
      },
      recentFeedback: [
        {
          rating: 3,
          comment: "Phones are slow during rush hour.",
        },
      ],
    }),
    getBusyHourPredictionsData: async () => ({
      busiestDay: {
        day: "Friday",
        orders: 67,
      },
      busiestHour: {
        hour: "7 PM",
      },
      predictions: [
        {
          dayName: "Friday",
          predictedOrders: 61,
        },
      ],
    }),
    getMissedCallRecoveryMetrics: async () => ({
      totalMissedCalls: 18,
      convertedToOrders: 4,
      conversionRate: 22,
      revenueRecovered: 460,
    }),
    getOrderSourcesData: async () => [
      {
        source: "Direct",
        percentage: 63,
        count: 118,
      },
      {
        source: "Google",
        percentage: 22,
        count: 41,
      },
    ],
  };
}

function installAiEmployeeMocks(fakeAdmin) {
  setWebModuleMocks({
    "/supabase/admin": {
      createAdminClient: () => fakeAdmin.client,
    },
    "/dashboard/query-loaders": buildSignalMocks(),
    "/ai-employee/config": {
      getAiEmployeeModelConfig: () => ({
        hasOpenRouterKey: false,
        provider: "openrouter",
        planningModel: "openai/gpt-5.4-mini",
        memoryModel: "google/gemini-3.1-flash-lite-preview",
      }),
      isAiEmployeeEnabled: () => true,
    },
    "/ai-employee/openrouter": {
      completeOpenRouterJson: async () => {
        throw new Error("OpenRouter JSON should not be called in deterministic tests");
      },
      completeOpenRouterText: async () => {
        throw new Error("OpenRouter text should not be called in deterministic tests");
      },
    },
    "/ai-employee/context": {
      getAiEmployeeApiContext: async () => {
        throw new Error("API context mock should not be used in service tests");
      },
      getAiEmployeePageContext: async () => {
        throw new Error("Page context mock should not be used in service tests");
      },
    },
  });
}

async function loadServiceModule() {
  return import(serviceModuleUrl);
}

test("AI Employee refresh writes restaurant-scoped signal and recommendation memories when persistence succeeds", async () => {
  const fakeAdmin = createAiEmployeeFakeAdmin();
  installAiEmployeeMocks(fakeAdmin);
  const service = await loadServiceModule();

  const result = await service.runAiEmployeeOverviewSignalSummary({
    context: baseContext,
    requestId: "req-refresh-memory-success",
    triggerSource: "manual_refresh",
    goalSummary: "Refresh the operator console.",
  });

  assert.equal(result.status, "completed");
  assert.equal(fakeAdmin.state.tables.ai_employee_runs[0].status, "completed");
  assert.equal(
    fakeAdmin.state.tables.ai_employee_memories.some(
      (entry) => entry.source_type === "dashboard_signal_snapshot"
    ),
    true
  );
  assert.equal(
    fakeAdmin.state.tables.ai_employee_memories.some(
      (entry) => entry.source_type === "recommendation"
    ),
    true
  );
});

test("AI Employee refresh stays completed and returns success even when memory persistence fails", async () => {
  const fakeAdmin = createAiEmployeeFakeAdmin();
  fakeAdmin.state.failures.memoryUpsertError = new Error(
    "duplicate key value violates unique constraint"
  );
  installAiEmployeeMocks(fakeAdmin);
  const service = await loadServiceModule();

  const result = await service.runAiEmployeeOverviewSignalSummary({
    context: baseContext,
    requestId: "req-refresh-memory-failure",
    triggerSource: "manual_refresh",
    goalSummary: "Refresh the operator console.",
  });

  assert.equal(result.status, "completed");
  assert.equal(fakeAdmin.state.tables.ai_employee_runs.length, 1);
  assert.equal(fakeAdmin.state.tables.ai_employee_runs[0].status, "completed");
  assert.equal(fakeAdmin.state.tables.ai_employee_runs[0].error_code, null);
  assert.equal(fakeAdmin.state.tables.ai_employee_memories.length, 0);
  assert.equal(
    fakeAdmin.state.tables.ai_employee_action_logs.some(
      (entry) => entry.entry_type === "run_failed"
    ),
    false
  );
});

test("AI Employee refresh reuses the existing memory namespace when a concurrent insert loses the race", async () => {
  const fakeAdmin = createAiEmployeeFakeAdmin({
    failures: {
      memoryNamespaceSelectMissesRemaining: 1,
      memoryNamespaceInsertError: {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "ai_employee_memory_namespaces_restaurant_unique"',
      },
    },
  });
  fakeAdmin.seed("ai_employee_memory_namespaces", {
    restaurant_id: baseContext.restaurantId,
    planning_model_provider: "openrouter",
    planning_model_name: "openai/gpt-5.4-mini",
    memory_model_provider: "openrouter",
    memory_model_name: "google/gemini-3.1-flash-lite-preview",
  });
  installAiEmployeeMocks(fakeAdmin);
  const service = await loadServiceModule();

  const result = await service.runAiEmployeeOverviewSignalSummary({
    context: baseContext,
    requestId: "req-refresh-namespace-race",
    triggerSource: "manual_refresh",
    goalSummary: "Refresh after a concurrent namespace insert.",
  });

  assert.equal(result.status, "completed");
  assert.equal(
    fakeAdmin.state.tables.ai_employee_memory_namespaces.length,
    1
  );
  assert.equal(
    fakeAdmin.state.tables.ai_employee_runs[0].status,
    "completed"
  );
});

test("AI Employee dismiss keeps the recommendation dismissed when memory persistence fails", async () => {
  const fakeAdmin = createAiEmployeeFakeAdmin();
  installAiEmployeeMocks(fakeAdmin);
  const service = await loadServiceModule();

  const run = await service.runAiEmployeeOverviewSignalSummary({
    context: baseContext,
    requestId: "req-dismiss-seed",
    triggerSource: "manual_refresh",
  });

  const seededRecommendation = fakeAdmin.state.tables.ai_employee_recommendations[0];
  assert.ok(seededRecommendation);

  fakeAdmin.state.failures.memoryUpsertError = new Error(
    "memory write failed after dismiss"
  );

  const result = await service.dismissAiEmployeeRecommendation({
    context: baseContext,
    recommendationId: seededRecommendation.id,
    requestId: "req-dismiss",
  });

  assert.deepEqual(result, {
    success: true,
    request_id: "req-dismiss",
  });
  assert.equal(
    fakeAdmin.state.tables.ai_employee_recommendations[0].status,
    "dismissed"
  );
  assert.equal(
    fakeAdmin.state.tables.ai_employee_action_logs.some(
      (entry) =>
        entry.entry_type === "recommendation_dismissed" &&
        String(entry.metadata?.request_id) === "req-dismiss"
    ),
    true
  );
});

test("AI Employee synthetic approvals record approval events and remain execution-blocked even if memory persistence fails", async () => {
  const fakeAdmin = createAiEmployeeFakeAdmin();
  installAiEmployeeMocks(fakeAdmin);
  const service = await loadServiceModule();

  const run = await service.runAiEmployeeOverviewSignalSummary({
    context: baseContext,
    requestId: "req-approval-seed",
    triggerSource: "manual_refresh",
  });

  assert.equal(
    typeof service.createSyntheticAiEmployeeApprovalRequest,
    "function"
  );

  const approval = await service.createSyntheticAiEmployeeApprovalRequest({
    context: baseContext,
    requestId: "req-approval-create",
    runId: run.run_id,
    approvalType: "campaign_send",
    title: "Review outbound send boundary",
    summary: "This should stop at approval and never dispatch.",
    requestedChannels: ["sms"],
  });

  const consolePayload = await service.getAiEmployeeConsolePayload({
    context: baseContext,
    requestId: "req-console-after-approval",
  });
  assert.equal(consolePayload.pending_approvals.length, 1);
  assert.equal(consolePayload.pending_approvals[0].id, approval.id);

  fakeAdmin.state.failures.memoryUpsertError = new Error(
    "memory write failed after approval"
  );

  const decision = await service.decideAiEmployeeApproval({
    context: baseContext,
    approvalId: approval.id,
    decision: "approved",
    requestId: "req-approval-decide",
  });

  assert.deepEqual(decision, {
    success: true,
    request_id: "req-approval-decide",
    execution_blocked: true,
  });
  assert.equal(
    fakeAdmin.state.tables.ai_employee_approval_requests[0].status,
    "approved"
  );
  assert.equal(
    fakeAdmin.state.tables.ai_employee_action_logs.some(
      (entry) => entry.entry_type === "approval_requested"
    ),
    true
  );
  assert.equal(
    fakeAdmin.state.tables.ai_employee_action_logs.some(
      (entry) => entry.entry_type === "approval_decided"
    ),
    true
  );
});

test("AI Employee approval decisions do not report success when the approval row update fails", async () => {
  const fakeAdmin = createAiEmployeeFakeAdmin();
  installAiEmployeeMocks(fakeAdmin);
  const service = await loadServiceModule();

  const run = await service.runAiEmployeeOverviewSignalSummary({
    context: baseContext,
    requestId: "req-approval-update-seed",
    triggerSource: "manual_refresh",
  });

  const approval = await service.createSyntheticAiEmployeeApprovalRequest({
    context: baseContext,
    requestId: "req-approval-update-create",
    runId: run.run_id,
    approvalType: "campaign_send",
    title: "Approval update regression",
    summary: "The approval row must not stay pending after a reported success.",
  });

  fakeAdmin.state.failures.approvalRequestUpdateError = new Error(
    "approval update failed"
  );

  await assert.rejects(
    () =>
      service.decideAiEmployeeApproval({
        context: baseContext,
        approvalId: approval.id,
        decision: "approved",
        requestId: "req-approval-update-decide",
      }),
    /approval update failed/
  );

  assert.equal(
    fakeAdmin.state.tables.ai_employee_approval_requests[0].status,
    "pending"
  );
  assert.equal(
    fakeAdmin.state.tables.ai_employee_action_logs.some(
      (entry) => entry.entry_type === "approval_decided"
    ),
    false
  );
  assert.equal(
    fakeAdmin.state.tables.ai_employee_memories.some(
      (entry) => entry.source_type === "approval_decision"
    ),
    false
  );
});

test("AI Employee tenant-scoped reads do not leak runs, approvals, or chat rationale across restaurants", async () => {
  const fakeAdmin = createAiEmployeeFakeAdmin();
  installAiEmployeeMocks(fakeAdmin);
  const service = await loadServiceModule();

  const run = await service.runAiEmployeeOverviewSignalSummary({
    context: baseContext,
    requestId: "req-tenant-seed",
    triggerSource: "manual_refresh",
  });

  const approval = await service.createSyntheticAiEmployeeApprovalRequest({
    context: baseContext,
    requestId: "req-tenant-approval-create",
    runId: run.run_id,
    approvalType: "campaign_send",
    title: "Tenant test approval",
    summary: "Should not be accessible cross-restaurant.",
  });

  const otherRestaurantContext = {
    ...baseContext,
    userId: "user-2",
    restaurantId: "restaurant-2",
    restaurantName: "Other Restaurant",
    facebookConnected: true,
    instagramConnected: true,
  };

  const runDetail = await service.getAiEmployeeRunDetail({
    context: otherRestaurantContext,
    runId: run.run_id,
    requestId: "req-tenant-run-detail",
  });
  assert.equal(runDetail, null);

  const approvalDecision = await service.decideAiEmployeeApproval({
    context: otherRestaurantContext,
    approvalId: approval.id,
    decision: "approved",
    requestId: "req-tenant-approval-decision",
  });
  assert.equal(approvalDecision, null);

  const chatReply = await service.answerAiEmployeeChat({
    context: otherRestaurantContext,
    chat: {
      message: "Why is this the top priority?",
      requestId: "req-tenant-chat",
    },
  });
  assert.equal(
    chatReply.reply.includes("Spicy Rigatoni"),
    false
  );
  assert.equal(
    chatReply.provenance.some((item) => item.includes("recommendation")),
    false
  );
});
