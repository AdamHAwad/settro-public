const DEFAULT_ERROR_COPY = 'Something went wrong. Please try again.';

export const STUDIO_STEP_ORDER = [
  'source',
  'generate',
  'publish',
];

const ERROR_COPY_BY_CODE = {
  studio_disabled: 'Studio is currently unavailable. Please try again shortly.',
  studio_feature_removed: 'This Studio feature has been removed.',
  unauthorized: 'Your session expired or you no longer have access. Refresh and sign in again.',
  project_not_found: 'This project was not found. Refresh and select another project.',
  invalid_project_title: 'Project name must be between 1 and 60 characters.',
  quota_exceeded: 'Weekly generation quota reached. Wait for reset or upgrade your plan.',
  project_busy: 'This project is currently processing. Please wait for it to finish.',
  generation_missing: 'Generate a video successfully before publishing.',
  channel_not_connected: 'Reconnect the selected social channels in Settings before publishing.',
};

function normalizeStepStatus(status) {
  if (status === 'locked' || status === 'active' || status === 'complete' || status === 'blocked') {
    return status;
  }
  return 'locked';
}

function findActiveStep(stepEntries) {
  const active = stepEntries.find((entry) => entry.status === 'active');
  if (active) return active.id;

  const blocked = stepEntries.find((entry) => entry.status === 'blocked');
  if (blocked) return blocked.id;

  const firstUnlocked = stepEntries.find((entry) => entry.status !== 'locked');
  if (firstUnlocked) return firstUnlocked.id;

  return 'source';
}

export function mapStudioErrorCodeToMessage(code, fallbackMessage = DEFAULT_ERROR_COPY) {
  if (!code) return fallbackMessage;
  const key = String(code || '').trim().toLowerCase();
  return ERROR_COPY_BY_CODE[key] || fallbackMessage;
}

export function deriveStudioPreflightState(input) {
  const selectedChannels = Array.isArray(input?.selectedChannels)
    ? input.selectedChannels.filter((channel) => channel === 'instagram' || channel === 'facebook')
    : [];

  const channelConnections = {
    instagram: Boolean(input?.channelConnections?.instagram),
    facebook: Boolean(input?.channelConnections?.facebook),
  };

  const status = String(input?.projectStatus || 'draft');
  const projectBusy = status === 'generating' || status === 'publishing';
  const projectPublishing = status === 'publishing';
  const checks = [
    {
      id: 'generation_ready',
      label: 'Generated video is ready',
      pass: Boolean(input?.hasPublishableVideo),
    },
    {
      id: 'channel_selected',
      label: 'At least one channel is selected',
      pass: selectedChannels.length > 0,
    },
    {
      id: 'channel_connected',
      label: 'Selected channels are connected',
      pass: selectedChannels.length > 0
        ? selectedChannels.every((channel) => channelConnections[channel])
        : false,
    },
    {
      id: 'project_idle',
      label: 'Project is not generating or publishing',
      pass: !projectBusy,
    },
  ];

  const failedChecks = checks.filter((check) => !check.pass);

  let primaryBlockReason = null;
  const disconnectedSelectedChannels = selectedChannels.filter(
    (channel) => !channelConnections[channel]
  );

  if (!checks[0].pass) {
    primaryBlockReason = 'Generate a video successfully before publishing.';
  } else if (!checks[1].pass) {
    primaryBlockReason = 'Select at least one channel to publish.';
  } else if (!checks[2].pass) {
    primaryBlockReason = disconnectedSelectedChannels.length === 1
      ? `Reconnect ${disconnectedSelectedChannels[0]} in Settings before publishing.`
      : 'Reconnect selected channels in Settings before publishing.';
  } else if (projectPublishing) {
    primaryBlockReason = 'Publishing is already in progress.';
  } else if (projectBusy) {
    primaryBlockReason = 'Project is currently processing. Please wait.';
  }

  return {
    checks,
    failedChecks,
    channelConnections,
    selectedChannels,
    canPublish: failedChecks.length === 0,
    primaryBlockReason,
    needsSettingsLink: !checks[2].pass,
    disconnectedSelectedChannels,
  };
}

export function deriveStudioStepState(input) {
  const hasProject = Boolean(input?.hasProject);
  const hasInputImage = Boolean(input?.hasInputImage);
  const hasPublishableVideo = Boolean(input?.hasPublishableVideo);
  const status = String(input?.projectStatus || 'draft');
  const generationInFlight = status === 'generating';
  const publishingInFlight = status === 'publishing';
  const publishComplete = status === 'published';

  const preflight = deriveStudioPreflightState(input);

  const sourceStatus = hasProject
    ? (hasInputImage ? 'complete' : 'active')
    : 'active';

  let generateStatus = 'locked';
  if (hasInputImage) {
    if (hasPublishableVideo) {
      generateStatus = 'complete';
    } else if (generationInFlight) {
      generateStatus = 'blocked';
    } else {
      generateStatus = 'active';
    }
  }

  let publishStatus = 'locked';
  if (hasPublishableVideo) {
    if (publishComplete) {
      publishStatus = 'complete';
    } else if (publishingInFlight) {
      publishStatus = 'blocked';
    } else if (!preflight.canPublish) {
      publishStatus = 'blocked';
    } else {
      publishStatus = 'active';
    }
  }

  const stepEntries = [
    {
      id: 'source',
      label: 'Source',
      status: normalizeStepStatus(sourceStatus),
    },
    {
      id: 'generate',
      label: 'Generate',
      status: normalizeStepStatus(generateStatus),
    },
    {
      id: 'publish',
      label: 'Publish',
      status: normalizeStepStatus(publishStatus),
    },
  ];

  return {
    preflight,
    steps: stepEntries,
    activeStepId: findActiveStep(stepEntries),
  };
}

export function createDebouncedAutosave({
  delayMs = 700,
  retryDelayMs = 1200,
  saveFn,
  onStateChange,
}) {
  if (typeof saveFn !== 'function') {
    throw new Error('createDebouncedAutosave requires a saveFn');
  }

  let timer = null;
  let pendingPayload = null;
  let inFlight = null;
  let destroyed = false;

  const emitState = (state, meta = {}) => {
    if (typeof onStateChange === 'function') {
      onStateChange(state, meta);
    }
  };

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const isRetryableAutosaveError = (error) => {
    if (!error || typeof error !== 'object') return true;

    const retryableFlag = Reflect.get(error, 'retryable');
    if (typeof retryableFlag === 'boolean') {
      return retryableFlag;
    }

    const code = String(Reflect.get(error, 'code') || '').trim().toLowerCase();
    if (!code) return true;

    return !(
      code === 'invalid_overlay_template'
      || code === 'channel_not_connected'
      || code === 'project_not_found'
      || code === 'studio_disabled'
      || code === 'unauthorized'
      || code === 'website_required'
      || code === 'logo_required'
    );
  };

  const runSave = async (payload) => {
    if (destroyed) return;
    emitState('saving');
    try {
      await saveFn(payload);
      emitState('saved');
    } catch (error) {
      if (!isRetryableAutosaveError(error)) {
        pendingPayload = null;
        emitState('failed', { error });
        throw error;
      }
      emitState('retrying', { error });
      pendingPayload = payload;
      clearTimer();
      timer = setTimeout(processPending, retryDelayMs);
      throw error;
    }
  };

  const processPending = async () => {
    clearTimer();
    if (!pendingPayload || destroyed) {
      return;
    }

    const payload = pendingPayload;
    pendingPayload = null;
    inFlight = runSave(payload)
      .catch(() => null)
      .finally(() => {
        inFlight = null;
      });

    await inFlight;
  };

  const schedule = (payload) => {
    pendingPayload = payload;
    emitState('queued');
    clearTimer();
    timer = setTimeout(processPending, delayMs);
  };

  const flush = async (payloadOverride) => {
    if (payloadOverride !== undefined) {
      pendingPayload = payloadOverride;
    }

    clearTimer();

    if (inFlight) {
      await inFlight;
    }

    if (pendingPayload) {
      await processPending();
      return true;
    }

    return false;
  };

  const cancel = () => {
    destroyed = true;
    clearTimer();
    pendingPayload = null;
  };

  const hasPending = () => Boolean(timer || pendingPayload || inFlight);

  return {
    schedule,
    flush,
    cancel,
    hasPending,
  };
}
