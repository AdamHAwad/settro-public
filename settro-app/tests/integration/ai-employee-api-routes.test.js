import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  installWebModuleHooks,
  setWebModuleMocks,
} from "../helpers/web-module-hooks.mjs";

installWebModuleHooks();

const aiContext = {
  userId: "user-1",
  restaurantId: "restaurant-1",
  restaurantName: "Test Bistro",
  restaurantTimeZone: "America/New_York",
  subscriptionPlan: "pro",
  facebookConnected: true,
  instagramConnected: true,
};

function loadRoute(relativePath) {
  return import(
    pathToFileURL(path.resolve(process.cwd(), relativePath)).href
  );
}

function jsonRequest(url, body, headers = {}) {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-request-id": "test-route-request",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function installRouteMocks(serviceImpl) {
  setWebModuleMocks({
    "/ai-employee/context": {
      getAiEmployeeApiContext: async () => ({
        context: aiContext,
        supabase: {},
      }),
      getAiEmployeePageContext: async () => ({
        context: aiContext,
        supabase: {},
      }),
    },
    "/ai-employee/service": serviceImpl,
    "/supabase/admin": {
      createAdminClient: () => {
        throw new Error("admin client should not be used in route mocks");
      },
    },
    "/dashboard/query-loaders": {
      getDashboardData: async () => ({}),
      getSocialConnectionData: async () => ({}),
      getPopularItemsData: async () => ({ byRevenue: [] }),
      getCustomerFeedbackData: async () => ({
        stats: { averageRating: 0, totalFeedback: 0 },
        recentFeedback: [],
      }),
      getBusyHourPredictionsData: async () => ({
        busiestDay: null,
        busiestHour: null,
        predictions: [],
      }),
      getMissedCallRecoveryMetrics: async () => ({
        totalMissedCalls: 0,
        convertedToOrders: 0,
        conversionRate: 0,
        revenueRecovered: 0,
      }),
      getOrderSourcesData: async () => [],
    },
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
        throw new Error("unexpected openrouter json call");
      },
      completeOpenRouterText: async () => {
        throw new Error("unexpected openrouter text call");
      },
    },
  });
}

test("AI Employee runs route returns structured JSON when the analysis refresh throws", async () => {
  installRouteMocks({
    runAiEmployeeOverviewSignalSummary: async () => {
      throw new Error("memory crash");
    },
    dismissAiEmployeeRecommendation: async () => null,
    decideAiEmployeeApproval: async () => null,
    answerAiEmployeeChat: async () => ({
      reply: "unused",
      request_id: "unused",
      provenance: [],
    }),
  });

  const { POST } = await loadRoute("web/src/app/api/ai-employee/runs/route.ts");
  const response = await POST(
    jsonRequest("http://localhost:3001/api/ai-employee/runs", {
      playbook_type: "overview_signal_summary",
    })
  );

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("x-request-id"), "test-route-request");
  const payload = await response.json();
  assert.deepEqual(payload, {
    error: "AI Employee analysis refresh failed",
    code: "ai_employee_run_failed",
    request_id: "test-route-request",
  });
});

test("AI Employee dismiss route returns structured JSON when dismissal throws after lookup", async () => {
  installRouteMocks({
    runAiEmployeeOverviewSignalSummary: async () => ({
      run_id: "unused",
      request_id: "unused",
      status: "completed",
      recommendations: [],
      performance_signals: [],
      consulted_knowledge_sources: [],
    }),
    dismissAiEmployeeRecommendation: async () => {
      throw new Error("dismiss crash");
    },
    decideAiEmployeeApproval: async () => null,
    answerAiEmployeeChat: async () => ({
      reply: "unused",
      request_id: "unused",
      provenance: [],
    }),
  });

  const { POST } = await loadRoute(
    "web/src/app/api/ai-employee/recommendations/[id]/dismiss/route.ts"
  );
  const response = await POST(
    jsonRequest(
      "http://localhost:3001/api/ai-employee/recommendations/rec-1/dismiss",
      {}
    ),
    { params: Promise.resolve({ id: "rec-1" }) }
  );

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("x-request-id"), "test-route-request");
  const payload = await response.json();
  assert.deepEqual(payload, {
    error: "AI Employee recommendation dismissal failed",
    code: "ai_employee_dismiss_failed",
    request_id: "test-route-request",
  });
});

test("AI Employee approval decision route returns structured JSON and preserves execution-blocked responses", async () => {
  installRouteMocks({
    runAiEmployeeOverviewSignalSummary: async () => ({
      run_id: "unused",
      request_id: "unused",
      status: "completed",
      recommendations: [],
      performance_signals: [],
      consulted_knowledge_sources: [],
    }),
    dismissAiEmployeeRecommendation: async () => null,
    decideAiEmployeeApproval: async () => ({
      success: true,
      request_id: "test-route-request",
      execution_blocked: true,
    }),
    answerAiEmployeeChat: async () => ({
      reply: "unused",
      request_id: "unused",
      provenance: [],
    }),
  });

  const { POST } = await loadRoute(
    "web/src/app/api/ai-employee/approvals/[id]/decision/route.ts"
  );
  const response = await POST(
    jsonRequest(
      "http://localhost:3001/api/ai-employee/approvals/app-1/decision",
      { decision: "approved" }
    ),
    { params: Promise.resolve({ id: "app-1" }) }
  );

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload, {
    success: true,
    request_id: "test-route-request",
    execution_blocked: true,
  });
});

test("AI Employee approval decision route returns structured JSON when the approval update fails", async () => {
  installRouteMocks({
    runAiEmployeeOverviewSignalSummary: async () => ({
      run_id: "unused",
      request_id: "unused",
      status: "completed",
      recommendations: [],
      performance_signals: [],
      consulted_knowledge_sources: [],
    }),
    dismissAiEmployeeRecommendation: async () => null,
    decideAiEmployeeApproval: async () => {
      throw new Error("approval update failed");
    },
    answerAiEmployeeChat: async () => ({
      reply: "unused",
      request_id: "unused",
      provenance: [],
    }),
  });

  const { POST } = await loadRoute(
    "web/src/app/api/ai-employee/approvals/[id]/decision/route.ts"
  );
  const response = await POST(
    jsonRequest(
      "http://localhost:3001/api/ai-employee/approvals/app-1/decision",
      { decision: "approved" }
    ),
    { params: Promise.resolve({ id: "app-1" }) }
  );

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("x-request-id"), "test-route-request");
  const payload = await response.json();
  assert.deepEqual(payload, {
    error: "AI Employee approval decision failed",
    code: "ai_employee_approval_decision_failed",
    request_id: "test-route-request",
  });
});

test("AI Employee chat route returns structured JSON when chat fails", async () => {
  installRouteMocks({
    runAiEmployeeOverviewSignalSummary: async () => ({
      run_id: "unused",
      request_id: "unused",
      status: "completed",
      recommendations: [],
      performance_signals: [],
      consulted_knowledge_sources: [],
    }),
    dismissAiEmployeeRecommendation: async () => null,
    decideAiEmployeeApproval: async () => null,
    answerAiEmployeeChat: async () => {
      throw new Error("chat crash");
    },
  });

  const { POST } = await loadRoute("web/src/app/api/ai-employee/chat/route.ts");
  const response = await POST(
    jsonRequest("http://localhost:3001/api/ai-employee/chat", {
      message: "Why is this the top priority?",
    })
  );

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("x-request-id"), "test-route-request");
  const payload = await response.json();
  assert.deepEqual(payload, {
    error: "AI Employee chat failed",
    code: "ai_employee_chat_failed",
    request_id: "test-route-request",
  });
});
