/**
 * Feedback + Review Request Service
 *
 * Responsibilities:
 * - Send a friendly "rate 1-5" follow-up message after an order completes (scheduled via feedback_requests).
 * - Capture inbound 1-5 rating replies (SMS / Facebook / Instagram) and store them in order_feedback.
 * - For 5-star ratings, send a tracked Google review link (review_requests + /review/:token redirect).
 */

import crypto from 'crypto';
import { query } from '../db/pool.js';
import { send, sendFacebook } from './state-machine/channel-send.js';

function getApiBaseUrl() {
  // Used for tracked links hosted by the Express API (e.g. https://devapi.settro.net).
  return (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

function firstName(fullName) {
  if (!fullName || typeof fullName !== 'string') return null;
  const trimmed = fullName.trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0] || null;
}

export function parseRatingFromMessage(message) {
  if (!message || typeof message !== 'string') return null;
  const raw = message.trim().toLowerCase();
  // Strip common surrounding punctuation but keep digits/letters/slashes.
  const text = raw.replace(/^[^a-z0-9/]+|[^a-z0-9/]+$/g, '').trim();

  // Exact digit
  const m1 = text.match(/^([1-5])$/);
  if (m1) return parseInt(m1[1], 10);

  // "5 stars", "5 star"
  const m2 = text.match(/^([1-5])\s*star(s)?$/);
  if (m2) return parseInt(m2[1], 10);

  // "5/5"
  const m3 = text.match(/^([1-5])\s*\/\s*5$/);
  if (m3) return parseInt(m3[1], 10);

  // Words ("five", "five stars")
  const wordMap = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const m4 = text.match(/^(one|two|three|four|five)$/);
  if (m4) return wordMap[m4[1]] || null;

  const m5 = text.match(/^(one|two|three|four|five)\s*star(s)?$/);
  if (m5) return wordMap[m5[1]] || null;

  return null;
}

function makeFriendlyRatingPrompt({ restaurantName, customerName }) {
  const name = firstName(customerName);
  const greeting = name ? `Hey ${name}!` : 'Hey!';
  return `${greeting} How was your order from ${restaurantName}?\n\nReply with a number 1-5 (5 = amazing).`;
}

function makeThankYouForRating({ rating, restaurantName }) {
  if (rating >= 5) {
    return `Thanks so much for the 5-star rating. We’re glad you enjoyed ${restaurantName}!`;
  }
  if (rating === 4) {
    return `Thanks for the feedback. We’re happy it went well, and we’ll keep working to make it even better next time.`;
  }
  if (rating === 3) {
    return `Thanks for the feedback. We’re sorry it wasn’t perfect. If you tell us what we could improve, we’ll share it with the team.`;
  }
  return `Thanks for letting us know. We’re sorry it wasn’t a great experience. If you share what went wrong, we’ll make sure the team sees it.`;
}

function generateReviewToken() {
  return crypto.randomBytes(24).toString('base64url');
}

async function createOrGetGoogleReviewRequest({ orderId, feedbackId, restaurantId, contactId, placeId }) {
  const reviewUrl = `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
  const token = generateReviewToken();

  const insert = await query(
    `
      INSERT INTO review_requests (
        order_id,
        feedback_id,
        restaurant_id,
        contact_id,
        platform,
        review_url,
        token,
        status
      )
      VALUES ($1, $2, $3, $4, 'google', $5, $6, 'sent')
      ON CONFLICT (feedback_id, platform)
      DO UPDATE SET
        -- Keep the existing token if one already exists (so repeated 5-star replies don't create multiple links).
        token = COALESCE(review_requests.token, EXCLUDED.token),
        review_url = review_requests.review_url,
        status = review_requests.status
      RETURNING id, token, review_url
    `,
    [orderId, feedbackId, restaurantId, contactId, reviewUrl, token]
  );

  return insert.rows[0] || null;
}

export async function processPendingFeedbackRequests({ limit = 50 } = {}) {
  // Fetch due requests. We intentionally do not require business hours:
  // this is a post-order follow-up, not an ordering conversation.
  const due = await query(
    `
      SELECT
        fr.id as feedback_request_id,
        fr.order_id,
        fr.restaurant_id,
        fr.contact_id,
        fr.scheduled_for,
        o.conversation_id,
        r.name as restaurant_name,
        r.twilio_number,
        r.facebook_page_access_token,
        r.instagram_access_token,
        c.name as customer_name,
        c.phone_e164,
        c.facebook_user_id,
        c.instagram_user_id,
        c.opted_out,
        conv.channel
      FROM feedback_requests fr
      JOIN orders o ON o.id = fr.order_id
      JOIN restaurants r ON r.id = fr.restaurant_id
      JOIN contacts c ON c.id = fr.contact_id
      LEFT JOIN conversations conv ON conv.id = o.conversation_id
      WHERE fr.scheduled_for <= NOW()
        AND fr.sent_at IS NULL
        AND fr.feedback_received_at IS NULL
      ORDER BY fr.scheduled_for ASC
      LIMIT $1
    `,
    [limit]
  );

  let processed = 0;
  const errors = [];

  for (const row of due.rows) {
    // Skip opted-out contacts
    if (row.opted_out) continue;

    // Claim the row (avoid double-sends if this endpoint runs concurrently).
    const claimed = await query(
      `
        UPDATE feedback_requests
        SET sent_at = NOW()
        WHERE id = $1 AND sent_at IS NULL
        RETURNING id
      `,
      [row.feedback_request_id]
    );
    if (claimed.rows.length === 0) continue;

    const prompt = makeFriendlyRatingPrompt({
      restaurantName: row.restaurant_name,
      customerName: row.customer_name,
    });

    const conversationId = row.conversation_id || null;
    const channel = row.channel || 'sms';

    try {
      if (channel === 'facebook') {
        if (!row.facebook_user_id || !row.facebook_page_access_token) {
          throw new Error('Missing facebook_user_id or facebook_page_access_token');
        }
        await sendFacebook({
          recipientPsid: row.facebook_user_id,
          pageAccessToken: row.facebook_page_access_token,
          body: prompt,
          restaurantId: row.restaurant_id,
          restaurantName: row.restaurant_name,
          conversationId,
          contactId: row.contact_id,
          channel: 'facebook',
        });
      } else if (channel === 'instagram') {
        const token = row.facebook_page_access_token || row.instagram_access_token;
        if (!row.instagram_user_id || !token) {
          throw new Error('Missing instagram_user_id or access token');
        }
        await sendFacebook({
          recipientPsid: row.instagram_user_id,
          pageAccessToken: token,
          body: prompt,
          restaurantId: row.restaurant_id,
          restaurantName: row.restaurant_name,
          conversationId,
          contactId: row.contact_id,
          channel: 'instagram',
        });
      } else {
        if (!row.phone_e164 || !row.twilio_number) {
          throw new Error('Missing phone_e164 or twilio_number');
        }
        await send({
          to: row.phone_e164,
          from: row.twilio_number,
          body: prompt,
          restaurantId: row.restaurant_id,
          restaurantName: row.restaurant_name,
          conversationId,
          contactId: row.contact_id,
        });
      }

      processed += 1;
    } catch (err) {
      errors.push({ feedbackRequestId: row.feedback_request_id, error: err.message });

      // Un-claim so it can be retried later.
      await query(`UPDATE feedback_requests SET sent_at = NULL WHERE id = $1`, [row.feedback_request_id]);
    }
  }

  return { processed, errors };
}

/**
 * Attempt to handle an inbound "1-5" rating reply.
 * Returns { handled: true, action: ... } when the message was consumed as feedback.
 */
export async function tryHandleInboundFeedbackRating({
  restaurant,
  contact,
  message,
  conversationId = null,
  channel,
  idempotencyKey = null,
}) {
  const rating = parseRatingFromMessage(message);
  if (!rating) return { handled: false };

  // Find a pending feedback request that we've already sent (so we don't treat random "5" messages as feedback).
  const pending = await query(
    `
      SELECT id, order_id
      FROM feedback_requests
      WHERE restaurant_id = $1
        AND contact_id = $2
        AND sent_at IS NOT NULL
        AND feedback_received_at IS NULL
      ORDER BY sent_at DESC
      LIMIT 1
    `,
    [restaurant.id, contact.id]
  );

  if (pending.rows.length === 0) return { handled: false };
  const feedbackRequest = pending.rows[0];

  // Prefer the order's original conversation so the feedback thread stays in the same place
  // as the order (even if that conversation is currently IDLE).
  let effectiveConversationId = conversationId || null;
  try {
    const orderConv = await query(`SELECT conversation_id FROM orders WHERE id = $1`, [feedbackRequest.order_id]);
    const orderConversationId = orderConv.rows[0]?.conversation_id || null;
    if (orderConversationId) effectiveConversationId = orderConversationId;
  } catch (err) {
    // Non-fatal: fall back to whatever conversationId we were passed.
    console.warn('[Feedback] Failed to load order conversation_id:', err?.message || err);
  }

  // Mark as received (idempotent).
  await query(
    `
      UPDATE feedback_requests
      SET feedback_received_at = NOW()
      WHERE id = $1 AND feedback_received_at IS NULL
    `,
    [feedbackRequest.id]
  );

  // For SMS, the inbound rating message would otherwise not get logged (we return early from the state machine).
  // Log it here against the order conversation so the dashboard shows a single thread.
  if (channel === 'sms' && idempotencyKey) {
    try {
      const existing = await query(`SELECT id FROM events WHERE idempotency_key = $1 LIMIT 1`, [idempotencyKey]);
      if (existing.rows.length === 0) {
        await query(
          `
            INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload, idempotency_key)
            VALUES ($1, $2, $3, $4, 'inbound_sms', $5, $6)
          `,
          [
            crypto.randomUUID(),
            restaurant.id,
            effectiveConversationId,
            contact.id,
            JSON.stringify({ message }),
            idempotencyKey,
          ]
        );
      }

      if (effectiveConversationId) {
        await query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [effectiveConversationId]);
      }
    } catch (err) {
      console.warn('[Feedback] Failed to log inbound SMS rating event:', err?.message || err);
    }
  }

  // Insert feedback row (idempotent per order via UNIQUE(order_id)).
  let feedbackId = null;
  const existingFeedback = await query(`SELECT id FROM order_feedback WHERE order_id = $1 LIMIT 1`, [
    feedbackRequest.order_id,
  ]);
  if (existingFeedback.rows.length > 0) {
    feedbackId = existingFeedback.rows[0].id;
  } else {
    const inserted = await query(
      `
        INSERT INTO order_feedback (order_id, restaurant_id, contact_id, rating)
        VALUES ($1, $2, $3, $4)
        RETURNING id
      `,
      [feedbackRequest.order_id, restaurant.id, contact.id, rating]
    );
    feedbackId = inserted.rows[0]?.id || null;
  }

  const thankYou = makeThankYouForRating({ rating, restaurantName: restaurant.name });

  // Send thank you message.
  if (channel === 'facebook') {
    await sendFacebook({
      recipientPsid: contact.facebook_user_id,
      pageAccessToken: restaurant.facebook_page_access_token,
      body: thankYou,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: effectiveConversationId,
      contactId: contact.id,
      channel: 'facebook',
    });
  } else if (channel === 'instagram') {
    const token = restaurant.facebook_page_access_token || restaurant.instagram_access_token;
    await sendFacebook({
      recipientPsid: contact.instagram_user_id,
      pageAccessToken: token,
      body: thankYou,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: effectiveConversationId,
      contactId: contact.id,
      channel: 'instagram',
    });
  } else {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: thankYou,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: effectiveConversationId,
      contactId: contact.id,
    });
  }

  // 5-star flow: send Google review link (tracked) if we have a Place ID.
  if (rating === 5 && feedbackId) {
    const placeResult = await query(`SELECT google_place_id FROM restaurants WHERE id = $1`, [restaurant.id]);
    const placeId = placeResult.rows[0]?.google_place_id || null;

    if (placeId) {
      const requestRow = await createOrGetGoogleReviewRequest({
        orderId: feedbackRequest.order_id,
        feedbackId,
        restaurantId: restaurant.id,
        contactId: contact.id,
        placeId,
      });

      const token = requestRow?.token || null;
      const link = token ? `${getApiBaseUrl()}/review/${token}` : null;
      const reviewMessage = link
        ? `If you have a minute, would you mind leaving a quick Google review? It really helps.\n\n${link}`
        : `If you have a minute, would you mind leaving a quick Google review? It really helps.`;

      if (channel === 'facebook') {
        await sendFacebook({
          recipientPsid: contact.facebook_user_id,
          pageAccessToken: restaurant.facebook_page_access_token,
          body: reviewMessage,
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          conversationId: effectiveConversationId,
          contactId: contact.id,
          channel: 'facebook',
        });
      } else if (channel === 'instagram') {
        const token2 = restaurant.facebook_page_access_token || restaurant.instagram_access_token;
        await sendFacebook({
          recipientPsid: contact.instagram_user_id,
          pageAccessToken: token2,
          body: reviewMessage,
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          conversationId: effectiveConversationId,
          contactId: contact.id,
          channel: 'instagram',
        });
      } else {
        await send({
          to: contact.phone_e164,
          from: restaurant.twilio_number,
          body: reviewMessage,
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          conversationId: effectiveConversationId,
          contactId: contact.id,
        });
      }
    }
  }

  return {
    handled: true,
    action: 'feedback_received',
    rating,
    orderId: feedbackRequest.order_id,
  };
}
