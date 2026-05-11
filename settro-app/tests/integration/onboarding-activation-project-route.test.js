import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  installWebModuleHooks,
  setWebModuleMocks,
} from "../helpers/web-module-hooks.mjs";

installWebModuleHooks();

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

function createAdminMock(state) {
  return {
    from(table) {
      if (table === "restaurants") {
        return {
          select() {
            return {
              eq(column, value) {
                assert.equal(column, "id");
                assert.equal(value, state.restaurant.id);
                return {
                  async single() {
                    return {
                      data: { ...state.restaurant },
                      error: null,
                    };
                  },
                };
              },
            };
          },
          update(payload) {
            return {
              eq(column, value) {
                assert.equal(column, "id");
                assert.equal(value, state.restaurant.id);
                state.restaurantUpdates.push(payload);
                state.restaurant = {
                  ...state.restaurant,
                  ...payload,
                };
                return {
                  error: null,
                };
              },
            };
          },
        };
      }

      if (table === "social_video_projects") {
        return {
          select() {
            const filters = {};
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              async maybeSingle() {
                const project =
                  Object.values(state.projects).find((candidate) =>
                    Object.entries(filters).every(([key, value]) => candidate[key] === value)
                  ) || null;
                return { data: project, error: null };
              },
            };
          },
          insert(payload) {
            state.projectInserts.push(payload);
            state.projects[payload.id] = { ...payload };
            return {
              select() {
                return {
                  async single() {
                    return {
                      data: { ...state.projects[payload.id] },
                      error: null,
                    };
                  },
                };
              },
            };
          },
          update(payload) {
            const filters = {};
            return {
              eq(column, value) {
                filters[column] = value;
                return this;
              },
              select() {
                return {
                  async single() {
                    const project =
                      Object.values(state.projects).find((candidate) =>
                        Object.entries(filters).every(([key, value]) => candidate[key] === value)
                      ) || null;
                    if (!project) {
                      return { data: null, error: new Error("project_not_found") };
                    }
                    const nextProject = {
                      ...project,
                      ...payload,
                    };
                    state.projectUpdates.push({ filters: { ...filters }, payload });
                    state.projects[nextProject.id] = nextProject;
                    return { data: nextProject, error: null };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "social_video_generations") {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              order() {
                return this;
              },
              limit() {
                return this;
              },
              async maybeSingle() {
                return { data: null, error: null };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };
}

function installRouteMocks(state) {
  setWebModuleMocks({
    "/supabase/admin": {
      createAdminClient: () => createAdminMock(state),
    },
    "/studio-shared": {
      getStudioContext: async () => ({
        context: {
          userId: "user-1",
          restaurantId: state.restaurant.id,
          quota: { used: 0, weeklyCap: 10 },
          plan: "growth",
        },
      }),
      isStudioEnabled: () => true,
      signStoragePath: async () => null,
    },
    "/project-image-import": {
      importProjectReferenceImage: async ({ projectId, imageUrl, target }) => {
        state.imageImports.push({ projectId, imageUrl, target });
        return {
          path: `restaurant-1/${projectId}/${target}.jpg`,
          sourceUrl: imageUrl,
        };
      },
    },
    "/mobile-flow-logging": {
      buildMobileFlowLogContext: () => ({}),
      logMobileFlowEvent: () => {},
      summarizeErrorForLogs: (error) =>
        error instanceof Error ? error.message : String(error || "unknown_error"),
    },
  });
}

function createState(overrides = {}) {
  return {
    restaurant: {
      id: "restaurant-1",
      scraped_brand_data: {
        activation: {
          selected_image_url: "https://images.example.com/food.jpg",
          ...overrides.activation,
        },
      },
    },
    projects: { ...(overrides.projects || {}) },
    imageImports: [],
    projectInserts: [],
    projectUpdates: [],
    restaurantUpdates: [],
  };
}

test("POST /api/onboarding/activation-project/start creates a linked Studio project, freezes only the selected food reference, and does not queue generation directly", async () => {
  const state = createState();
  installRouteMocks(state);
  const { POST } = await loadRoute(
    "web/src/app/api/onboarding/activation-project/start/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/onboarding/activation-project/start", {
      selected_image_url: "https://images.example.com/food.jpg",
      template_id: "default_studio",
    })
  );

  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(state.projectInserts.length, 1);
  assert.equal(state.imageImports.length, 1);
  assert.deepEqual(
    state.imageImports.map((entry) => entry.target),
    ["primary"]
  );
  assert.equal(state.projectUpdates.length, 1);
  assert.equal(
    "interior_image_path" in state.projectInserts[0],
    false
  );
  assert.equal(
    "interior_image_path" in state.projectUpdates[0].payload,
    false
  );
  assert.equal(
    state.restaurant.scraped_brand_data.activation.selected_image_url,
    "https://images.example.com/food.jpg"
  );
  assert.equal(
    state.restaurant.scraped_brand_data.activation.activation_studio_project_id,
    payload.projectId
  );
  assert.equal(state.restaurant.scraped_brand_data.activation.video_status, "queued");
  assert.equal(payload.status, "queued");
});

test("POST /api/onboarding/activation-project/start reuses the existing linked Studio project when one is already persisted", async () => {
  const existingProject = {
    id: "project-existing",
    restaurant_id: "restaurant-1",
    status: "draft",
    last_generation_id: null,
    input_image_path: "restaurant-1/project-existing/input.jpg",
  };
  const state = createState({
    activation: {
      activation_studio_project_id: existingProject.id,
    },
    projects: {
      [existingProject.id]: existingProject,
    },
  });
  installRouteMocks(state);
  const { POST } = await loadRoute(
    "web/src/app/api/onboarding/activation-project/start/route.ts"
  );

  const response = await POST(
    jsonRequest("http://localhost:3001/api/onboarding/activation-project/start", {
      selected_image_url: "https://images.example.com/food.jpg",
    })
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.projectId, existingProject.id);
  assert.equal(state.projectInserts.length, 0);
  assert.equal(state.imageImports.length, 0);
  assert.equal(
    state.restaurant.scraped_brand_data.activation.activation_studio_project_id,
    existingProject.id
  );
  assert.equal(state.restaurant.scraped_brand_data.activation.video_status, "queued");
});
