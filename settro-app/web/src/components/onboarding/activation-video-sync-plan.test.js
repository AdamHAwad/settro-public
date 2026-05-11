const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeVideoIdentity,
  resolveActivationVideoSyncPlan,
} = require("./activation-video-sync-plan.js");

function buildProject(overrides = {}) {
  return {
    id: "project-1",
    status: "ready",
    preview_video_url: "/storage/video.mp4?signature=first",
    last_generation: {
      status: "succeeded",
      source_video_path: "storage/video.mp4",
    },
    ...overrides,
  };
}

test("keeps the rendered preview URL stable when only the signed query string changes", () => {
  const firstUrl = "/storage/video.mp4?signature=first";
  const secondUrl = "/storage/video.mp4?signature=second";

  const plan = resolveActivationVideoSyncPlan({
    project: buildProject({
      preview_video_url: secondUrl,
    }),
    currentActivation: {
      activation_studio_project_id: "project-1",
      video_status: "succeeded",
      video_skip_reason: null,
    },
    currentRenderVideoUrl: firstUrl,
  });

  assert.equal(normalizeVideoIdentity(firstUrl), normalizeVideoIdentity(secondUrl));
  assert.equal(
    plan.nextRenderVideoUrl,
    firstUrl,
    "the Step 3 player should keep the current src for the same underlying video"
  );
});

test("does not repersist the activation state when Step 3 is already succeeded for the same project", () => {
  const plan = resolveActivationVideoSyncPlan({
    project: buildProject(),
    currentActivation: {
      activation_studio_project_id: "project-1",
      video_status: "succeeded",
      video_skip_reason: null,
    },
    currentRenderVideoUrl: "/storage/video.mp4?signature=first",
  });

  assert.equal(
    plan.activationUpdate,
    null,
    "success should not trigger another activation update when nothing meaningful changed"
  );
});

test("stops polling once a preview video is available, even if the project status has not been normalized yet", () => {
  const plan = resolveActivationVideoSyncPlan({
    project: buildProject({
      status: "generating",
      preview_video_url: "/storage/video.mp4?signature=first",
    }),
    currentActivation: {
      activation_studio_project_id: "project-1",
      video_status: "succeeded",
      video_skip_reason: null,
    },
    currentRenderVideoUrl: "/storage/video.mp4?signature=first",
  });

  assert.equal(
    plan.shouldPoll,
    false,
    "preview success should stop background refreshes that reset playback"
  );
});

test("keeps polling while generation is still queued and there is no preview yet", () => {
  const plan = resolveActivationVideoSyncPlan({
    project: buildProject({
      status: "generating",
      preview_video_url: null,
      last_generation: {
        status: "processing",
        source_video_path: null,
      },
    }),
    currentActivation: {
      activation_studio_project_id: "project-1",
      video_status: "queued",
      video_skip_reason: null,
    },
    currentRenderVideoUrl: null,
  });

  assert.equal(plan.activationUpdate, null);
  assert.equal(plan.shouldPoll, true);
});

test("queued regeneration clears any stale preview acknowledgement before step 3 continues polling", () => {
  const plan = resolveActivationVideoSyncPlan({
    project: buildProject({
      status: "generating",
      preview_video_url: null,
      last_generation: {
        status: "processing",
        source_video_path: null,
      },
    }),
    currentActivation: {
      activation_studio_project_id: "project-1",
      video_status: "queued",
      video_skip_reason: null,
      video_preview_acknowledged: true,
    },
    currentRenderVideoUrl: null,
  });

  assert.deepEqual(plan.activationUpdate, {
    activation_studio_project_id: "project-1",
    video_status: "queued",
    video_preview_acknowledged: false,
  });
  assert.equal(plan.shouldPoll, true);
});
