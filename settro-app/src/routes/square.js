import express from 'express';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { query } from '../db/pool.js';
import { syncSquareMenu } from '../services/square-menu-sync.js';
import { processSquarePayment } from '../services/square-payment-client.js';
import { createSquareOrder } from '../services/square-order-client.js';
import {
  claimPendingRedemptionForOrder,
  finalizeRedemptionOnPaymentSuccess,
  releaseRedemptionOnPaymentFailure,
} from '../services/campaign-redemption-service.js';
import * as repository from '../services/order-orchestrator/repository.js';
import { handleOrderCompleteCallback } from '../services/order-notifications.js';
import { WebhooksHelper } from 'square';

const router = express.Router();

const WEB_CALLBACK_BASE_URL = (
  process.env.MENU_CALLBACK_BASE_URL ||
  process.env.WEB_BASE_URL ||
  process.env.FRONTEND_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'http://localhost:3001'
).replace(/\/+$/, '');

const SQUARE_WEBHOOK_SIGNATURE_KEY = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY || null;
const SQUARE_WEBHOOK_NOTIFICATION_URL = process.env.SQUARE_WEBHOOK_NOTIFICATION_URL || null;

// Debounce sync triggers to avoid thundering-herd syncs on bulk menu edits.
const pendingSquareMenuSyncTimers = new Map();

function makeRequestId() {
  try {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

function getHeader(req, name) {
  if (!req || !name) return null;
  const key = String(name).toLowerCase();
  const v = req.headers?.[key];
  if (Array.isArray(v)) return v[0] ? String(v[0]) : null;
  if (v == null) return null;
  return String(v);
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function toCustomerErrorLabel(code) {
  return String(code || '')
    .trim()
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(' ');
}

function parseSquareErrorsFromPaymentError(error) {
  if (Array.isArray(error?.body?.errors)) {
    return error.body.errors;
  }

  const message = String(error?.message || '');
  const bodyMarker = message.indexOf('Body:');
  if (bodyMarker < 0) return [];

  const bodyText = message.slice(bodyMarker + 'Body:'.length).trim();
  const firstBrace = bodyText.indexOf('{');
  const lastBrace = bodyText.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return [];

  const jsonSlice = bodyText.slice(firstBrace, lastBrace + 1);
  try {
    const parsed = JSON.parse(jsonSlice);
    return Array.isArray(parsed?.errors) ? parsed.errors : [];
  } catch {
    return [];
  }
}

function normalizeSquareBillingAddress(input) {
  if (!input || typeof input !== 'object') return null;

  const raw = input;
  const readString = (value) => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const addressLine1 = readString(raw.addressLine1);
  const addressLine2 = readString(raw.addressLine2);
  const locality = readString(raw.locality) || readString(raw.city);
  const administrativeDistrictLevel1 =
    readString(raw.administrativeDistrictLevel1) || readString(raw.state);
  const postalCode = readString(raw.postalCode);
  const country = (
    readString(raw.country) ||
    readString(raw.countryCode) ||
    null
  )?.toUpperCase() || null;

  const normalized = {
    ...(addressLine1 ? { addressLine1 } : {}),
    ...(addressLine2 ? { addressLine2 } : {}),
    ...(locality ? { locality } : {}),
    ...(administrativeDistrictLevel1 ? { administrativeDistrictLevel1 } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { country } : {}),
  };

  return Object.keys(normalized).length > 0 ? normalized : null;
}

function buildSquareCustomerPaymentErrorMessage(error) {
  const errors = parseSquareErrorsFromPaymentError(error);
  const codes = [
    ...new Set(
      (errors || [])
        .map((entry) => String(entry?.code || '').trim())
        .filter(Boolean),
    ),
  ];

  if (codes.length === 0) {
    return 'Payment was declined. Please check your card details and try again, or use another card.';
  }

  const labels = codes.map(toCustomerErrorLabel);
  const hasAddressCheckFailure = codes.includes('ADDRESS_VERIFICATION_FAILURE') || codes.includes('VERIFY_AVS_FAILURE');
  const helpText = hasAddressCheckFailure
    ? 'Please make sure your billing ZIP/postal code matches your card and try again, or use another card.'
    : 'Please check your card details and try again, or use another card.';

  return `Payment was declined (${labels.join(', ')}). ${helpText}`;
}

async function shouldSkipSquareMenuSync(restaurantId) {
  const result = await query(
    `
      SELECT scrape_status, scrape_started_at
      FROM restaurant_menu_cache
      WHERE restaurant_id = $1 AND pos_type = 'square'
      LIMIT 1
    `,
    [restaurantId],
  );

  const row = result.rows?.[0] || null;
  if (!row) return false;
  if (row.scrape_status !== 'in_progress') return false;
  if (!row.scrape_started_at) return false;

  const startedAtMs = new Date(row.scrape_started_at).getTime();
  if (!Number.isFinite(startedAtMs)) return false;

  // If the sync started within the last 3 minutes, treat it as still running.
  return Date.now() - startedAtMs < 3 * 60 * 1000;
}

function buildNotificationUrl(req) {
  if (SQUARE_WEBHOOK_NOTIFICATION_URL) return SQUARE_WEBHOOK_NOTIFICATION_URL;

  const host = getHeader(req, 'host') || 'localhost';
  const forwardedProto = getHeader(req, 'x-forwarded-proto');
  const proto = forwardedProto ? String(forwardedProto).split(',')[0].trim() : 'https';
  const path = typeof req.originalUrl === 'string' ? req.originalUrl.split('?')[0] : '/api/square/webhooks';
  return `${proto}://${host}${path}`;
}

async function triggerWebMenuScrape({ restaurantId, requestId }) {
  const url = `${WEB_CALLBACK_BASE_URL}/api/menu/scrape`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Request-Id': requestId,
      'X-Settro-Internal-Source': 'square-webhook',
    },
    body: JSON.stringify({ restaurantId }),
  });

  const text = await resp.text().catch(() => '');
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!resp.ok) {
    const details = parsed?.error || parsed?.details || text || `HTTP ${resp.status}`;
    const err = new Error(`Menu scrape failed: ${details}`);
    err.status = resp.status;
    err.details = parsed;
    throw err;
  }

  return parsed;
}

function scheduleSquareMenuSync({ restaurantId, merchantId, requestId, debounceMs = 20_000 }) {
  const existing = pendingSquareMenuSyncTimers.get(restaurantId);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(async () => {
    pendingSquareMenuSyncTimers.delete(restaurantId);

    try {
      if (await shouldSkipSquareMenuSync(restaurantId)) {
        logger.info('[SquareWebhooks] menu_sync_skipped_in_progress', { requestId, restaurantId, merchantId });
        return;
      }

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await triggerWebMenuScrape({ restaurantId, requestId });
          logger.info('[SquareWebhooks] menu_sync_triggered', { requestId, restaurantId, merchantId, attempt });
          return;
        } catch (err) {
          const status = typeof err?.status === 'number' ? err.status : null;
          const retryable = status == null || status === 429 || status >= 500;
          logger.error('[SquareWebhooks] menu_sync_trigger_failed', {
            requestId,
            restaurantId,
            merchantId,
            attempt,
            status,
            error: err?.message || String(err),
          });

          if (!retryable || attempt === 3) throw err;
          await sleep(500 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150));
        }
      }
    } catch (err) {
      captureException(err, { route: '/api/square/webhooks', restaurantId, merchantId, requestId });
    }
  }, debounceMs);

  pendingSquareMenuSyncTimers.set(restaurantId, timer);
}

router.post('/webhooks', async (req, res) => {
  const requestId =
    typeof req.body?.requestId === 'string' && req.body.requestId.trim()
      ? req.body.requestId.trim()
      : makeRequestId();

  try {
    if (!SQUARE_WEBHOOK_SIGNATURE_KEY) {
      logger.error('[SquareWebhooks] missing_env', { requestId });
      return res.status(500).json({ error: 'Square webhooks not configured', requestId });
    }

    const signatureHeader = getHeader(req, 'x-square-hmacsha256-signature');
    const requestBody =
      typeof req.rawBody === 'string' && req.rawBody.length > 0
        ? req.rawBody
        : null;

    if (!signatureHeader || !requestBody) {
      logger.warn('[SquareWebhooks] missing_signature_or_body', {
        requestId,
        hasSignature: Boolean(signatureHeader),
        hasRawBody: Boolean(requestBody),
      });
      return res.status(400).json({ error: 'Missing signature or body', requestId });
    }

    const notificationUrl = buildNotificationUrl(req);
    const isValid = await WebhooksHelper.verifySignature({
      requestBody,
      signatureHeader,
      signatureKey: SQUARE_WEBHOOK_SIGNATURE_KEY,
      notificationUrl,
    });

    if (!isValid) {
      logger.warn('[SquareWebhooks] signature_invalid', { requestId, notificationUrl });
      return res.status(401).json({ error: 'Unauthorized', requestId });
    }

    const payload = req.body || {};
    const merchantId = typeof payload.merchant_id === 'string'
      ? payload.merchant_id
      : typeof payload.merchantId === 'string'
        ? payload.merchantId
        : null;
    const eventType = typeof payload.type === 'string' ? payload.type : null;

    logger.info('[SquareWebhooks] received', {
      requestId,
      merchantId,
      type: eventType,
    });

    // Respond quickly; trigger sync asynchronously.
    res.json({ received: true, requestId });

    if (!merchantId) return;
    if (!eventType || !eventType.startsWith('catalog.')) return;

    const restResult = await query(
      `
        SELECT id
        FROM restaurants
        WHERE ordering_site_type = 'square'
          AND ordering_site_config->>'square_merchant_id' = $1
      `,
      [merchantId],
    );

    const restaurantIds = (restResult.rows || []).map((r) => r.id).filter(Boolean);
    for (const restaurantId of restaurantIds) {
      scheduleSquareMenuSync({ restaurantId, merchantId, requestId });
    }
  } catch (error) {
    logger.error('[SquareWebhooks] handler_failed', { requestId, error: error?.message || String(error) });
    captureException(error, { route: '/api/square/webhooks', requestId });
    return res.status(500).json({ error: 'Webhook handler failed', requestId });
  }
});

router.post('/menu-sync', async (req, res) => {
  try {
    const restaurantId = req.body?.restaurantId || req.body?.restaurant_id;
    const requireActiveProvider = req.body?.requireActiveProvider !== false;
    if (!restaurantId) {
      return res.status(400).json({ error: 'restaurantId required' });
    }

    const result = await syncSquareMenu(restaurantId, { requireActiveProvider });
    const menuData = result?.menu_data || null;
    return res.json({
      success: true,
      menu_data: menuData,
      open_hours: result?.open_hours || null,
      open_hours_meta: result?.open_hours_meta || null,
      total_items: menuData?.total_items || 0,
      total_categories: menuData?.total_categories || 0,
    });
  } catch (error) {
    logger.error('Square menu sync failed', { error: error.message, stack: error.stack });
    captureException(error, { route: '/api/square/menu-sync' });
    return res.status(500).json({ error: 'Square menu sync failed', details: error.message });
  }
});

router.post('/process-payment', async (req, res) => {
  try {
    const paymentToken = req.body?.paymentToken || req.body?.payment_token;
    const sourceId = req.body?.sourceId || req.body?.source_id;
    const driverTipCents = req.body?.driverTipCents ?? req.body?.driver_tip_cents ?? null;
    const buyerEmailAddress = req.body?.buyerEmailAddress || req.body?.buyer_email_address || null;
    const buyerPhoneNumber = req.body?.buyerPhoneNumber || req.body?.buyer_phone_number || null;
    const billingAddress = normalizeSquareBillingAddress(req.body?.billingAddress || req.body?.billing_address);

    if (!paymentToken) {
      return res.status(400).json({ error: 'paymentToken required' });
    }
    if (!sourceId) {
      return res.status(400).json({ error: 'sourceId required' });
    }

    const payableResult = await query(
      `
        SELECT
          o.id,
          o.contact_id,
          o.total_cents,
          o.pos_confirmation,
          o.payment_processed,
          o.restaurant_id,
          o.normalized_items,
          o.fulfillment_type,
          o.campaign_offer_id,
          co.title AS campaign_offer_title,
          co.reward_type AS campaign_offer_reward_type,
          co.reward_value AS campaign_offer_reward_value,
          co.reward_value_cents AS campaign_offer_reward_value_cents,
          r.ordering_site_type,
          r.ordering_site_config,
          c.name as contact_name,
          c.phone_e164 as contact_phone_e164
        FROM orders o
        JOIN restaurants r ON r.id = o.restaurant_id
        JOIN contacts c ON c.id = o.contact_id
        LEFT JOIN campaign_offers co ON co.id = o.campaign_offer_id
        WHERE o.payment_token = $1
          AND o.payment_token_expires_at > NOW()
          AND o.status = 'payment_pending'
        LIMIT 1
      `,
      [paymentToken],
    );

    const payable = payableResult.rows?.[0] || null;
    if (!payable) {
      return res.status(404).json({ error: 'Invalid or expired payment token' });
    }

    if (payable.ordering_site_type !== 'square') {
      return res.status(400).json({ error: 'Order is not a Square order' });
    }

    if (payable.payment_processed) {
      return res.json({ success: true, orderId: payable.id, status: 'placing' });
    }

    let resolvedCampaignOffer = payable.campaign_offer_id
      ? {
        id: payable.campaign_offer_id,
        title: payable.campaign_offer_title,
        reward_type: payable.campaign_offer_reward_type,
        reward_value: payable.campaign_offer_reward_value,
        reward_value_cents: payable.campaign_offer_reward_value_cents,
      }
      : null;

    try {
      const claimResult = await claimPendingRedemptionForOrder({
        orderId: payable.id,
        restaurantId: payable.restaurant_id,
        contactId: payable.contact_id,
      });
      if (claimResult?.campaignOffer) {
        resolvedCampaignOffer = claimResult.campaignOffer;
      }
    } catch (claimError) {
      logger.warn('Square payment redemption claim failed (continuing without offer)', {
        orderId: payable.id,
        error: claimError.message,
      });
    }

    let squareOrderId = payable.pos_confirmation || null;
    const resolvedBuyerPhone = buyerPhoneNumber || payable.contact_phone_e164 || null;
    if (!squareOrderId) {
      const normalizedItems = payable.normalized_items || [];
      if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
        return res.status(400).json({ error: 'Square order missing normalized_items (cannot create Square order)' });
      }

      const createResult = await createSquareOrder({
        orderId: payable.id,
        restaurantId: payable.restaurant_id,
        normalizedItems,
        fulfillmentType: payable.fulfillment_type || 'pickup',
        contactName: payable.contact_name || null,
        contactPhone: resolvedBuyerPhone,
        campaignOffer: resolvedCampaignOffer,
      });

      squareOrderId = createResult?.squareOrderId || null;
      if (!squareOrderId) {
        return res.status(500).json({ error: 'Square order created but missing squareOrderId' });
      }

      await query(
        `UPDATE orders SET pos_confirmation = $1, updated_at = NOW() WHERE id = $2`,
        [squareOrderId, payable.id],
      );
    }

    // Load context for notifications (best-effort).
    let orderContext = null;
    try {
      orderContext = await repository.getOrderWithContext(payable.id);
    } catch (ctxErr) {
      logger.error('Failed to load order context', { orderId: payable.id, error: ctxErr.message });
    }

    let paymentResult = null;
    try {
      paymentResult = await processSquarePayment({
        orderId: payable.id,
        restaurantId: payable.restaurant_id,
        sourceId,
        amountCents: payable.total_cents || 0,
        squareOrderId,
        tipCents: typeof driverTipCents === 'number' && driverTipCents > 0 ? Math.floor(driverTipCents) : null,
        buyerEmailAddress,
        buyerPhoneNumber: resolvedBuyerPhone,
        billingAddress,
      });
    } catch (paymentErr) {
      try {
        await releaseRedemptionOnPaymentFailure({
          orderId: payable.id,
          reason: `square_payment_failed:${paymentErr?.message || 'unknown'}`,
        });
      } catch (releaseError) {
        logger.warn('Square redemption release failed after payment error', {
          orderId: payable.id,
          error: releaseError.message,
        });
      }

      logger.error('Square payment failed', { orderId: payable.id, error: paymentErr.message });
      captureException(paymentErr, { route: '/api/square/process-payment', orderId: payable.id });

      // Keep the payment token valid so the customer can retry payment.
      return res.status(402).json({
        error: buildSquareCustomerPaymentErrorMessage(paymentErr),
        orderId: payable.id,
      });
    }

    // Consume token + mark processed only after successful payment.
    await query(
      `
        UPDATE orders
        SET payment_token = NULL,
            payment_token_expires_at = NULL,
            payment_submitted_at = NOW(),
            payment_processed = TRUE,
            payment_processed_at = NOW(),
            updated_at = NOW()
        WHERE id = $1
      `,
      [payable.id],
    );

    try {
      await finalizeRedemptionOnPaymentSuccess({
        orderId: payable.id,
        posProvider: 'square',
        posReference: paymentResult?.paymentId || squareOrderId,
      });
    } catch (finalizeError) {
      logger.warn('Square redemption finalize failed', {
        orderId: payable.id,
        error: finalizeError.message,
      });
    }

    // Mark completed in our DB + notify customer (reuse existing callback handler semantics).
    const completionData = {
      confirmation_number: squareOrderId,
      estimated_pickup: null,
      screenshot_url: null,
      items: [],
    };

    // Populate items from cart summary (best-effort).
    const orderAfter = orderContext || await repository.getOrderWithContext(payable.id);
    const cartItems = orderAfter?.cart_summary?.items || [];
    completionData.items = Array.isArray(cartItems)
      ? cartItems.map((it) => ({
        name: it.name,
        description: null,
        quantity: it.quantity || 1,
        unit_price_cents: it.quantity ? Math.round((it.price_cents || 0) / it.quantity) : null,
        modifiers: it.modifiers || [],
        total_price_cents: it.price_cents || 0,
        search_term: null,
      }))
      : [];

    await repository.setOrderCompleted(payable.id, completionData);

    try {
      await handleOrderCompleteCallback(orderAfter, completionData);
    } catch (notifyErr) {
      logger.error('Square completion notification failed', { orderId: payable.id, error: notifyErr.message });
      captureException(notifyErr, { route: '/api/square/process-payment', orderId: payable.id, stage: 'notify' });
    }

    return res.json({ success: true, orderId: payable.id, status: 'completed' });
  } catch (error) {
    logger.error('Square process-payment error', { error: error.message, stack: error.stack });
    captureException(error, { route: '/api/square/process-payment' });
    return res.status(500).json({ error: 'Failed to process Square payment', details: error.message });
  }
});

export default router;
