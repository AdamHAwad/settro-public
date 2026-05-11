function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createInstagramError(message, code, retryable) {
  const err = new Error(message);
  err.code = code;
  err.retryable = retryable;
  return err;
}

function isNativeInstagramToken(accessToken) {
  return /^IG/i.test(String(accessToken || ''));
}

async function postForm(url, formData) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(formData),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    const message = payload?.error?.message || payload?.message || `Instagram API error (${response.status})`;
    const code = payload?.error?.code || response.status;
    const err = new Error(message);
    err.code = `instagram_${code}`;
    err.retryable = response.status >= 500 || response.status === 429;
    throw err;
  }

  return payload;
}

async function postJsonWithBearer(url, accessToken, payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const responsePayload = await response.json().catch(() => ({}));
  if (!response.ok || responsePayload.error) {
    const message =
      responsePayload?.error?.message ||
      responsePayload?.message ||
      `Instagram API error (${response.status})`;
    const code = responsePayload?.error?.code || response.status;
    throw createInstagramError(
      message,
      `instagram_${code}`,
      response.status >= 500 || response.status === 429
    );
  }

  return responsePayload;
}

async function getStatus(url) {
  const response = await fetch(url, { method: 'GET' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    const message = payload?.error?.message || payload?.message || `Instagram status error (${response.status})`;
    const code = payload?.error?.code || response.status;
    const err = new Error(message);
    err.code = `instagram_${code}`;
    err.retryable = response.status >= 500 || response.status === 429;
    throw err;
  }
  return payload;
}

async function getStatusWithBearer(url, accessToken) {
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    const message = payload?.error?.message || payload?.message || `Instagram status error (${response.status})`;
    const code = payload?.error?.code || response.status;
    throw createInstagramError(
      message,
      `instagram_${code}`,
      response.status >= 500 || response.status === 429
    );
  }

  return payload;
}

async function fetchInstagramPermalink({
  host,
  apiVersion,
  accessToken,
  mediaId,
  useInstagramHost,
}) {
  if (!mediaId) return null;

  const permalinkUrl = useInstagramHost
    ? `https://${host}/${apiVersion}/${mediaId}?fields=permalink`
    : `https://${host}/${apiVersion}/${mediaId}?fields=permalink&access_token=${encodeURIComponent(accessToken)}`;

  const payload = useInstagramHost
    ? await getStatusWithBearer(permalinkUrl, accessToken)
    : await getStatus(permalinkUrl);

  return typeof payload?.permalink === 'string' ? payload.permalink : null;
}

export async function publishInstagramReel({ instagramAccountId, accessToken, videoUrl, caption }) {
  if (!instagramAccountId || !accessToken) {
    throw createInstagramError(
      'Instagram is not connected. Reconnect Instagram in Settings.',
      'instagram_not_connected',
      false
    );
  }

  const apiVersion = process.env.META_GRAPH_API_VERSION || 'v24.0';
  const useInstagramHost = isNativeInstagramToken(accessToken);
  const host = useInstagramHost ? 'graph.instagram.com' : 'graph.facebook.com';

  const createContainerUrl = `https://${host}/${apiVersion}/${instagramAccountId}/media`;
  const container = useInstagramHost
    ? await postJsonWithBearer(createContainerUrl, accessToken, {
      media_type: 'REELS',
      video_url: videoUrl,
      caption: caption || 'DM to order',
    })
    : await postForm(createContainerUrl, {
      media_type: 'REELS',
      video_url: videoUrl,
      caption: caption || 'DM to order',
      access_token: accessToken,
    });

  const creationId = container.id;
  if (!creationId) {
    throw createInstagramError(
      'Instagram did not return a media container id',
      'instagram_missing_creation_id',
      true
    );
  }

  const statusUrl = useInstagramHost
    ? `https://${host}/${apiVersion}/${creationId}?fields=status_code`
    : `https://${host}/${apiVersion}/${creationId}?fields=status_code&access_token=${encodeURIComponent(accessToken)}`;
  const pollIntervalMs = Number.parseInt(process.env.STUDIO_INSTAGRAM_POLL_INTERVAL_MS || '10000', 10);

  const terminalFailureCodes = new Set(['ERROR', 'EXPIRED']);
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const statusPayload = useInstagramHost
      ? await getStatusWithBearer(statusUrl, accessToken)
      : await getStatus(statusUrl);
    const statusCode = String(statusPayload.status_code || '').toUpperCase();

    if (statusCode === 'FINISHED' || statusCode === 'PUBLISHED') {
      break;
    }

    if (terminalFailureCodes.has(statusCode)) {
      throw createInstagramError(
        `Instagram media container failed with status ${statusCode}`,
        `instagram_container_${statusCode.toLowerCase()}`,
        false
      );
    }

    await sleep(Math.max(0, pollIntervalMs));

    if (attempt === 20) {
      throw createInstagramError(
        'Instagram media container did not finish processing in time',
        'instagram_container_timeout',
        true
      );
    }
  }

  const publishUrl = `https://${host}/${apiVersion}/${instagramAccountId}/media_publish`;
  const publishPayload = useInstagramHost
    ? await postJsonWithBearer(publishUrl, accessToken, {
      creation_id: creationId,
    })
    : await postForm(publishUrl, {
      creation_id: creationId,
      access_token: accessToken,
    });

  const publishedMediaId = publishPayload.id || null;
  const permalink = publishedMediaId
    ? await fetchInstagramPermalink({
      host,
      apiVersion,
      accessToken,
      mediaId: publishedMediaId,
      useInstagramHost,
    }).catch(() => null)
    : null;

  return {
    creationId,
    mediaId: publishedMediaId,
    postId: publishedMediaId,
    permalink,
  };
}
