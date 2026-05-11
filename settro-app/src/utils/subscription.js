/**
 * Subscription Status Utilities
 *
 * Handles grace period logic and service suspension checks.
 */

const GRACE_PERIOD_DAYS = 7;

/**
 * Check if a restaurant's services should be active.
 * Services are active if:
 * - subscription_status is 'active' or 'trial'
 * - subscription_status is 'grace_period' AND within 7 days of grace_period_started_at
 *
 * @param {Object} restaurant - Restaurant record from database
 * @returns {boolean} - Whether services should be active
 */
export function isServiceActive(restaurant) {
  const { subscription_status, grace_period_started_at } = restaurant;

  // Active or trial subscriptions are always active
  if (['active', 'trial'].includes(subscription_status)) {
    return true;
  }

  // Grace period: check if within 7 days
  if (subscription_status === 'grace_period' && grace_period_started_at) {
    const gracePeriodEnd = new Date(grace_period_started_at);
    gracePeriodEnd.setDate(gracePeriodEnd.getDate() + GRACE_PERIOD_DAYS);
    return new Date() < gracePeriodEnd;
  }

  // All other statuses (pending, suspended, canceled, past_due) = inactive
  return false;
}

/**
 * Check if a restaurant is in an active grace period.
 *
 * @param {Object} restaurant - Restaurant record from database
 * @returns {boolean} - Whether in active grace period
 */
export function isInGracePeriod(restaurant) {
  const { subscription_status, grace_period_started_at } = restaurant;

  if (subscription_status !== 'grace_period' || !grace_period_started_at) {
    return false;
  }

  const gracePeriodEnd = new Date(grace_period_started_at);
  gracePeriodEnd.setDate(gracePeriodEnd.getDate() + GRACE_PERIOD_DAYS);
  return new Date() < gracePeriodEnd;
}

/**
 * Calculate days remaining in grace period.
 *
 * @param {Object} restaurant - Restaurant record from database
 * @returns {number} - Days remaining (0 if not in grace period or expired)
 */
export function getGracePeriodDaysRemaining(restaurant) {
  const { subscription_status, grace_period_started_at } = restaurant;

  if (subscription_status !== 'grace_period' || !grace_period_started_at) {
    return 0;
  }

  const gracePeriodEnd = new Date(grace_period_started_at);
  gracePeriodEnd.setDate(gracePeriodEnd.getDate() + GRACE_PERIOD_DAYS);

  const now = new Date();
  if (now >= gracePeriodEnd) {
    return 0;
  }

  const msRemaining = gracePeriodEnd.getTime() - now.getTime();
  return Math.ceil(msRemaining / (1000 * 60 * 60 * 24));
}

/**
 * Check if grace period has expired and services should be suspended.
 *
 * @param {Object} restaurant - Restaurant record from database
 * @returns {boolean} - Whether grace period has expired
 */
export function isGracePeriodExpired(restaurant) {
  const { subscription_status, grace_period_started_at } = restaurant;

  if (subscription_status !== 'grace_period' || !grace_period_started_at) {
    return false;
  }

  const gracePeriodEnd = new Date(grace_period_started_at);
  gracePeriodEnd.setDate(gracePeriodEnd.getDate() + GRACE_PERIOD_DAYS);
  return new Date() >= gracePeriodEnd;
}

export default {
  isServiceActive,
  isInGracePeriod,
  getGracePeriodDaysRemaining,
  isGracePeriodExpired,
  GRACE_PERIOD_DAYS,
};
