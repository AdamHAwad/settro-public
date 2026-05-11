import { db } from '../lib/db';
import { logger } from '../lib/logger';
import type { Subscription } from '../types';

/**
 * Subscription Service
 * Handles subscription limit checking and message counting
 */

/**
 * Check if a client has an active subscription and is within message limits
 */
export async function canSendMessage(clientId: string): Promise<{
  allowed: boolean;
  reason?: string;
  subscription?: Subscription;
}> {
  try {
    // Get active subscription for client
    const subscription = await db.queryOne<Subscription>(
      `SELECT * FROM subscriptions
       WHERE client_id = $1
         AND status IN ('active', 'trialing')
       ORDER BY updated_at DESC
       LIMIT 1`,
      [clientId]
    );

    // No active subscription found
    if (!subscription) {
      return {
        allowed: false,
        reason: 'NO_ACTIVE_SUBSCRIPTION',
      };
    }

    // Check if message limit exceeded
    if (subscription.messages_used_current_period >= subscription.message_limit) {
      logger.warn({
        clientId,
        messagesUsed: subscription.messages_used_current_period,
        messageLimit: subscription.message_limit,
      }, 'Client exceeded message limit');

      return {
        allowed: false,
        reason: 'MESSAGE_LIMIT_EXCEEDED',
        subscription,
      };
    }

    // All checks passed
    return {
      allowed: true,
      subscription,
    };
  } catch (error) {
    logger.error({ error, clientId }, 'Failed to check subscription limits');

    // Allow message on error to prevent disruption (fail open)
    return {
      allowed: true,
      reason: 'ERROR_CHECKING_SUBSCRIPTION',
    };
  }
}

/**
 * Increment message counter for a client's subscription
 */
export async function incrementMessageCount(clientId: string): Promise<void> {
  try {
    const result = await db.query(
      `UPDATE subscriptions
       SET messages_used_current_period = messages_used_current_period + 1,
           updated_at = NOW()
       WHERE client_id = $1
         AND status IN ('active', 'trialing')
       RETURNING id, messages_used_current_period, message_limit`,
      [clientId]
    );

    if (result.length > 0) {
      const sub = result[0] as { id: string; messages_used_current_period: number; message_limit: number };
      logger.debug({
        clientId,
        messagesUsed: sub.messages_used_current_period,
        messageLimit: sub.message_limit,
      }, 'Incremented subscription message count');
    } else {
      logger.warn({ clientId }, 'No active subscription found to increment count');
    }
  } catch (error) {
    logger.error({ error, clientId }, 'Failed to increment message count');
  }
}

/**
 * Get subscription status for a client
 */
export async function getSubscriptionStatus(clientId: string): Promise<Subscription | null> {
  try {
    const subscription = await db.queryOne<Subscription>(
      `SELECT * FROM subscriptions
       WHERE client_id = $1
       ORDER BY updated_at DESC
       LIMIT 1`,
      [clientId]
    );

    return subscription;
  } catch (error) {
    logger.error({ error, clientId }, 'Failed to get subscription status');
    return null;
  }
}
