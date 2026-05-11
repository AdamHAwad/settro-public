import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  installWebModuleHooks,
  setWebModuleMocks,
} from "../helpers/web-module-hooks.mjs";

installWebModuleHooks();
const ORIGINAL_FETCH = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

const APP_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

function loadRoute(relativePath) {
  return import(pathToFileURL(path.resolve(APP_ROOT, relativePath)).href);
}

function jsonRequest(url, body) {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function createCreativePackage(overrides = {}) {
  const mainPrompt = [
    "Create one 9.0s 9:16 vertical restaurant billion-dollar food commercial from the provided first-frame image.",
    "Optimization policy: maximize engagement, retention, and appetite payoff while protecting first-frame continuity and physical realism.",
    "Dish continuity lock: the same birria taco, same ingredients, same plating family, and same restaurant context across the full 9.0 seconds.",
    "Concept summary: Open on the exact first frame, build through one coherent food story, and finish on a premium hero hold.",
    "Premium production target: billion-dollar food-ad polish, intentional cinematic framing, precise sensory detail, and addictive pacing.",
    "Moderate expansion only from the first-frame image. Keep all invented motion plausible for this dish and setting.",
    "Trend signals: clean reveal continuity.",
    "Beat map:",
    "0.0-1.2s: Hook with a scroll-stopping reveal of birria taco. Camera: tight hero reveal. Motion: snap into focus with immediate appetite payoff. Sensory goal: glossy braised meat. Conversion role: hook.",
    "Hard bans: no readable text, letters, numbers, logos, watermarks, subtitles, UI, packaging labels, or in-frame CTA text.",
    "Hard bans: no visible faces, eyes, or full heads. Hands, forearms, and mouths only when interacting with food.",
    "Do not drift into unrelated dishes, unsupported ingredients, or impossible food transformations.",
  ].join("\n");

  return {
    ready_to_generate: true,
    seedance_planning_canon: {
      compiler_version: "seedance_2_0_compiler_v8",
      planner_version: "seedance_creative_director_v4",
      needs_clarification: false,
    },
    generation_package: {
      compiler_version: "seedance_2_0_compiler_v8",
      planner_version: "seedance_creative_director_v4",
      render_strategy: "agentic_production_brief",
      main_prompt: mainPrompt,
    },
    overlay_headline_draft: "Order direct tonight",
    overlay_supporting_draft: "Birria taco • ASMR Texture",
    ...overrides,
  };
}

function createBundle(overrides = {}) {
  const {
    project: projectOverrides = {},
    restaurant: restaurantOverrides = {},
    channelConnections: channelConnectionOverrides = null,
    ...restOverrides
  } = overrides;

  return {
    admin: {},
    project: {
      id: "project-1",
      restaurant_id: "restaurant-1",
      input_image_path: "restaurant-1/project-1/input.jpg",
      status: "draft",
      caption: "",
      overlay_text: "",
      creative_package: null,
      ...projectOverrides,
    },
    restaurant: {
      id: "restaurant-1",
      name: "Birria House",
      ...restaurantOverrides,
    },
    menuCache: null,
    lastGeneration: null,
    publications: [],
    agentMessages: [],
    channelConnections: channelConnectionOverrides || {
      instagram: true,
      facebook: true,
    },
    websiteImport: null,
    projectHistory: [],
    performancePriors: [],
    metaInsightsAvailable: false,
    capabilityNotes: [],
    ...restOverrides,
  };
}

function installStudioRouteMocks(overrides = {}) {
  const state = {
    updateCalls: [],
    replaceCalls: [],
    appendCalls: [],
    buildCreativePackageInput: null,
    logCalls: [],
    backendCalls: [],
  };

  const defaultCreativePackage = createCreativePackage();
  const bundleFactory = () => createBundle(overrides.bundle);

  globalThis.fetch = async (url, init) => {
    state.backendCalls.push({
      url: String(url),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    if (typeof overrides.fetchImpl === "function") {
      return overrides.fetchImpl(url, init);
    }
    return new Response(
      JSON.stringify({
        status: "queued",
        jobId: "job-1",
        requestId: "request-1",
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  setWebModuleMocks({
    "/studio-shared": {
      buildStudioAgentOwnerFacingError: (error, fallbackMessage) => {
        const code =
          error && typeof error === "object" && "code" in error
            ? String(error.code || "").trim().toLowerCase()
            : "";
        const message =
          error instanceof Error ? error.message.trim().toLowerCase() : "";
        const combined = `${code} ${message}`.trim();
        if (
          combined.includes("studio_agent_creative_plan") ||
          combined.includes("studio agent creative planner") ||
          combined.includes("openrouter creative planner")
        ) {
          return "Studio Agent hit a temporary planning issue. Please try again.";
        }
        return error instanceof Error ? error.message : fallbackMessage;
      },
      getStudioContext: async () => ({
        context: {
          restaurantId: "restaurant-1",
          quota: { used: 0, weeklyCap: 10 },
          plan: "pro",
        },
      }),
      isStudioEnabled: () => true,
      signStoragePath: async () => "https://cdn.example/input.jpg",
      ...(overrides.shared || {}),
    },
    "/studio-agent": {
      analyzeStudioImage: async () => ({
        subject_name: "Birria taco",
        dish_type: "Birria taco",
        summary: "Birria taco close-up",
      }),
      buildCreativePackage: (input) => {
        state.buildCreativePackageInput = input;
        return overrides.creativePackage || defaultCreativePackage;
      },
      buildRestaurantContextSnapshot: () => ({
        summary: "Birria House context",
        restaurant_name: "Birria House",
      }),
      buildStudioAgentMessage: (input) => ({
        id: `${input.role}-${input.content}`,
        project_id: input.projectId,
        restaurant_id: input.restaurantId,
        role: input.role,
        message_type: input.messageType || "message",
        content: input.content,
        chips: input.chips || [],
        question_id: input.questionId || null,
        action_id: input.actionId || null,
        action_label: input.actionLabel || null,
        metadata: input.metadata || null,
        created_at: "2026-04-06T12:00:00.000Z",
      }),
      createStudioTrendCacheAdapter: () => ({
        get: async () => null,
        set: async () => null,
      }),
      fetchTrendSignals: async () => ({
        cache_key: "trend-cache",
        retrieval_mode: "cache_only",
        signals: ["hero plate lock-off"],
        notes: [],
      }),
      planConversation: async () => ({
        ready_to_generate: true,
        assistant_message: {
          content: "Ready when you want me to generate.",
          chips: ["Generate"],
          question_id: "creative_refinement",
          action_id: "generate",
          action_label: "Generate",
          metadata: {
            selected_concept_id: "concept_primary",
          },
        },
      }),
      rankCreativePlaybookStrategies: () => [
        { id: "asmr_texture", label: "ASMR Texture", score: 1.2 },
      ],
      ...(overrides.agent || {}),
    },
    "/studio-agent-server": {
      appendStudioAgentMessages: async ({ messages }) => {
        state.appendCalls.push(messages);
      },
      enrichStudioAgentProjectResponse: async (bundle) => ({
        projectId: bundle.project.id,
        agentStatus: bundle.project.agent_status,
        creativePackage: bundle.project.creative_package,
        agentErrorMessage: bundle.project.agent_error_message || null,
        agentMessages: bundle.agentMessages,
      }),
      loadStudioAgentProjectBundle: async () => bundleFactory(),
      loadStudioAgentResponseBundle: async () => bundleFactory(),
      logStudioDirectorLifecycle: (...args) => {
        state.logCalls.push(args);
      },
      replaceStudioAgentMessages: async ({ messages }) => {
        state.replaceCalls.push(messages);
      },
      updateStudioAgentProject: async ({ updates }) => {
        state.updateCalls.push(updates);
        return {
          ...bundleFactory().project,
          ...updates,
        };
      },
      ...(overrides.server || {}),
    },
    "/runtime-urls": {
      getBackendApiBaseUrl: () => "http://backend.test",
      ...(overrides.runtimeUrls || {}),
    },
  });

  return state;
}

test("/agent/start seeds in-progress startup state and queues work instead of planning inline", async () => {
  const state = installStudioRouteMocks();
  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/start/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/start", {
      businessObjective: "Drive direct orders",
    }),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  assert.equal(response.status, 200);
  assert.equal(state.updateCalls.length, 1);
  assert.equal(state.updateCalls[0].agent_status, "analyzing");
  assert.equal(state.updateCalls[0].agent_error_code, null);
  assert.equal(state.updateCalls[0].creative_package, null);
  assert.equal(state.replaceCalls.length, 1);
  assert.equal(
    state.replaceCalls[0].some((message) => message.content === "Analyzing image"),
    true
  );
  assert.equal(
    state.replaceCalls[0].some((message) => message.content === "Planning concept"),
    true
  );
  assert.equal(state.buildCreativePackageInput, null);
  assert.equal(state.backendCalls.length, 1);
  assert.equal(state.backendCalls[0].url, "http://backend.test/studio/agent/start");
  assert.equal(state.backendCalls[0].body.projectId, "project-1");
  assert.equal(
    typeof state.backendCalls[0].body.startupToken === "string" &&
      state.backendCalls[0].body.startupToken.length > 0,
    true
  );
});

test("/agent/start returns the current project without enqueuing duplicate work while startup is already running", async () => {
  const state = installStudioRouteMocks({
    bundle: {
      project: {
        agent_status: "collecting",
        agent_status_updated_at: "2026-04-06T12:00:00.000Z",
      },
      agentMessages: [
        {
          id: "system-1",
          role: "system",
          message_type: "status",
          content: "Planning concept",
        },
      ],
    },
  });
  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/start/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/start", {
      businessObjective: "Drive direct orders",
    }),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  assert.equal(response.status, 200);
  assert.equal(state.updateCalls.length, 0);
  assert.equal(state.replaceCalls.length, 0);
  assert.equal(state.backendCalls.length, 0);
});

test("/agent/start returns the winning in-progress startup when a concurrent request already claimed the startup token", async () => {
  let state;
  let loadCount = 0;
  const winningProject = {
    ...createBundle().project,
    agent_status: "analyzing",
    agent_status_updated_at: "2026-04-17T20:06:44.830Z",
    updated_at: "2026-04-17T20:06:44.830Z",
  };
  const winningTranscript = [
    {
      id: "system-1",
      role: "system",
      message_type: "status",
      content: "Analyzing image",
    },
  ];

  state = installStudioRouteMocks({
    server: {
      loadStudioAgentResponseBundle: async () => {
        loadCount += 1;
        if (loadCount === 1) {
          return createBundle({
            project: {
              agent_status: "idle",
              agent_status_updated_at: "2026-04-17T20:06:40.000Z",
              updated_at: "2026-04-17T20:06:40.000Z",
            },
            agentMessages: [],
          });
        }

        return {
          ...createBundle(),
          project: winningProject,
          agentMessages: winningTranscript,
        };
      },
      updateStudioAgentProject: async (input) => {
        state.updateCalls.push(input);
        return null;
      },
    },
  });

  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/start/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/start", {
      businessObjective: "Drive direct orders",
    }),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(loadCount, 2);
  assert.equal(state.updateCalls.length, 1);
  assert.equal(state.updateCalls[0].expectedUpdatedAt, "2026-04-17T20:06:40.000Z");
  assert.equal(state.replaceCalls.length, 0);
  assert.equal(state.backendCalls.length, 0);
  assert.equal(payload.project.agentStatus, "analyzing");
  assert.equal(payload.project.agentMessages.length, 1);
  assert.equal(payload.project.agentMessages[0].content, "Analyzing image");
});

test("/agent/start restart preserves the previous successful transcript while the async replanning job runs", async () => {
  let state;
  const currentProject = {
    ...createBundle().project,
    agent_status: "ready_to_generate",
    creative_package: createCreativePackage(),
    source_context_snapshot: {
      summary: "Birria House context",
    },
  };
  const existingTranscript = [
    {
      id: "assistant-1",
      role: "assistant",
      message_type: "action",
      content: "Generate when you're ready.",
      question_id: null,
    },
  ];
  state = installStudioRouteMocks({
    server: {
      loadStudioAgentResponseBundle: async () => ({
        ...createBundle(),
        project: currentProject,
        agentMessages: existingTranscript,
      }),
      updateStudioAgentProject: async ({ updates }) => {
        state.updateCalls.push(updates);
        Object.assign(currentProject, updates);
        return currentProject;
      },
    },
  });

  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/start/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/start", {
      businessObjective: "Drive direct orders",
      restart: true,
    }),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(state.updateCalls[0].agent_status, "analyzing");
  assert.equal(state.replaceCalls.length, 0);
  assert.equal(state.backendCalls.length, 1);
  assert.equal(payload.project.agentMessages.length, 1);
  assert.equal(payload.project.agentMessages[0].content, "Generate when you're ready.");
});

test("/agent/start rolls seeded startup state back cleanly when enqueueing fails", async () => {
  let state;
  const currentProject = {
    ...createBundle().project,
    agent_status: "idle",
  };
  state = installStudioRouteMocks({
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ error: "Failed to queue startup job" }),
        {
          status: 500,
          headers: { "content-type": "application/json" },
        }
      ),
    server: {
      loadStudioAgentResponseBundle: async () => ({
        ...createBundle(),
        project: currentProject,
        agentMessages: [],
      }),
      updateStudioAgentProject: async ({ updates }) => {
        state.updateCalls.push(updates);
        Object.assign(currentProject, updates);
        return currentProject;
      },
    },
  });

  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/start/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/start", {
      businessObjective: "Drive direct orders",
    }),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  const payload = await response.json();
  assert.equal(response.status, 500);
  assert.equal(payload.code, "studio_agent_start_failed");
  assert.equal(state.updateCalls[0].agent_status, "analyzing");
  assert.equal(state.updateCalls.at(-1).agent_status, "idle");
  assert.equal(state.replaceCalls.length, 2);
  assert.deepEqual(state.replaceCalls.at(-1), []);
  assert.equal(currentProject.agent_status, "idle");
});

test("/agent/message rebuilds the canon without duplicating the latest user instruction", async () => {
  const reply = "Actually make it a slower birdseye assembly with a quiet bite payoff.";
  const state = installStudioRouteMocks({
    bundle: {
      project: {
        creative_package: {
          question_answers: {
            creative_refinement: "Make it fast and bold.",
          },
          image_analysis: {
            subject_name: "Birria taco",
            dish_type: "Birria taco",
          },
          trend_signals: {
            signals: ["hero plate lock-off"],
            notes: [],
          },
        },
        source_context_snapshot: {
          summary: "Birria House context",
        },
      },
      agentMessages: [
        {
          id: "assistant-1",
          role: "assistant",
          question_id: "creative_refinement",
          content: "What should I refine?",
        },
      ],
    },
  });

  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/message/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/message", {
      text: reply,
    }),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  assert.equal(response.status, 200);
  assert.equal(
    state.buildCreativePackageInput.existingCreativePackage.question_answers.creative_refinement,
    reply
  );
  assert.equal(
    state.buildCreativePackageInput.recentMessages.filter(
      (message) => message.role === "user" && message.content === reply
    ).length,
    1
  );
});

test("/agent/message hides internal creative planner failures behind a retryable owner-facing error", async () => {
  installStudioRouteMocks({
    bundle: {
      project: {
        creative_package: {
          question_answers: {},
          image_analysis: {
            subject_name: "Birria taco",
            dish_type: "Birria taco",
          },
          trend_signals: {
            signals: ["hero plate lock-off"],
            notes: [],
          },
        },
        source_context_snapshot: {
          summary: "Birria House context",
        },
      },
      agentMessages: [
        {
          id: "assistant-1",
          role: "assistant",
          question_id: "creative_refinement",
          content: "What should I refine?",
        },
      ],
    },
    agent: {
      buildCreativePackage: async () => {
        throw new Error(
          "Studio agent creative planner failed validation: schema_invalid: Studio agent creative planner returned invalid JSON"
        );
      },
    },
  });
  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/message/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/message", {
      text: "Make it moodier.",
    }),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  const payload = await response.json();
  assert.equal(response.status, 500);
  assert.equal(payload.code, "studio_agent_message_failed");
  assert.equal(
    payload.error,
    "Studio Agent hit a temporary planning issue. Please try again."
  );
  assert.equal(
    String(payload.error).includes("creative planner failed validation"),
    false
  );
});

test("/agent/generate rejects agent-ready projects that are missing the Seedance canon", async () => {
  installStudioRouteMocks({
    bundle: {
      project: {
        creative_package: {
          ready_to_generate: true,
          generation_package: {
            main_prompt: "Compiled prompt is present but canon is missing.",
          },
        },
      },
    },
  });

  const { POST } = await loadRoute(
    "web/src/app/api/studio/projects/[id]/agent/generate/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/generate", {}),
    { params: Promise.resolve({ id: "project-1" }) }
  );

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: "The Studio agent is not ready to generate yet.",
    code: "studio_agent_not_ready",
  });
});

test("/agent/generate queues backend generation only when the canon-backed prompt is present", async () => {
  const state = installStudioRouteMocks({
    bundle: {
      project: {
        creative_package: createCreativePackage(),
      },
    },
  });
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    state.backendCalls.push({
      url: String(url),
      body: JSON.parse(String(init?.body || "{}")),
    });
    return new Response(
      JSON.stringify({
        jobId: "job-1",
        requestId: "req-1",
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      }
    );
  };

  try {
    const { POST } = await loadRoute(
      "web/src/app/api/studio/projects/[id]/agent/generate/route.ts"
    );

    const response = await POST(
      jsonRequest("http://localhost:3001/api/studio/projects/project-1/agent/generate", {}),
      { params: Promise.resolve({ id: "project-1" }) }
    );

    assert.equal(response.status, 200);
    assert.equal(state.backendCalls.length, 1);
    assert.equal(state.backendCalls[0].url, "http://backend.test/studio/generate");
    assert.deepEqual(state.backendCalls[0].body, {
      projectId: "project-1",
    });
  } finally {
    global.fetch = originalFetch;
  }
});
