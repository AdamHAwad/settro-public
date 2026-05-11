function normalizeStatus(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeVideoIdentity(videoUrl) {
  if (!videoUrl) return null;

  try {
    const parsed = new URL(videoUrl, "http://localhost");
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    const noHash = videoUrl.split("#")[0] || videoUrl;
    return noHash.split("?")[0] || videoUrl;
  }
}

function buildActivationUpdateIfChanged(currentActivation, nextUpdate) {
  if (!nextUpdate) {
    return null;
  }

  const currentProjectId = currentActivation?.activation_studio_project_id ?? null;
  const currentVideoStatus = currentActivation?.video_status ?? null;
  const currentVideoSkipReason = currentActivation?.video_skip_reason ?? null;
  const currentVideoPreviewAcknowledged =
    currentActivation?.video_preview_acknowledged ?? false;
  const nextProjectId = nextUpdate.activation_studio_project_id ?? null;
  const nextVideoStatus = nextUpdate.video_status ?? null;
  const nextVideoSkipReason =
    Object.prototype.hasOwnProperty.call(nextUpdate, "video_skip_reason")
      ? nextUpdate.video_skip_reason ?? null
      : currentVideoSkipReason;
  const nextVideoPreviewAcknowledged =
    Object.prototype.hasOwnProperty.call(nextUpdate, "video_preview_acknowledged")
      ? nextUpdate.video_preview_acknowledged === true
      : currentVideoPreviewAcknowledged;

  if (
    currentProjectId === nextProjectId &&
    currentVideoStatus === nextVideoStatus &&
    currentVideoSkipReason === nextVideoSkipReason &&
    currentVideoPreviewAcknowledged === nextVideoPreviewAcknowledged
  ) {
    return null;
  }

  return nextUpdate;
}

function resolveActivationVideoSyncPlan({
  project,
  currentActivation,
  currentRenderVideoUrl,
}) {
  const generationStatus = normalizeStatus(project?.last_generation?.status);
  const previewSucceeded = Boolean(project?.preview_video_url) || generationStatus === "succeeded";
  const failed =
    project?.status === "failed" ||
    generationStatus === "failed" ||
    generationStatus === "timed_out";
  const incomingVideoUrl = project?.preview_video_url || null;
  const incomingVideoIdentity = normalizeVideoIdentity(incomingVideoUrl);
  const currentRenderIdentity = normalizeVideoIdentity(currentRenderVideoUrl || null);
  let activationUpdate = null;
  let resolvedVideoStatus = null;

  if (previewSucceeded) {
    resolvedVideoStatus = "succeeded";
    activationUpdate = buildActivationUpdateIfChanged(currentActivation, {
      activation_studio_project_id: project?.id ?? null,
      video_status: "succeeded",
      video_skip_reason: null,
    });
  } else if (failed) {
    resolvedVideoStatus = "failed";
    activationUpdate = buildActivationUpdateIfChanged(currentActivation, {
      activation_studio_project_id: project?.id ?? null,
      video_status: "failed",
      video_preview_acknowledged: false,
    });
  } else if (project?.id) {
    resolvedVideoStatus = "queued";
    activationUpdate = buildActivationUpdateIfChanged(currentActivation, {
      activation_studio_project_id: project.id,
      video_status: "queued",
      video_preview_acknowledged: false,
    });
  }

  return {
    activationUpdate,
    resolvedVideoStatus,
    generationStatus,
    incomingVideoIdentity,
    nextRenderVideoUrl:
      incomingVideoIdentity && currentRenderIdentity === incomingVideoIdentity && currentRenderVideoUrl
        ? currentRenderVideoUrl
        : incomingVideoUrl,
    shouldPoll:
      Boolean(project?.id) &&
      !previewSucceeded &&
      !failed &&
      (project?.status === "generating" ||
        project?.status === "publishing" ||
        currentActivation?.video_status === "queued"),
  };
}

module.exports = {
  normalizeVideoIdentity,
  resolveActivationVideoSyncPlan,
};
