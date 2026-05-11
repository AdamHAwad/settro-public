import express from 'express';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { query } from '../db/pool.js';
import { syncCloverMenu } from '../services/clover-menu-sync.js';
import { payCloverOrder } from '../services/clover-payment-client.js';
import { createCloverOrder } from '../services/clover-order-client.js';
import { normalizeProviderPhone } from '../services/provider-phone.js';
import {
  claimPendingRedemptionForOrder,
  finalizeRedemptionOnPaymentSuccess,
  releaseRedemptionOnPaymentFailure,
} from '../services/campaign-redemption-service.js';
import * as repository from '../services/order-orchestrator/repository.js';
import { handleOrderCompleteCallback } from '../services/order-notifications.js';

const router = express.Router();

const WEB_CALLBACK_BASE_URL = (
  process.env.MENU_CALLBACK_BASE_URL ||
  process.env.WEB_BASE_URL ||
  process.env.FRONTEND_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'http://localhost:3001'
).replace(/\/+$/, '');

const CLOVER_WEBHOOK_AUTH = process.env.CLOVER_WEBHOOK_AUTH || null;

// Debounce sync triggers to avoid thundering-herd syncs on bulk menu edits.
const pendingCloverMenuSyncTimers = new Map();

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

async function shouldSkipCloverMenuSync(restaurantId) {
  // Avoid retriggering sync if one is already in progress recently.
  const result = await query(
    `
      SELECT scrape_status, scrape_started_at
      FROM restaurant_menu_cache
      WHERE restaurant_id = $1 AND pos_type = 'clover'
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

async function triggerWebMenuScrape({ restaurantId, requestId }) {
  const url = `${WEB_CALLBACK_BASE_URL}/api/menu/scrape`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Request-Id': requestId,
      'X-Settro-Internal-Source': 'clover-webhook',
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

function scheduleCloverMenuSync({ restaurantId, merchantId, requestId, debounceMs = 20_000 }) {
  const existing = pendingCloverMenuSyncTimers.get(restaurantId);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(async () => {
    pendingCloverMenuSyncTimers.delete(restaurantId);

    try {
      if (await shouldSkipCloverMenuSync(restaurantId)) {
        logger.info('[CloverWebhooks] menu_sync_skipped_in_progress', { requestId, restaurantId, merchantId });
        return;
      }

      // Retry a few times; the web service can be restarting, or we can hit transient 5xx.
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await triggerWebMenuScrape({ restaurantId, requestId });
          logger.info('[CloverWebhooks] menu_sync_triggered', { requestId, restaurantId, merchantId, attempt });
          return;
        } catch (err) {
          const status = typeof err?.status === 'number' ? err.status : null;
          const retryable = status == null || status === 429 || status >= 500;
          logger.error('[CloverWebhooks] menu_sync_trigger_failed', {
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
      captureException(err, { route: '/api/clover/webhooks', restaurantId, merchantId, requestId });
    }
  }, debounceMs);

  pendingCloverMenuSyncTimers.set(restaurantId, timer);
}

function getFirstIp(value) {
  if (!value) return null;
  const raw = Array.isArray(value) ? value[0] : String(value);
  const first = raw.split(',')[0]?.trim() || null;
  return first || null;
}

function getClientIpFromRequest(req) {
  return (
    getFirstIp(req.body?.clientIp || req.body?.client_ip) ||
    getFirstIp(req.headers['x-forwarded-for']) ||
    (req.socket?.remoteAddress ? String(req.socket.remoteAddress) : null)
  );
}

function normalizeCloverBillingAddress(input) {
  if (!input || typeof input !== 'object') return null;
  const value = input;
  const toStringOrNull = (raw) => {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const addressLine1 = toStringOrNull(value.addressLine1) || toStringOrNull(value.address_line1);
  const addressLine2 = toStringOrNull(value.addressLine2) || toStringOrNull(value.address_line2);
  const locality = toStringOrNull(value.locality) || toStringOrNull(value.city);
  const rawState = toStringOrNull(value.administrativeDistrictLevel1) || toStringOrNull(value.state);
  const postalCode = toStringOrNull(value.postalCode) || toStringOrNull(value.address_zip);
  const country = (toStringOrNull(value.country) || toStringOrNull(value.countryCode) || '').toUpperCase() || null;
  const administrativeDistrictLevel1 =
    country === 'US' && rawState && /^[a-z]{2}$/i.test(rawState) ? rawState.toUpperCase() : rawState;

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

function isAlreadyPaidError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const status = typeof err?.status === 'number' ? err.status : null;
  const code = String(err?.details?.code || err?.details?.errorCode || '').toLowerCase();

  if (code.includes('already') && code.includes('paid')) return true;
  if (msg.includes('already paid')) return true;
  if (status === 409 && msg.includes('paid')) return true;
  return false;
}

function isRetryableCloverPaymentError(err) {
  const status = typeof err?.status === 'number' ? err.status : null;
  if (status === 404) return true; // eventual-consistency between platform + ecom APIs
  if (status === 429) return true;
  if (status != null && status >= 500) return true;
  return false;
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

router.post('/webhooks', async (req, res) => {
  const requestId =
    typeof req.body?.requestId === 'string' && req.body.requestId.trim()
      ? req.body.requestId.trim()
      : makeRequestId();

  try {
    const authHeader = getHeader(req, 'x-clover-auth');
    const hasAuthHeader = Boolean(authHeader);

    if (req.body?.verificationCode) {
      // Clover's webhook setup sends a verification code that a human pastes back into the dashboard.
      // This verification POST may happen before we have the X-Clover-Auth key configured.
      logger.info('[CloverWebhooks] verification_received', {
        requestId,
        verificationCode: String(req.body.verificationCode).slice(0, 80),
        hasAuthHeader,
      });
      return res.json({ received: true, requestId });
    }

    if (!CLOVER_WEBHOOK_AUTH) {
      logger.error('[CloverWebhooks] missing_env', { requestId, hasAuthHeader });
      return res.status(500).json({ error: 'Clover webhooks not configured', requestId });
    }

    if (!authHeader || authHeader !== CLOVER_WEBHOOK_AUTH) {
      logger.warn('[CloverWebhooks] auth_failed', { requestId, hasAuthHeader });
      return res.status(401).json({ error: 'Unauthorized', requestId });
    }

    const merchants = req.body?.merchants && typeof req.body.merchants === 'object' ? req.body.merchants : null;
    const merchantIds = merchants ? Object.keys(merchants) : [];

    logger.info('[CloverWebhooks] received', {
      requestId,
      merchantCount: merchantIds.length,
      merchantIds: merchantIds.slice(0, 5),
    });

    if (merchantIds.length === 0) {
      return res.json({ received: true, requestId });
    }

    // Respond quickly; trigger syncs asynchronously.
    res.json({ received: true, requestId });

    for (const merchantId of merchantIds) {
      const id = String(merchantId || '').trim();
      if (!id) continue;

      // Find Clover restaurants linked to this merchant.
      const restResult = await query(
        `
          SELECT id
          FROM restaurants
          WHERE ordering_site_type = 'clover'
            AND (
              clover_merchant_id = $1
              OR ordering_site_config->>'clover_merchant_id' = $1
            )
        `,
        [id],
      );

      const restaurantIds = (restResult.rows || []).map((r) => r.id).filter(Boolean);
      if (restaurantIds.length === 0) {
        logger.warn('[CloverWebhooks] no_restaurant_for_merchant', { requestId, merchantId: id });
        continue;
      }

      for (const restaurantId of restaurantIds) {
        scheduleCloverMenuSync({ restaurantId, merchantId: id, requestId });
      }
    }
  } catch (error) {
    logger.error('[CloverWebhooks] handler_failed', { requestId, error: error?.message || String(error) });
    captureException(error, { route: '/api/clover/webhooks', requestId });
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

    const result = await syncCloverMenu(restaurantId, { requireActiveProvider });
    const menuData = result?.menu_data || result;
    return res.json({
      success: true,
      menu_data: menuData,
      total_items: menuData.total_items || 0,
      total_categories: menuData.total_categories || 0,
      open_hours: result?.open_hours || null,
      open_hours_meta: result?.open_hours_meta || null,
    });
  } catch (error) {
    logger.error('Clover menu sync failed', { error: error.message, stack: error.stack });
    captureException(error, { route: '/api/clover/menu-sync' });
    return res.status(500).json({ error: 'Clover menu sync failed', details: error.message });
  }
});

router.post('/process-payment', async (req, res) => {
  const requestId = typeof req.body?.requestId === 'string' && req.body.requestId.trim()
    ? req.body.requestId.trim()
    : makeRequestId();
  const startedAt = Date.now();
  try {
    const paymentToken = req.body?.paymentToken || req.body?.payment_token;
    const source = req.body?.source || req.body?.clover_source;
    const driverTipCents = req.body?.driverTipCents ?? req.body?.driver_tip_cents ?? null;
    const buyerEmailAddress = req.body?.buyerEmailAddress || req.body?.buyer_email_address || null;
    const buyerPhoneNumber = req.body?.buyerPhoneNumber || req.body?.buyer_phone_number || null;
    const billingAddress = normalizeCloverBillingAddress(req.body?.billingAddress || req.body?.billing_address);
    const clientIp = getClientIpFromRequest(req);

    if (!paymentToken) {
      return res.status(400).json({ error: 'paymentToken required', requestId });
    }
    if (!source) {
      return res.status(400).json({ error: 'source required', requestId });
    }

    logger.info('Clover process-payment start', {
      requestId,
      hasClientIp: Boolean(clientIp),
      hasBuyerEmail: Boolean(buyerEmailAddress),
      hasBuyerPhone: Boolean(buyerPhoneNumber),
      hasBillingAddress: Boolean(billingAddress),
      hasTip: typeof driverTipCents === 'number' && driverTipCents > 0,
    });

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
      return res.status(404).json({ error: 'Invalid or expired payment token', requestId });
    }

    logger.info('Clover process-payment order_loaded', {
      requestId,
      orderId: payable.id,
      restaurantId: payable.restaurant_id,
      totalCents: payable.total_cents,
      hasPosConfirmation: Boolean(payable.pos_confirmation),
      paymentProcessed: Boolean(payable.payment_processed),
      fulfillmentType: payable.fulfillment_type || 'pickup',
    });

    if (payable.ordering_site_type !== 'clover') {
      return res.status(400).json({ error: 'Order is not a Clover order', requestId });
    }

    if (payable.payment_processed) {
      // If we ever got into a partial state, returning "success" here will leave the UI stuck.
      // Treat as idempotent: if already processed, respond completed so the UI can stop polling.
      return res.json({ success: true, orderId: payable.id, status: 'completed', requestId });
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
      logger.warn('Clover payment redemption claim failed (continuing without offer)', {
        requestId,
        orderId: payable.id,
        error: claimError.message,
      });
    }

    // Clover's /v1/orders/{orderId}/pay endpoint does not currently accept a standalone
    // buyer phone field, but we still normalize/verify input here so we can safely use
    // it if/when Clover exposes recipient/buyer phone support on this endpoint.
    const resolvedBuyerPhone = normalizeProviderPhone(buyerPhoneNumber || payable.contact_phone_e164 || null);
    logger.info('Clover process-payment buyer_phone_resolved', {
      requestId,
      orderId: payable.id,
      hasBuyerPhone: Boolean(resolvedBuyerPhone),
    });

    let cloverOrderId = payable.pos_confirmation || null;
    if (!cloverOrderId) {
      const normalizedItems = payable.normalized_items || [];
      if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
        return res.status(400).json({ error: 'Clover order missing normalized_items (cannot create Clover order)', requestId });
      }

      logger.info('Clover process-payment creating_order', {
        requestId,
        orderId: payable.id,
        normalizedItemsCount: normalizedItems.length,
      });

      const createResult = await createCloverOrder({
        orderId: payable.id,
        restaurantId: payable.restaurant_id,
        normalizedItems,
        fulfillmentType: payable.fulfillment_type || 'pickup',
        requestId,
        campaignOffer: resolvedCampaignOffer,
      });

      cloverOrderId = createResult?.cloverOrderId || createResult?.clover_order_id || createResult?.cloverOrderId;
      if (!cloverOrderId) {
        return res.status(500).json({ error: 'Clover order created but missing cloverOrderId', requestId });
      }

      await query(
        `UPDATE orders SET pos_confirmation = $1, updated_at = NOW() WHERE id = $2`,
        [String(cloverOrderId), payable.id],
      );

      logger.info('Clover process-payment order_created', {
        requestId,
        orderId: payable.id,
        cloverOrderId: String(cloverOrderId),
      });
    }

    if (!clientIp) {
      return res.status(400).json({
        error: 'Missing client IP for Clover payment',
        details: 'x-forwarded-for is required by Clover pay-for-order contract',
        orderId: payable.id,
        requestId,
      });
    }

    // Load context for notifications (best-effort).
    let orderContext = null;
    try {
      orderContext = await repository.getOrderWithContext(payable.id);
    } catch (ctxErr) {
      logger.error('Failed to load order context', { orderId: payable.id, error: ctxErr.message });
    }

    try {
      const payload = {
        restaurantId: payable.restaurant_id,
        cloverOrderId: String(cloverOrderId),
        source: String(source),
        amountCents: payable.total_cents || 0,
        currency: 'usd',
        tipCents: typeof driverTipCents === 'number' && driverTipCents > 0 ? Math.floor(driverTipCents) : null,
        billingAddress,
        clientIp: clientIp ? String(clientIp) : null,
        idempotencyKey: payable.id,
      };

      logger.info('Clover process-payment paying_order', {
        requestId,
        orderId: payable.id,
        cloverOrderId: String(cloverOrderId),
        amountCents: payload.amountCents,
        hasTip: Boolean(payload.tipCents),
        hasBillingAddress: Boolean(payload.billingAddress),
        hasClientIp: Boolean(payload.clientIp),
      });

      // Retries are safe because:
      // 1) we send a stable idempotency key, and
      // 2) we treat "already paid" as success.
      let paymentResult = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          paymentResult = await payCloverOrder(payload);
          logger.info('Clover process-payment pay_succeeded', { requestId, orderId: payable.id, attempt });

          try {
            await finalizeRedemptionOnPaymentSuccess({
              orderId: payable.id,
              posProvider: 'clover',
              posReference: paymentResult?.charge || paymentResult?.id || String(cloverOrderId),
            });
          } catch (finalizeError) {
            logger.warn('Clover redemption finalize failed', {
              requestId,
              orderId: payable.id,
              error: finalizeError.message,
            });
          }

          break;
        } catch (err) {
          if (isAlreadyPaidError(err)) {
            logger.warn('Clover payment already paid; treating as success', { orderId: payable.id, cloverOrderId: String(cloverOrderId) });

            try {
              await finalizeRedemptionOnPaymentSuccess({
                orderId: payable.id,
                posProvider: 'clover',
                posReference: String(cloverOrderId),
              });
            } catch (finalizeError) {
              logger.warn('Clover redemption finalize failed after already-paid response', {
                requestId,
                orderId: payable.id,
                error: finalizeError.message,
              });
            }
            break;
          }
          if (!isRetryableCloverPaymentError(err) || attempt === 3) throw err;
          logger.warn('Clover payment retrying', { requestId, orderId: payable.id, attempt, message: String(err?.message || 'unknown') });
          await sleep(250 * attempt);
        }
      }
    } catch (paymentErr) {
      if (!isAlreadyPaidError(paymentErr)) {
        try {
          await releaseRedemptionOnPaymentFailure({
            orderId: payable.id,
            reason: `clover_payment_failed:${paymentErr?.message || 'unknown'}`,
          });
        } catch (releaseError) {
          logger.warn('Clover redemption release failed after payment error', {
            requestId,
            orderId: payable.id,
            error: releaseError.message,
          });
        }

        logger.error('Clover payment failed', { requestId, orderId: payable.id, error: paymentErr.message });
        captureException(paymentErr, { route: '/api/clover/process-payment', orderId: payable.id });
        const status = typeof paymentErr?.status === 'number' ? paymentErr.status : null;
        // 401/403 are typically permission/config issues (e.g. eCommerce settings not enabled).
        // Returning the real status helps the client show an actionable error + avoids "mystery declines".
        if (status === 401 || status === 403) {
          const actionableDetails = [
            'Clover rejected the eCommerce payment request as unauthorized.',
            'This is almost always an app permission/config issue (not a card decline).',
            '',
            'Required for /v1/orders/{orderId}/pay (Clover Ecommerce):',
            '- Ecommerce: Online payments',
            '- Payments: Read payments',
            '- Orders: Read orders + Write orders',
            '- Merchant: Read merchant',
            '- Inventory: Read inventory',
            '- Customers: Read customers (recommended; required if attaching customers)',
            '',
            'Fix:',
            '1) In Clover Developer Dashboard -> App Settings -> Requested Permissions, enable the above.',
            '2) In Clover Developer Dashboard -> App Settings -> Ecommerce Settings, select the correct integration type (Clover iframe).',
            '3) IMPORTANT: after changing permissions/settings, uninstall the app from the merchant, then reinstall/reconnect so Clover issues a new token with the updated permissions.',
            '4) In Settro -> Settings -> Ordering, click "Reconnect Clover" and retry payment.',
          ].join(' ');

          return res.status(status).json({
            error: 'Clover payment authorization failed',
            // Keep the raw error for logs; return a user-actionable message to unblock setup quickly.
            details: actionableDetails,
            provider_error: paymentErr?.message || null,
            orderId: payable.id,
            requestId,
          });
        }
        return res.status(402).json({ error: 'Payment failed', details: paymentErr.message, orderId: payable.id, requestId });
      }

      // Idempotency: Clover can report "already paid" on retries; treat as success.
      logger.warn('Clover payment already paid; treating as success', { orderId: payable.id, cloverOrderId: String(cloverOrderId) });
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

    logger.info('Clover process-payment marked_processed', {
      requestId,
      orderId: payable.id,
      durationMs: Date.now() - startedAt,
    });

    const completionData = {
      confirmation_number: String(cloverOrderId),
      estimated_pickup: null,
      screenshot_url: null,
      items: [],
    };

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
      logger.error('Clover completion notification failed', { orderId: payable.id, error: notifyErr.message });
      captureException(notifyErr, { route: '/api/clover/process-payment', orderId: payable.id, stage: 'notify' });
    }

    logger.info('Clover process-payment completed', {
      requestId,
      orderId: payable.id,
      durationMs: Date.now() - startedAt,
    });

    return res.json({ success: true, orderId: payable.id, status: 'completed', requestId });
  } catch (error) {
    logger.error('Clover process-payment error', { requestId, error: error.message, stack: error.stack });
    captureException(error, { route: '/api/clover/process-payment' });
    return res.status(500).json({ error: 'Failed to process Clover payment', details: error.message, requestId });
  }
});

export default router;
