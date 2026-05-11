import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const APP_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

const serviceModule = await import(
  pathToFileURL(
    path.resolve(APP_ROOT, "src/services/studio-agent-start-service.js")
  ).href
);

const {
  handleStudioAgentStartJob,
  __studioAgentStartServiceTest,
} = serviceModule;

test("startup service resolves shared web module exports from a CommonJS-shaped namespace", () => {
  const analyzeStudioImage = () => "ok";
  const resolved = __studioAgentStartServiceTest.resolveInteropModuleExports({
    default: {
      analyzeStudioImage,
    },
  });

  assert.equal(resolved.analyzeStudioImage, analyzeStudioImage);
});

test("startup service fails clearly when a required shared export is missing", () => {
  assert.throws(
    () =>
      __studioAgentStartServiceTest.getRequiredModuleFunction(
        {},
        "analyzeStudioImage",
        "../../web/src/lib/studio-agent.js"
      ),
    /requires analyzeStudioImage/
  );
});

function createProject(overrides = {}) {
  return {
    id: "project-1",
    restaurant_id: "restaurant-1",
    input_image_path: "restaurant-1/project-1/input.jpg",
    status: "draft",
    agent_status: "analyzing",
    agent_error_code: null,
    agent_error_message: null,
    agent_error_retryable: null,
    agent_status_updated_at: "2026-04-17T12:00:00.000Z",
    creative_package: null,
    source_context_snapshot: null,
    entry_image_source: "studio_upload",
    updated_at: "2026-04-17T12:00:00.000Z",
    ...overrides,
  };
}

function createSupabaseState(overrides = {}) {
  const project = createProject(overrides.project);
  return {
    projectUpdates: [],
    tables: {
      social_video_projects: [
        project,
        ...(overrides.historyProjects || []),
      ],
      restaurants: [
        {
          id: "restaurant-1",
          name: "Birria House",
          existing_website_url: "https://birria.example.com",
          website_slug: "birria-house",
          ordering_site_type: "square",
          scraped_brand_data: null,
          brand_logo_status: "missing",
          brand_logo_path: null,
          brand_logo_source_url: null,
          brand_logo_error: null,
          facebook_page_id: null,
          facebook_page_access_token: null,
          instagram_account_id: "instagram-1",
          instagram_access_token: "instagram-token",
          ...(overrides.restaurant || {}),
        },
      ],
      restaurant_menu_cache: overrides.menuCacheRows || [],
      social_video_project_messages: overrides.messages || [],
      social_video_generations: overrides.generations || [],
      social_video_publications: overrides.publications || [],
      studio_trend_cache: overrides.trendCacheRows || [],
    },
  };
}

function applyFilters(rows, filters) {
  return rows.filter((row) =>
    filters.every((filter) => {
      if (filter.type === "eq") {
        return valuesMatch(row[filter.column], filter.value);
      }
      if (filter.type === "neq") {
        return !valuesMatch(row[filter.column], filter.value);
      }
      if (filter.type === "in") {
        return filter.values.includes(row[filter.column]);
      }
      return true;
    })
  );
}

function normalizeTimestampValue(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  return new Date(parsed).toISOString();
}

function valuesMatch(left, right) {
  if (left === right) {
    return true;
  }

  const normalizedLeft = normalizeTimestampValue(left);
  const normalizedRight = normalizeTimestampValue(right);
  if (normalizedLeft && normalizedRight) {
    return normalizedLeft === normalizedRight;
  }

  return false;
}

class FakeQueryBuilder {
  constructor(state, table) {
    this.state = state;
    this.table = table;
    this.filters = [];
    this.sort = null;
    this.limitCount = null;
    this.mode = "select";
    this.updateValues = null;
  }

  select() {
    if (this.mode !== "update" && this.mode !== "delete") {
      this.mode = "select";
    }
    return this;
  }

  update(values) {
    this.mode = "update";
    this.updateValues = values;
    return this;
  }

  delete() {
    this.mode = "delete";
    return this;
  }

  insert(rows) {
    this.state.tables[this.table].push(...rows);
    return Promise.resolve({ data: rows, error: null });
  }

  upsert(entry) {
    const rows = this.state.tables[this.table];
    const index = rows.findIndex((row) => row.cache_key === entry.cache_key);
    if (index >= 0) {
      rows[index] = { ...rows[index], ...entry };
    } else {
      rows.push(entry);
    }
    return Promise.resolve({ data: entry, error: null });
  }

  eq(column, value) {
    this.filters.push({ type: "eq", column, value });
    return this;
  }

  neq(column, value) {
    this.filters.push({ type: "neq", column, value });
    return this;
  }

  in(column, values) {
    this.filters.push({ type: "in", column, values });
    return this;
  }

  order(column, options = {}) {
    this.sort = { column, ascending: options.ascending !== false };
    return this;
  }

  limit(count) {
    this.limitCount = count;
    return this;
  }

  single() {
    return this.execute({ single: true, allowMissing: false });
  }

  maybeSingle() {
    return this.execute({ single: true, allowMissing: true });
  }

  then(resolve, reject) {
    return this.execute({ single: false, allowMissing: false }).then(resolve, reject);
  }

  async execute({ single, allowMissing }) {
    const rows = this.state.tables[this.table];
    let filtered = applyFilters(rows, this.filters);

    if (this.sort) {
      const direction = this.sort.ascending ? 1 : -1;
      filtered = [...filtered].sort((left, right) =>
        left[this.sort.column] > right[this.sort.column] ? direction : -direction
      );
    } else {
      filtered = [...filtered];
    }

    if (this.limitCount != null) {
      filtered = filtered.slice(0, this.limitCount);
    }

    if (this.mode === "update") {
      const targetRows = applyFilters(rows, this.filters);
      if (targetRows.length === 0) {
        return { data: single ? null : [], error: null };
      }
      for (const row of targetRows) {
        Object.assign(row, this.updateValues);
        if (this.table === "social_video_projects") {
          this.state.projectUpdates.push({ ...this.updateValues });
        }
      }
      return { data: single ? targetRows[0] : targetRows, error: null };
    }

    if (this.mode === "delete") {
      this.state.tables[this.table] = rows.filter(
        (row) => !applyFilters([row], this.filters).length
      );
      return { data: null, error: null };
    }

    if (single) {
      if (filtered.length === 0) {
        return allowMissing
          ? { data: null, error: null }
          : { data: null, error: { message: "Not found" } };
      }
      return { data: filtered[0], error: null };
    }

    return { data: filtered, error: null };
  }
}

function createFakeSupabase(state) {
  return {
    from(table) {
      return new FakeQueryBuilder(state, table);
    },
    storage: {
      from() {
        return {
          createSignedUrl(path) {
            return Promise.resolve({
              data: { signedUrl: `https://cdn.example/${path}` },
              error: null,
            });
          },
        };
      },
    },
  };
}

function defaultDeps(overrides = {}) {
  return {
    analyzeStudioImage: async () => ({
      subject_name: "Birria taco",
      dish_type: "Birria taco",
      cuisine_clues: ["Mexican"],
      texture_signals: ["glossy braised meat"],
      plausible_motion_moments: ["slow pull-apart"],
      plating_style: "plate",
      visual_risks: [],
      confidence: 0.92,
      summary: "Birria taco close-up",
    }),
    buildCreativePackage: async () => ({
      ready_to_generate: true,
      question_answers: {
        business_objective: "Drive direct orders",
      },
      shot_plan: [
        {
          beat_id: "beat_1",
          start_sec: 0,
          end_sec: 3,
          intent: "Hook immediately",
        },
      ],
      overlay_headline_draft: "Order direct tonight",
      overlay_supporting_draft: "Birria taco",
      seedance_planning_canon: {
        compiler_version: "seedance_2_0_compiler_v8",
      },
      generation_package: {
        compiler_version: "seedance_2_0_compiler_v8",
        main_prompt: "Create one premium food reel.",
      },
    }),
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
      chips: input.chips || null,
      question_id: input.questionId || null,
      action_id: input.actionId || null,
      action_label: input.actionLabel || null,
      metadata: input.metadata || null,
      created_at: "2026-04-17T12:00:00.000Z",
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
    ...overrides,
  };
}

test.afterEach(() => {
  __studioAgentStartServiceTest.resetDependencies();
});

test("startup worker transitions analyzing -> collecting -> ready_to_generate and writes the transcript once", async () => {
  const state = createSupabaseState({
    messages: [
      {
        id: "system-analyzing",
        project_id: "project-1",
        restaurant_id: "restaurant-1",
        role: "system",
        message_type: "status",
        content: "Analyzing image",
      },
      {
        id: "system-planning",
        project_id: "project-1",
        restaurant_id: "restaurant-1",
        role: "system",
        message_type: "status",
        content: "Planning concept",
      },
    ],
  });

  __studioAgentStartServiceTest.setDependencies({
    getSupabaseAdmin: () => createFakeSupabase(state),
    ...defaultDeps(),
  });

  const result = await handleStudioAgentStartJob(
    {
      projectId: "project-1",
      locale: "en-US",
      startupToken: "2026-04-17T12:00:00.000Z",
      restoreAgentStatus: "idle",
      seededQuestionAnswers: {
        business_objective: "Drive direct orders",
      },
      seededBriefSummary: "Objective: Drive direct orders",
      selectedCreativeMode: null,
    },
    {
      requestId: "request-1",
      jobId: "job-1",
      queueAttempt: 1,
      queueMaxAttempts: 4,
      queueWillRetry: false,
    }
  );

  assert.equal(result.success, true);
  assert.equal(
    state.projectUpdates.some((update) => update.agent_status === "collecting"),
    true
  );
  assert.equal(
    state.projectUpdates.some((update) => update.agent_status === "ready_to_generate"),
    true
  );
  assert.equal(
    state.tables.social_video_projects[0].agent_status,
    "ready_to_generate"
  );
  assert.equal(
    state.tables.social_video_project_messages.some(
      (message) => message.role === "assistant" && message.action_id === "generate"
    ),
    true
  );
});

test("startup worker treats semantically equal UTC startup tokens as current", async () => {
  const state = createSupabaseState({
    project: {
      agent_status_updated_at: "2026-04-17T12:00:00.000+00:00",
      updated_at: "2026-04-17T12:00:00.000+00:00",
    },
    messages: [
      {
        id: "system-analyzing",
        project_id: "project-1",
        restaurant_id: "restaurant-1",
        role: "system",
        message_type: "status",
        content: "Analyzing image",
      },
      {
        id: "system-planning",
        project_id: "project-1",
        restaurant_id: "restaurant-1",
        role: "system",
        message_type: "status",
        content: "Planning concept",
      },
    ],
  });

  __studioAgentStartServiceTest.setDependencies({
    getSupabaseAdmin: () => createFakeSupabase(state),
    ...defaultDeps(),
  });

  const result = await handleStudioAgentStartJob(
    {
      projectId: "project-1",
      locale: "en-US",
      startupToken: "2026-04-17T12:00:00.000Z",
      restoreAgentStatus: "idle",
      seededQuestionAnswers: {},
      seededBriefSummary: null,
      selectedCreativeMode: null,
    },
    {
      requestId: "request-1",
      jobId: "job-1",
      queueAttempt: 1,
      queueMaxAttempts: 4,
      queueWillRetry: false,
    }
  );

  assert.equal(result.success, true);
  assert.equal(result.skipped, undefined);
  assert.equal(
    state.projectUpdates.some((update) => update.agent_status === "ready_to_generate"),
    true
  );
});

test("startup worker rethrows retryable transport failures while the queue still has retries left", async () => {
  const state = createSupabaseState();
  const transportError = new Error("upstream timeout");
  transportError.code = "ETIMEDOUT";

  __studioAgentStartServiceTest.setDependencies({
    getSupabaseAdmin: () => createFakeSupabase(state),
    ...defaultDeps({
      analyzeStudioImage: async () => {
        throw transportError;
      },
    }),
  });

  await assert.rejects(
    handleStudioAgentStartJob(
      {
        projectId: "project-1",
        locale: "en-US",
        startupToken: "2026-04-17T12:00:00.000Z",
        restoreAgentStatus: "idle",
        seededQuestionAnswers: {},
        seededBriefSummary: null,
        selectedCreativeMode: null,
      },
      {
        requestId: "request-1",
        jobId: "job-1",
        queueAttempt: 1,
        queueMaxAttempts: 4,
        queueWillRetry: true,
      }
    ),
    (error) => error === transportError
  );
});

test("startup worker persists explicit terminal failure metadata and clears placeholder-only transcripts", async () => {
  const state = createSupabaseState({
    messages: [
      {
        id: "system-analyzing",
        project_id: "project-1",
        restaurant_id: "restaurant-1",
        role: "system",
        message_type: "status",
        content: "Analyzing image",
      },
      {
        id: "system-planning",
        project_id: "project-1",
        restaurant_id: "restaurant-1",
        role: "system",
        message_type: "status",
        content: "Planning concept",
      },
    ],
  });

  __studioAgentStartServiceTest.setDependencies({
    getSupabaseAdmin: () => createFakeSupabase(state),
    ...defaultDeps({
      buildCreativePackage: async () => {
        throw new Error(
          "Studio agent creative planner failed validation: schema_invalid: Studio agent creative planner returned invalid JSON"
        );
      },
    }),
  });

  const result = await handleStudioAgentStartJob(
    {
      projectId: "project-1",
      locale: "en-US",
      startupToken: "2026-04-17T12:00:00.000Z",
      restoreAgentStatus: "idle",
      seededQuestionAnswers: {},
      seededBriefSummary: null,
      selectedCreativeMode: null,
    },
    {
      requestId: "request-1",
      jobId: "job-1",
      queueAttempt: 4,
      queueMaxAttempts: 4,
      queueWillRetry: false,
    }
  );

  assert.equal(result.success, false);
  assert.equal(state.tables.social_video_projects[0].agent_status, "idle");
  assert.equal(
    state.tables.social_video_projects[0].agent_error_message,
    "Studio Agent hit a temporary planning issue. Please try again."
  );
  assert.equal(state.tables.social_video_projects[0].agent_error_retryable, true);
  assert.deepEqual(state.tables.social_video_project_messages, []);
});

test("startup worker keeps live trend lookup off the critical startup path", async () => {
  const state = createSupabaseState();
  let receivedLiveLookup = "unset";

  __studioAgentStartServiceTest.setDependencies({
    getSupabaseAdmin: () => createFakeSupabase(state),
    ...defaultDeps({
      fetchTrendSignals: async (input) => {
        receivedLiveLookup = input.liveLookupFn;
        return {
          cache_key: "trend-cache",
          retrieval_mode: "cache_only",
          signals: ["hero plate lock-off"],
          notes: [],
        };
      },
    }),
  });

  const result = await handleStudioAgentStartJob(
    {
      projectId: "project-1",
      locale: "en-US",
      startupToken: "2026-04-17T12:00:00.000Z",
      restoreAgentStatus: "idle",
      seededQuestionAnswers: {},
      seededBriefSummary: null,
      selectedCreativeMode: null,
    },
    {
      requestId: "request-1",
      jobId: "job-1",
      queueAttempt: 1,
      queueMaxAttempts: 4,
      queueWillRetry: false,
    }
  );

  assert.equal(result.success, true);
  assert.equal(receivedLiveLookup, null);
});
