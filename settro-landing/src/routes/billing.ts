import express, { Request, Response } from 'express';
import { CustomerPortal, Webhooks } from '@polar-sh/express';
import { Polar } from '@polar-sh/sdk';
import { config } from '../config';
import { logger } from '../lib/logger';
import { db } from '../lib/db';
import type { Client, Subscription } from '../types';

type PlanName = 'starter' | 'growth' | 'scale' | 'enterprise';

// Initialize Polar SDK
const polar = new Polar({
  accessToken: config.polar.accessToken,
  server: config.polar.server,
});

const router = express.Router();

/**
 * Checkout - Initiate subscription purchase
 * GET /api/billing/checkout?client_id=xxx&product_id=xxx
 *
 * Creates a Polar checkout session with client_id as metadata for webhook linkage
 */
router.get('/checkout', async (req: Request, res: Response) => {
  try {
    const clientId = req.query.client_id as string;
    const userId = req.query.user_id as string;
    const productId = req.query.product_id as string;

    // Accept either client_id or user_id
    if (!clientId && !userId) {
      logger.warn('No client_id or user_id provided in checkout');
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_ID', message: 'client_id or user_id query parameter is required' },
      });
    }

    if (!productId) {
      logger.warn('No product_id provided in checkout');
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_PRODUCT_ID', message: 'product_id query parameter is required' },
      });
    }

    // Look up or create client record
    let client: Client | null = null;

    if (clientId) {
      // Look up existing client by ID
      client = await db.queryOne<Client>(
        `SELECT id, user_id FROM clients WHERE id = $1`,
        [clientId]
      );
    } else if (userId) {
      // Look up existing client by user_id
      client = await db.queryOne<Client>(
        `SELECT id, user_id FROM clients WHERE user_id = $1`,
        [userId]
      );

      // If no client exists for this user, create a stub client record
      // This will be completed during onboarding
      if (!client) {
        const newClientId = await db.queryOne<{ id: string }>(
          `INSERT INTO clients (user_id) VALUES ($1) RETURNING id`,
          [userId]
        );

        if (newClientId) {
          client = { id: newClientId.id, user_id: userId } as Client;
          logger.info({ userId, clientId: client.id }, 'Created stub client record for checkout');
        }
      }
    }

    if (!client) {
      logger.warn({ clientId, userId }, 'Client not found or could not be created');
      return res.status(404).json({
        success: false,
        error: { code: 'CLIENT_NOT_FOUND', message: 'Client not found' },
      });
    }

    // Create checkout session with metadata
    const checkoutSession = await polar.checkouts.create({
      products: [productId],
      successUrl: `${config.app.frontendUrl}/onboarding?checkout_success=true&client_id=${client.id}`,
      customerMetadata: {
        settro_client_id: client.id,
      },
    });

    logger.info({ clientId: client.id, userId: client.user_id, productId, checkoutId: checkoutSession.id }, 'Checkout session created');

    // Redirect to Polar checkout
    return res.redirect(checkoutSession.url);
  } catch (error) {
    logger.error({ error }, 'Failed to create checkout session');
    return res.status(500).json({
      success: false,
      error: { code: 'CHECKOUT_ERROR', message: 'Failed to create checkout session' },
    });
  }
});

/**
 * Customer Portal - Manage subscription
 * GET /api/billing/portal
 */
router.get('/portal', CustomerPortal({
  accessToken: config.polar.accessToken,
  server: config.polar.server,
  returnUrl: `${config.app.baseUrl}/settings`,

  getCustomerId: async (req: Request) => {
    const clientId = req.query.client_id as string;

    if (!clientId) {
      logger.warn('No client_id provided in portal');
      throw new Error('client_id query parameter is required');
    }

    // Get the polar_customer_id from our subscriptions table
    const subscription = await db.queryOne<Subscription>(
      `SELECT polar_customer_id FROM subscriptions WHERE client_id = $1`,
      [clientId]
    );

    if (!subscription || !subscription.polar_customer_id) {
      logger.warn({ clientId }, 'No subscription found for portal');
      throw new Error('No subscription found for this client');
    }

    return subscription.polar_customer_id;
  },
}));

/**
 * Webhooks - Handle Polar webhook events
 * POST /api/billing/webhooks
 */
router.use(express.json()).post('/webhooks', Webhooks({
  webhookSecret: config.polar.webhookSecret,

  // Single consolidated handler - recommended approach
  onCustomerStateChanged: async (payload) => {
    try {
      // Log full payload to understand structure
      logger.info({ payload: JSON.stringify(payload, null, 2) }, 'Customer state changed - full payload');

      // Defensive access to customer ID
      const customerId = payload.data?.customer?.id || payload.data?.id || 'unknown';
      logger.info({ customerId }, 'Processing customer state change');

      await handleCustomerStateChange(payload.data);
    } catch (error) {
      logger.error({ error, payload: JSON.stringify(payload) }, 'Failed in onCustomerStateChanged');
    }
  },

  // Handle renewals - reset message counter
  onOrderCreated: async (payload) => {
    try {
      logger.info({ payload: JSON.stringify(payload, null, 2) }, 'Order created - full payload');
      const orderId = payload.data?.id || 'unknown';
      logger.info({ orderId }, 'Processing order created');

      await handleOrderCreated(payload.data);
    } catch (error) {
      logger.error({ error, payload: JSON.stringify(payload) }, 'Failed in onOrderCreated');
    }
  },
}));

/**
 * Get subscription status
 * GET /api/billing/status
 */
router.get('/status', async (req: Request, res: Response) => {
  try {
    const clientId = req.query.client_id as string;

    if (!clientId) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_CLIENT_ID', message: 'client_id is required' },
      });
    }

    const subscription = await db.queryOne<Subscription>(
      `SELECT * FROM subscriptions WHERE client_id = $1`,
      [clientId]
    );

    if (!subscription) {
      return res.status(404).json({
        success: false,
        error: { code: 'NO_SUBSCRIPTION', message: 'No subscription found' },
      });
    }

    return res.json({
      success: true,
      data: {
        plan_name: subscription.plan_name,
        status: subscription.status,
        message_limit: subscription.message_limit,
        messages_used: subscription.messages_used_current_period,
        messages_remaining: subscription.message_limit - subscription.messages_used_current_period,
        period_end: subscription.period_end,
        cancel_at_period_end: subscription.cancel_at_period_end,
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to get subscription status');
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get subscription status' },
    });
  }
});

function normalizeSubscriptionPeriods(subscription: any): { periodStart: string; periodEnd: string } {
  const periodStart =
    subscription?.currentPeriodStart ??
    subscription?.startedAt ??
    subscription?.trialStart ??
    new Date().toISOString();

  const periodEnd =
    subscription?.currentPeriodEnd ??
    subscription?.trialEnd ??
    subscription?.endsAt ??
    periodStart;

  return { periodStart, periodEnd };
}

async function upsertSubscriptionRecord(params: {
  clientId: string;
  polarCustomerId: string;
  polarSubscriptionId: string;
  planName: PlanName;
  status: string;
  messageLimit: number;
  periodStart: string;
  periodEnd: string;
  cancelAtPeriodEnd: boolean;
}): Promise<void> {
  const {
    clientId,
    polarCustomerId,
    polarSubscriptionId,
    planName,
    status,
    messageLimit,
    periodStart,
    periodEnd,
    cancelAtPeriodEnd,
  } = params;

  await db.query(
    `INSERT INTO subscriptions (
      client_id, polar_customer_id, polar_subscription_id,
      plan_name, status, message_limit,
      period_start, period_end, cancel_at_period_end
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (client_id)
    DO UPDATE SET
      polar_customer_id = EXCLUDED.polar_customer_id,
      polar_subscription_id = EXCLUDED.polar_subscription_id,
      plan_name = EXCLUDED.plan_name,
      status = EXCLUDED.status,
      message_limit = EXCLUDED.message_limit,
      period_start = EXCLUDED.period_start,
      period_end = EXCLUDED.period_end,
      cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      updated_at = NOW()`,
    [
      clientId,
      polarCustomerId,
      polarSubscriptionId,
      planName,
      status,
      messageLimit,
      periodStart,
      periodEnd,
      cancelAtPeriodEnd,
    ]
  );
}

/**
 * Handle customer state change webhook
 */
async function handleCustomerStateChange(data: any) {
  try {
    // Log the raw data to understand structure
    logger.info({ data: JSON.stringify(data, null, 2) }, 'handleCustomerStateChange - raw data');

    // Defensive extraction of customer and subscriptions
    const customer = data.customer || data;
    const subscriptions = data.activeSubscriptions || data.subscriptions || [];

    if (!customer) {
      logger.warn({ data }, 'No customer data in webhook payload');
      return;
    }

    // Get client_id from customer metadata
    const clientId = customer.metadata?.settro_client_id;

    if (!clientId) {
      logger.warn({
        customerId: customer.id,
        metadata: customer.metadata,
        fullCustomer: JSON.stringify(customer)
      }, 'No settro_client_id in customer metadata');
      return;
    }

    // Find client by ID from metadata
    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [clientId]
    );

    if (!client) {
      logger.warn({ customerId: customer.id, clientId }, 'Client not found for customer');
      return;
    }

    // Get active subscription
    const activeSub = subscriptions.find((s: any) => s.status === 'active' || s.status === 'trialing');

    if (activeSub) {
      const planName = getPlanFromProductId(activeSub.productId);
      const messageLimit = getMessageLimit(planName);
      const { periodStart, periodEnd } = normalizeSubscriptionPeriods(activeSub);
      const cancelAtPeriodEnd = Boolean(activeSub.cancelAtPeriodEnd);

      await upsertSubscriptionRecord({
        clientId: client.id,
        polarCustomerId: customer.id,
        polarSubscriptionId: activeSub.id,
        planName,
        status: activeSub.status,
        messageLimit,
        periodStart,
        periodEnd,
        cancelAtPeriodEnd,
      });

      logger.info({
        clientId: client.id,
        planName,
        status: activeSub.status,
        periodStart,
        periodEnd,
      }, 'Subscription updated');
    } else {
      // No active subscription in Polar
      // Only mark as canceled if a subscription record exists in our database
      const existingSubscription = await db.queryOne<Subscription>(
        `SELECT * FROM subscriptions WHERE client_id = $1`,
        [client.id]
      );

      if (existingSubscription) {
        // Subscription exists but is no longer active - mark as canceled
        await db.query(
          `UPDATE subscriptions
           SET status = 'canceled', updated_at = NOW()
           WHERE client_id = $1`,
          [client.id]
        );
        logger.info({ clientId: client.id }, 'Subscription canceled');
      } else {
        // No subscription record yet - this is expected during initial checkout
        // The order.created webhook will create the subscription record
        logger.info({ clientId: client.id }, 'No subscription record yet, waiting for order.created webhook');
      }
    }
  } catch (error) {
    logger.error({ error }, 'Failed to handle customer state change');
  }
}

/**
 * Handle order created webhook (for subscription lifecycle events)
 */
async function handleOrderCreated(data: any) {
  try {
    const subscription = data.subscription;
    const customer = data.customer || {};
    const billingReason = data.billingReason;

    if (!subscription) {
      logger.warn({ orderId: data.id }, 'No subscription in order payload');
      return;
    }

    const clientId = customer.metadata?.settro_client_id;
    if (!clientId) {
      logger.warn({
        orderId: data.id,
        customerId: customer.id,
        metadata: customer.metadata,
      }, 'No settro_client_id metadata on order customer');
      return;
    }

    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [clientId]
    );

    if (!client) {
      logger.warn({ orderId: data.id, clientId }, 'Client not found for order');
      return;
    }

    const subscriptionId = subscription.id ?? data.subscriptionId;
    if (!subscriptionId) {
      logger.warn({ orderId: data.id }, 'No subscription ID available on order');
      return;
    }

    const planName = getPlanFromProductId(subscription.productId ?? data.productId);
    const messageLimit = getMessageLimit(planName);
    const { periodStart, periodEnd } = normalizeSubscriptionPeriods(subscription);
    const cancelAtPeriodEnd = Boolean(subscription.cancelAtPeriodEnd);

    await upsertSubscriptionRecord({
      clientId: client.id,
      polarCustomerId: customer.id,
      polarSubscriptionId: subscriptionId,
      planName,
      status: subscription.status,
      messageLimit,
      periodStart,
      periodEnd,
      cancelAtPeriodEnd,
    });

    if (billingReason === 'subscription_cycle') {
      await db.query(
        `UPDATE subscriptions SET
          messages_used_current_period = 0,
          updated_at = NOW()
         WHERE polar_subscription_id = $1`,
        [subscriptionId]
      );

      logger.info({
        subscriptionId,
        clientId: client.id,
        periodStart,
        periodEnd,
      }, 'Subscription renewed, message counter reset');
    } else {
      logger.info({
        subscriptionId,
        clientId: client.id,
        planName,
        status: subscription.status,
        billingReason,
      }, 'Subscription upserted from order');
    }
  } catch (error) {
    logger.error({ error }, 'Failed to handle order created');
  }
}

/**
 * Get plan name from Polar product ID
 */
function getPlanFromProductId(productId?: string): PlanName {
  const map: Record<string, PlanName> = {
    [config.polar.products.starter]: 'starter',
    [config.polar.products.growth]: 'growth',
    [config.polar.products.scale]: 'scale',
    [config.polar.products.enterprise]: 'enterprise',
  };

  const plan = productId ? map[productId] : undefined;
  if (!plan) {
    logger.warn({ productId }, 'Unknown product ID, defaulting to starter');
    return 'starter';
  }

  return plan;
}

/**
 * Get message limit for a plan
 */
function getMessageLimit(plan: string): number {
  const limits: Record<string, number> = {
    trial: 100,
    starter: 5000,
    growth: 10000,
    scale: 20000,
    enterprise: 50000,
  };

  return limits[plan] || 0;
}

export default router;
