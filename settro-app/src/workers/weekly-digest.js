/**
 * Weekly Digest Worker
 *
 * Sends weekly email digest to restaurant owners every Monday with:
 * - Orders this week
 * - Revenue
 * - New customers
 * - Repeat customer rate
 * - Comparison to previous week
 * - Top items
 *
 * Runs as a separate process from the main server via cron.
 */

import 'dotenv/config';
import { query } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException, captureMessage } from '../lib/sentry.js';
import { sendEmail, isEmailConfigured } from '../services/email.js';

// Configuration
const CHECK_INTERVAL_MS = parseInt(process.env.DIGEST_CHECK_INTERVAL || '3600000', 10); // 1 hour default
const DIGEST_DAY = parseInt(process.env.DIGEST_DAY || '1', 10); // 1 = Monday (0 = Sunday)
const DIGEST_HOUR = parseInt(process.env.DIGEST_HOUR || '9', 10); // 9 AM

/**
 * Get restaurants that should receive the weekly digest
 * @returns {Promise<Array>} List of restaurants with owner emails
 */
async function getEligibleRestaurants() {
  const result = await query(`
    SELECT
      r.id,
      r.name,
      r.timezone,
      au.email AS owner_email
    FROM restaurants r
    JOIN user_restaurants ur ON ur.restaurant_id = r.id AND ur.role = 'owner'
    JOIN app_users au ON au.id = ur.user_id
    WHERE r.subscription_status IN ('active', 'trial')
      AND au.email IS NOT NULL
  `);
  return result.rows;
}

/**
 * Get weekly metrics for a restaurant
 * @param {string} restaurantId - Restaurant UUID
 * @returns {Promise<Object>} Weekly metrics
 */
async function getWeeklyMetrics(restaurantId) {
  // Get this week's metrics (last 7 days)
  const thisWeekResult = await query(`
    SELECT
      COUNT(*) AS order_count,
      COALESCE(SUM(total_cents), 0) AS revenue_cents,
      COALESCE(AVG(total_cents), 0) AS avg_order_cents
    FROM orders
    WHERE restaurant_id = $1
      AND status = 'completed'
      AND completed_at >= NOW() - INTERVAL '7 days'
  `, [restaurantId]);

  // Get previous week's metrics (7-14 days ago)
  const prevWeekResult = await query(`
    SELECT
      COUNT(*) AS order_count,
      COALESCE(SUM(total_cents), 0) AS revenue_cents
    FROM orders
    WHERE restaurant_id = $1
      AND status = 'completed'
      AND completed_at >= NOW() - INTERVAL '14 days'
      AND completed_at < NOW() - INTERVAL '7 days'
  `, [restaurantId]);

  // Get new customers this week (contacts created in last 7 days with at least one order)
  const newCustomersResult = await query(`
    SELECT COUNT(DISTINCT c.id) AS new_customers
    FROM contacts c
    JOIN orders o ON o.contact_id = c.id
    WHERE c.restaurant_id = $1
      AND c.created_at >= NOW() - INTERVAL '7 days'
      AND o.status = 'completed'
  `, [restaurantId]);

  // Get repeat customers (customers with more than 1 order in the last 7 days)
  const repeatCustomersResult = await query(`
    SELECT
      COUNT(DISTINCT contact_id) AS total_customers,
      COUNT(DISTINCT CASE WHEN order_count > 1 THEN contact_id END) AS repeat_customers
    FROM (
      SELECT contact_id, COUNT(*) AS order_count
      FROM orders
      WHERE restaurant_id = $1
        AND status = 'completed'
        AND completed_at >= NOW() - INTERVAL '7 days'
        AND contact_id IS NOT NULL
      GROUP BY contact_id
    ) AS customer_orders
  `, [restaurantId]);

  // Get top items this week
  const topItemsResult = await query(`
    SELECT
      item_name,
      SUM(quantity) AS total_quantity,
      SUM(total_price_cents) AS total_revenue_cents
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.restaurant_id = $1
      AND o.status = 'completed'
      AND o.completed_at >= NOW() - INTERVAL '7 days'
    GROUP BY item_name
    ORDER BY total_quantity DESC
    LIMIT 5
  `, [restaurantId]);

  const thisWeek = thisWeekResult.rows[0];
  const prevWeek = prevWeekResult.rows[0];
  const newCustomers = newCustomersResult.rows[0];
  const repeatCustomers = repeatCustomersResult.rows[0];

  // Calculate percentage changes
  const orderChange = prevWeek.order_count > 0
    ? Math.round(((thisWeek.order_count - prevWeek.order_count) / prevWeek.order_count) * 100)
    : thisWeek.order_count > 0 ? 100 : 0;

  const revenueChange = prevWeek.revenue_cents > 0
    ? Math.round(((thisWeek.revenue_cents - prevWeek.revenue_cents) / prevWeek.revenue_cents) * 100)
    : thisWeek.revenue_cents > 0 ? 100 : 0;

  const repeatRate = repeatCustomers.total_customers > 0
    ? Math.round((repeatCustomers.repeat_customers / repeatCustomers.total_customers) * 100)
    : 0;

  return {
    thisWeek: {
      orderCount: parseInt(thisWeek.order_count, 10),
      revenueCents: parseInt(thisWeek.revenue_cents, 10),
      avgOrderCents: Math.round(parseFloat(thisWeek.avg_order_cents)),
    },
    prevWeek: {
      orderCount: parseInt(prevWeek.order_count, 10),
      revenueCents: parseInt(prevWeek.revenue_cents, 10),
    },
    changes: {
      orders: orderChange,
      revenue: revenueChange,
    },
    customers: {
      newCustomers: parseInt(newCustomers.new_customers, 10),
      totalCustomers: parseInt(repeatCustomers.total_customers, 10),
      repeatCustomers: parseInt(repeatCustomers.repeat_customers, 10),
      repeatRate,
    },
    topItems: topItemsResult.rows.map(item => ({
      name: item.item_name,
      quantity: parseInt(item.total_quantity, 10),
      revenueCents: parseInt(item.total_revenue_cents, 10),
    })),
  };
}

/**
 * Format currency from cents
 * @param {number} cents - Amount in cents
 * @returns {string} Formatted currency string
 */
function formatCurrency(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Format change percentage with arrow
 * @param {number} change - Percentage change
 * @returns {string} Formatted change string with arrow
 */
function formatChange(change) {
  if (change > 0) return `+${change}%`;
  if (change < 0) return `${change}%`;
  return '0%';
}

/**
 * Get change color for HTML
 * @param {number} change - Percentage change
 * @returns {string} Color hex code
 */
function getChangeColor(change) {
  if (change > 0) return '#22c55e'; // green
  if (change < 0) return '#ef4444'; // red
  return '#6b7280'; // gray
}

/**
 * Generate HTML email content for weekly digest
 * @param {Object} restaurant - Restaurant data
 * @param {Object} metrics - Weekly metrics
 * @returns {string} HTML email content
 */
function generateDigestHtml(restaurant, metrics) {
  const topItemsHtml = metrics.topItems.length > 0
    ? metrics.topItems.map((item, index) => `
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">${index + 1}. ${item.name}</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right;">${item.quantity} sold</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right;">${formatCurrency(item.revenueCents)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="3" style="padding: 16px 0; text-align: center; color: #6b7280;">No items sold this week</td></tr>';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Weekly Digest - ${restaurant.name}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f3f4f6;">
  <table role="presentation" style="width: 100%; border-collapse: collapse;">
    <tr>
      <td style="padding: 40px 20px;">
        <table role="presentation" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background-color: #1f2937; padding: 32px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">Weekly Digest</h1>
              <p style="margin: 8px 0 0; color: #9ca3af; font-size: 14px;">${restaurant.name}</p>
            </td>
          </tr>

          <!-- Summary Cards -->
          <tr>
            <td style="padding: 32px;">
              <h2 style="margin: 0 0 24px; font-size: 18px; font-weight: 600; color: #1f2937;">This Week's Performance</h2>

              <!-- Metrics Grid -->
              <table role="presentation" style="width: 100%; border-collapse: collapse;">
                <tr>
                  <!-- Orders -->
                  <td style="width: 50%; padding: 16px; background-color: #f9fafb; border-radius: 8px; vertical-align: top;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Orders</p>
                    <p style="margin: 8px 0 0; font-size: 28px; font-weight: 700; color: #1f2937;">${metrics.thisWeek.orderCount}</p>
                    <p style="margin: 4px 0 0; font-size: 14px; color: ${getChangeColor(metrics.changes.orders)};">${formatChange(metrics.changes.orders)} vs last week</p>
                  </td>
                  <td style="width: 16px;"></td>
                  <!-- Revenue -->
                  <td style="width: 50%; padding: 16px; background-color: #f9fafb; border-radius: 8px; vertical-align: top;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Revenue</p>
                    <p style="margin: 8px 0 0; font-size: 28px; font-weight: 700; color: #1f2937;">${formatCurrency(metrics.thisWeek.revenueCents)}</p>
                    <p style="margin: 4px 0 0; font-size: 14px; color: ${getChangeColor(metrics.changes.revenue)};">${formatChange(metrics.changes.revenue)} vs last week</p>
                  </td>
                </tr>
                <tr><td colspan="3" style="height: 16px;"></td></tr>
                <tr>
                  <!-- New Customers -->
                  <td style="width: 50%; padding: 16px; background-color: #f9fafb; border-radius: 8px; vertical-align: top;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">New Customers</p>
                    <p style="margin: 8px 0 0; font-size: 28px; font-weight: 700; color: #1f2937;">${metrics.customers.newCustomers}</p>
                    <p style="margin: 4px 0 0; font-size: 14px; color: #6b7280;">this week</p>
                  </td>
                  <td style="width: 16px;"></td>
                  <!-- Repeat Rate -->
                  <td style="width: 50%; padding: 16px; background-color: #f9fafb; border-radius: 8px; vertical-align: top;">
                    <p style="margin: 0; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Repeat Customer Rate</p>
                    <p style="margin: 8px 0 0; font-size: 28px; font-weight: 700; color: #1f2937;">${metrics.customers.repeatRate}%</p>
                    <p style="margin: 4px 0 0; font-size: 14px; color: #6b7280;">${metrics.customers.repeatCustomers} of ${metrics.customers.totalCustomers} customers</p>
                  </td>
                </tr>
              </table>

              <!-- Average Order Value -->
              <div style="margin-top: 24px; padding: 16px; background-color: #fef3c7; border-radius: 8px;">
                <p style="margin: 0; font-size: 14px; color: #92400e;">
                  <strong>Average Order Value:</strong> ${formatCurrency(metrics.thisWeek.avgOrderCents)}
                </p>
              </div>
            </td>
          </tr>

          <!-- Top Items -->
          <tr>
            <td style="padding: 0 32px 32px;">
              <h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 600; color: #1f2937;">Top Items This Week</h2>
              <table role="presentation" style="width: 100%; border-collapse: collapse;">
                <thead>
                  <tr>
                    <th style="padding: 8px 0; border-bottom: 2px solid #e5e7eb; text-align: left; font-size: 12px; color: #6b7280; text-transform: uppercase;">Item</th>
                    <th style="padding: 8px 0; border-bottom: 2px solid #e5e7eb; text-align: right; font-size: 12px; color: #6b7280; text-transform: uppercase;">Quantity</th>
                    <th style="padding: 8px 0; border-bottom: 2px solid #e5e7eb; text-align: right; font-size: 12px; color: #6b7280; text-transform: uppercase;">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  ${topItemsHtml}
                </tbody>
              </table>
            </td>
          </tr>

          <!-- Week Comparison -->
          <tr>
            <td style="padding: 0 32px 32px;">
              <h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 600; color: #1f2937;">Week-over-Week Comparison</h2>
              <table role="presentation" style="width: 100%; border-collapse: collapse; background-color: #f9fafb; border-radius: 8px;">
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #e5e7eb;"></td>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: 600; font-size: 12px; color: #6b7280;">This Week</td>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: 600; font-size: 12px; color: #6b7280;">Last Week</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #e5e7eb;">Orders</td>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: 600;">${metrics.thisWeek.orderCount}</td>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #e5e7eb; text-align: right; color: #6b7280;">${metrics.prevWeek.orderCount}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px;">Revenue</td>
                  <td style="padding: 12px 16px; text-align: right; font-weight: 600;">${formatCurrency(metrics.thisWeek.revenueCents)}</td>
                  <td style="padding: 12px 16px; text-align: right; color: #6b7280;">${formatCurrency(metrics.prevWeek.revenueCents)}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 24px 32px; background-color: #f9fafb; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #6b7280;">
                This is your weekly digest from Settro. You're receiving this because you're the owner of ${restaurant.name}.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

/**
 * Generate plain text email content for weekly digest
 * @param {Object} restaurant - Restaurant data
 * @param {Object} metrics - Weekly metrics
 * @returns {string} Plain text email content
 */
function generateDigestText(restaurant, metrics) {
  const topItemsText = metrics.topItems.length > 0
    ? metrics.topItems.map((item, index) =>
      `  ${index + 1}. ${item.name} - ${item.quantity} sold (${formatCurrency(item.revenueCents)})`
    ).join('\n')
    : '  No items sold this week';

  return `
Weekly Digest - ${restaurant.name}
${'='.repeat(40)}

THIS WEEK'S PERFORMANCE
-----------------------
Orders: ${metrics.thisWeek.orderCount} (${formatChange(metrics.changes.orders)} vs last week)
Revenue: ${formatCurrency(metrics.thisWeek.revenueCents)} (${formatChange(metrics.changes.revenue)} vs last week)
Average Order Value: ${formatCurrency(metrics.thisWeek.avgOrderCents)}

CUSTOMERS
---------
New Customers: ${metrics.customers.newCustomers}
Repeat Customer Rate: ${metrics.customers.repeatRate}% (${metrics.customers.repeatCustomers} of ${metrics.customers.totalCustomers})

TOP ITEMS THIS WEEK
-------------------
${topItemsText}

WEEK-OVER-WEEK COMPARISON
-------------------------
              This Week    Last Week
Orders:       ${metrics.thisWeek.orderCount.toString().padStart(9)}    ${metrics.prevWeek.orderCount.toString().padStart(9)}
Revenue:      ${formatCurrency(metrics.thisWeek.revenueCents).padStart(9)}    ${formatCurrency(metrics.prevWeek.revenueCents).padStart(9)}

---
This is your weekly digest from Settro.
  `.trim();
}

/**
 * Check if it's time to send the digest (Monday at configured hour)
 * @returns {boolean}
 */
function isDigestTime() {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const hour = now.getHours();

  return dayOfWeek === DIGEST_DAY && hour === DIGEST_HOUR;
}

/**
 * Send weekly digest to a single restaurant
 * @param {Object} restaurant - Restaurant data with owner email
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function sendDigestToRestaurant(restaurant) {
  try {
    const metrics = await getWeeklyMetrics(restaurant.id);

    // Skip if no orders this week and no orders last week
    if (metrics.thisWeek.orderCount === 0 && metrics.prevWeek.orderCount === 0) {
      logger.info('Skipping digest for restaurant with no orders', {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
      });
      return { success: true, skipped: true };
    }

    const html = generateDigestHtml(restaurant, metrics);
    const text = generateDigestText(restaurant, metrics);

    const result = await sendEmail({
      to: restaurant.owner_email,
      subject: `Weekly Digest - ${restaurant.name}`,
      html,
      text,
    });

    if (result.success) {
      logger.info('Weekly digest sent', {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        email: restaurant.owner_email,
        emailId: result.id,
      });
    } else {
      logger.error('Failed to send weekly digest', {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        error: result.error,
      });
    }

    return result;
  } catch (error) {
    logger.error('Error generating weekly digest', {
      restaurantId: restaurant.id,
      error: error.message,
    });
    captureException(error, { context: 'weekly_digest', restaurantId: restaurant.id });
    return { success: false, error: error.message };
  }
}

/**
 * Process all weekly digests
 * @returns {Promise<{sent: number, failed: number, skipped: number}>}
 */
async function processWeeklyDigests() {
  const results = { sent: 0, failed: 0, skipped: 0 };

  try {
    if (!isEmailConfigured()) {
      logger.warn('Email service not configured, skipping weekly digests');
      return results;
    }

    const restaurants = await getEligibleRestaurants();
    logger.info(`Processing weekly digests for ${restaurants.length} restaurants`);

    for (const restaurant of restaurants) {
      const result = await sendDigestToRestaurant(restaurant);

      if (result.skipped) {
        results.skipped++;
      } else if (result.success) {
        results.sent++;
      } else {
        results.failed++;
      }
    }

    logger.info('Weekly digest processing complete', results);

    if (results.failed > 0) {
      captureMessage(`Weekly digest: ${results.failed} failed to send`, 'warning');
    }

    return results;
  } catch (error) {
    logger.error('Error processing weekly digests', error);
    captureException(error, { context: 'weekly_digest_batch' });
    throw error;
  }
}

/**
 * Run digest cycle if it's the right time
 */
async function runDigestCycle() {
  if (!isDigestTime()) {
    logger.debug('Not digest time, skipping');
    return null;
  }

  logger.info('Starting weekly digest cycle');
  return processWeeklyDigests();
}

/**
 * Start the worker
 */
async function runWorker() {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   Settro Weekly Digest Worker                             ║
║                                                           ║
║   Check interval: ${CHECK_INTERVAL_MS}ms                          ║
║   Digest day: ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][DIGEST_DAY]}                                      ║
║   Digest hour: ${DIGEST_HOUR}:00                                       ║
║   Email configured: ${isEmailConfigured() ? 'Yes' : 'No'}                                  ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);

  // Run immediately on start if it's digest time
  const initialResult = await runDigestCycle();
  if (initialResult) {
    console.log(`Initial run: Sent ${initialResult.sent}, Failed ${initialResult.failed}, Skipped ${initialResult.skipped}`);
  } else {
    console.log('Initial run: Not digest time, waiting...');
  }

  // Then check at interval
  setInterval(async () => {
    const result = await runDigestCycle();
    if (result) {
      console.log(`Digest cycle complete: Sent ${result.sent}, Failed ${result.failed}, Skipped ${result.skipped}`);
    }
  }, CHECK_INTERVAL_MS);
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down weekly digest worker...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nShutting down weekly digest worker...');
  process.exit(0);
});

// Export for testing
export {
  getEligibleRestaurants,
  getWeeklyMetrics,
  generateDigestHtml,
  generateDigestText,
  formatCurrency,
  formatChange,
  getChangeColor,
  isDigestTime,
  sendDigestToRestaurant,
  processWeeklyDigests,
  runDigestCycle,
  DIGEST_DAY,
  DIGEST_HOUR,
};

// Run worker if executed directly
runWorker();
