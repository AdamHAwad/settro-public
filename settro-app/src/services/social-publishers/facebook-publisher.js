function parseJsonOrText(response, bodyText) {
  try {
    return JSON.parse(bodyText);
  } catch {
    return { text: bodyText };
  }
}

function createFacebookError(message, code, retryable = false) {
  const err = new Error(message);
  err.code = code;
  err.retryable = retryable;
  return err;
}

async function postForm(url, formData) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(formData),
  });

  const bodyText = await response.text();
  const payload = parseJsonOrText(response, bodyText);

  if (!response.ok || payload?.error) {
    const message =
      payload?.error?.message ||
      payload?.message ||
      payload?.text ||
      `Facebook API error (${response.status})`;
    const code = `facebook_${payload?.error?.code || response.status}`;
    throw createFacebookError(message, code, response.status >= 500 || response.status === 429);
  }

  return payload;
}

async function uploadVideoUrl(uploadUrl, fileUrl, accessToken) {
  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${accessToken}`,
      file_url: fileUrl,
    },
  });

  const bodyText = await response.text();
  const payload = parseJsonOrText(response, bodyText);

  if (!response.ok || payload?.error) {
    const message =
      payload?.error?.message ||
      payload?.message ||
      payload?.text ||
      `Facebook Reels upload error (${response.status})`;
    const code = `facebook_upload_${payload?.error?.code || response.status}`;
    throw createFacebookError(message, code, response.status >= 500 || response.status === 429);
  }

  return payload;
}

async function fetchFacebookPermalink(postId, accessToken, apiVersion) {
  if (!postId || !accessToken) return null;

  const url = new URL(`https://graph.facebook.com/${apiVersion}/${postId}`);
  url.searchParams.set('fields', 'permalink_url');
  url.searchParams.set('access_token', accessToken);

  const response = await fetch(url.toString(), {
    method: 'GET',
  });

  const bodyText = await response.text();
  const payload = parseJsonOrText(response, bodyText);
  if (!response.ok || payload?.error) {
    throw createFacebookError(
      payload?.error?.message || payload?.message || 'Failed to fetch Facebook permalink',
      `facebook_permalink_${payload?.error?.code || response.status}`,
      response.status >= 500 || response.status === 429
    );
  }

  return typeof payload?.permalink_url === 'string' ? payload.permalink_url : null;
}

export async function publishFacebookReel({ facebookPageId, accessToken, videoUrl, caption }) {
  if (!facebookPageId || !accessToken) {
    throw createFacebookError(
      'Facebook is not connected. Reconnect Facebook Page in Settings.',
      'facebook_not_connected',
      false,
    );
  }

  const apiVersion = process.env.META_GRAPH_API_VERSION || 'v24.0';
  const base = `https://graph.facebook.com/${apiVersion}/${facebookPageId}/video_reels`;

  const startPayload = await postForm(base, {
    upload_phase: 'start',
    access_token: accessToken,
  });

  const videoId = startPayload.video_id;
  const uploadUrl = startPayload.upload_url;

  if (!videoId || !uploadUrl) {
    throw createFacebookError(
      'Facebook did not return upload details for reels publishing',
      'facebook_missing_upload_details',
      true,
    );
  }

  await uploadVideoUrl(uploadUrl, videoUrl, accessToken);

  const finishPayload = await postForm(base, {
    upload_phase: 'finish',
    video_id: videoId,
    video_state: 'PUBLISHED',
    description: caption || 'DM to order',
    access_token: accessToken,
  });

  const postId = String(finishPayload.post_id || videoId);
  const permalink = await fetchFacebookPermalink(
    postId,
    accessToken,
    apiVersion
  ).catch(() => null);

  return {
    mediaId: String(videoId),
    postId,
    permalink,
  };
}
