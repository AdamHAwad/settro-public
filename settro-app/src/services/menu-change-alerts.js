/**
 * Menu Change Alert Notifications
 *
 * Sends email and/or SMS notifications to restaurant owners
 * when significant menu changes are detected.
 */

import { sendEmail, isEmailConfigured } from './email.js';
import { sendSms } from './sms.js';
import { query } from '../db/pool.js';
import logger from '../lib/logger.js';
import {
  getAlertPreferences,
  getOwnerContactInfo,
  markAlertsSent,
  formatPrice,
  generateDiffSummary,
} from './menu-change-detector.js';

/**
 * Generate HTML email content for menu change alert
 * @param {string} restaurantName - Restaurant name
 * @param {Object} changes - Changes object from detectMenuChanges
 * @returns {string} HTML email content
 */
function generateAlertEmailHtml(restaurantName, changes) {
  const newItemsHtml = changes.newItems.length > 0 ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #22c55e; font-size: 16px;">
        New Items Added (${changes.newItems.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.newItems.map(item => `
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">
              <strong style="color: #22c55e;">+</strong> ${item.name}
            </td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right; color: #6b7280;">
              ${item.category}
            </td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right;">
              ${formatPrice(item.price_cents)}
            </td>
          </tr>
        `).join('')}
      </table>
    </div>
  ` : '';

  const removedItemsHtml = changes.removedItems.length > 0 ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #ef4444; font-size: 16px;">
        Items Removed (${changes.removedItems.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.removedItems.map(item => `
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">
              <strong style="color: #ef4444;">-</strong> ${item.name}
            </td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right; color: #6b7280;">
              ${item.category}
            </td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right;">
              ${formatPrice(item.price_cents)}
            </td>
          </tr>
        `).join('')}
      </table>
    </div>
  ` : '';

  const priceIncreasesHtml = changes.priceIncreases.length > 0 ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #f97316; font-size: 16px;">
        Price Increases (${changes.priceIncreases.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.priceIncreases.map(item => `
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">
              ${item.name}
            </td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right;">
              <span style="color: #6b7280; text-decoration: line-through;">${formatPrice(item.old_price_cents)}</span>
              <span style="color: #f97316; margin-left: 8px;">${formatPrice(item.new_price_cents)}</span>
              <span style="color: #f97316; margin-left: 4px;">(+${item.change_percent}%)</span>
            </td>
          </tr>
        `).join('')}
      </table>
    </div>
  ` : '';

  const priceDecreasesHtml = changes.priceDecreases.length > 0 ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #22c55e; font-size: 16px;">
        Price Decreases (${changes.priceDecreases.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.priceDecreases.map(item => `
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">
              ${item.name}
            </td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; text-align: right;">
              <span style="color: #6b7280; text-decoration: line-through;">${formatPrice(item.old_price_cents)}</span>
              <span style="color: #22c55e; margin-left: 8px;">${formatPrice(item.new_price_cents)}</span>
              <span style="color: #22c55e; margin-left: 4px;">(${item.change_percent}%)</span>
            </td>
          </tr>
        `).join('')}
      </table>
    </div>
  ` : '';

  const totalChanges =
    changes.newItems.length +
    changes.removedItems.length +
    changes.priceIncreases.length +
    changes.priceDecreases.length;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Menu Changes Detected - ${restaurantName}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f3f4f6;">
  <table role="presentation" style="width: 100%; border-collapse: collapse;">
    <tr>
      <td style="padding: 40px 20px;">
        <table role="presentation" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td style="background-color: #1f2937; padding: 32px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">Menu Changes Detected</h1>
              <p style="margin: 8px 0 0; color: #9ca3af; font-size: 14px;">${restaurantName}</p>
            </td>
          </tr>

          <!-- Alert Banner -->
          <tr>
            <td style="padding: 24px 32px 0;">
              <div style="background-color: #fef3c7; border-left: 4px solid #f59e0b; padding: 16px; border-radius: 4px;">
                <p style="margin: 0; color: #92400e; font-size: 14px;">
                  <strong>${totalChanges} menu change${totalChanges !== 1 ? 's' : ''}</strong> detected during today's menu sync. Please review the changes below.
                </p>
              </div>
            </td>
          </tr>

          <!-- Changes Content -->
          <tr>
            <td style="padding: 32px;">
              ${newItemsHtml}
              ${removedItemsHtml}
              ${priceIncreasesHtml}
              ${priceDecreasesHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 24px 32px; background-color: #f9fafb; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #6b7280;">
                This alert was sent because your menu sync detected significant changes. You can manage your alert preferences in your Settro dashboard.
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
 * Generate plain text email content for menu change alert
 * @param {string} restaurantName - Restaurant name
 * @param {Object} changes - Changes object from detectMenuChanges
 * @returns {string} Plain text email content
 */
function generateAlertEmailText(restaurantName, changes) {
  const totalChanges =
    changes.newItems.length +
    changes.removedItems.length +
    changes.priceIncreases.length +
    changes.priceDecreases.length;

  return `
Menu Changes Detected - ${restaurantName}
${'='.repeat(50)}

${totalChanges} menu change${totalChanges !== 1 ? 's' : ''} detected during today's menu sync.

${generateDiffSummary(changes)}

---
This alert was sent because your menu sync detected significant changes.
You can manage your alert preferences in your Settro dashboard.
  `.trim();
}

/**
 * Generate SMS message for menu change alert
 * @param {string} restaurantName - Restaurant name
 * @param {Object} changes - Changes object from detectMenuChanges
 * @returns {string} SMS message
 */
function generateAlertSms(restaurantName, changes) {
  const parts = [];

  if (changes.newItems.length > 0) {
    parts.push(`${changes.newItems.length} new item${changes.newItems.length !== 1 ? 's' : ''}`);
  }
  if (changes.removedItems.length > 0) {
    parts.push(`${changes.removedItems.length} removed`);
  }
  if (changes.priceIncreases.length > 0) {
    parts.push(`${changes.priceIncreases.length} price increase${changes.priceIncreases.length !== 1 ? 's' : ''}`);
  }
  if (changes.priceDecreases.length > 0) {
    parts.push(`${changes.priceDecreases.length} price decrease${changes.priceDecreases.length !== 1 ? 's' : ''}`);
  }

  const summary = parts.join(', ');

  return `Menu Alert for ${restaurantName}: ${summary}. Check your email or Settro dashboard for details.`;
}

/**
 * Send menu change alert notifications
 * @param {string} restaurantId - Restaurant UUID
 * @param {string} restaurantName - Restaurant name
 * @param {Object} changes - Changes object from detectMenuChanges
 * @param {Array<string>} alertIds - IDs of alert records to mark as sent
 * @returns {Promise<{emailSent: boolean, smsSent: boolean}>}
 */
export async function sendMenuChangeAlert(restaurantId, restaurantName, changes, alertIds = []) {
  const result = { emailSent: false, smsSent: false };

  try {
    // Get alert preferences
    const prefs = await getAlertPreferences(restaurantId);
    if (!prefs) {
      logger.warn('No alert preferences found', { restaurantId });
      return result;
    }

    // Filter changes based on preferences
    const filteredChanges = {
      newItems: prefs.alert_on_new_items ? changes.newItems : [],
      removedItems: prefs.alert_on_removed_items ? changes.removedItems : [],
      priceIncreases: prefs.alert_on_price_change ? changes.priceIncreases : [],
      priceDecreases: prefs.alert_on_price_change ? changes.priceDecreases : [],
      hasSignificantChanges: false,
    };

    filteredChanges.hasSignificantChanges =
      filteredChanges.newItems.length > 0 ||
      filteredChanges.removedItems.length > 0 ||
      filteredChanges.priceIncreases.length > 0 ||
      filteredChanges.priceDecreases.length > 0;

    if (!filteredChanges.hasSignificantChanges) {
      logger.info('No changes to alert based on preferences', { restaurantId });
      return result;
    }

    // Get contact info
    const contact = await getOwnerContactInfo(restaurantId);

    // Send email if configured
    if (prefs.notify_via_email && (contact.email || prefs.alert_email)) {
      const toEmail = prefs.alert_email || contact.email;

      if (isEmailConfigured()) {
        const emailResult = await sendEmail({
          to: toEmail,
          subject: `Menu Changes Detected - ${restaurantName}`,
          html: generateAlertEmailHtml(restaurantName, filteredChanges),
          text: generateAlertEmailText(restaurantName, filteredChanges),
        });

        result.emailSent = emailResult.success;

        if (emailResult.success) {
          logger.info('Menu change alert email sent', {
            restaurantId,
            to: toEmail,
            emailId: emailResult.id,
          });
        } else {
          logger.error('Failed to send menu change alert email', {
            restaurantId,
            to: toEmail,
            error: emailResult.error,
          });
        }
      } else {
        logger.warn('Email not configured, skipping email alert', { restaurantId });
      }
    }

    // Send SMS if configured
    if (prefs.notify_via_sms && (contact.phone || prefs.alert_phone)) {
      const toPhone = prefs.alert_phone || contact.phone;

      // Get restaurant's Twilio number
      const restaurantResult = await query(`
        SELECT twilio_number FROM restaurants WHERE id = $1
      `, [restaurantId]);

      const fromPhone = restaurantResult.rows[0]?.twilio_number;

      if (fromPhone && toPhone) {
        try {
          const smsResult = await sendSms({
            to: toPhone,
            from: fromPhone,
            body: generateAlertSms(restaurantName, filteredChanges),
            restaurantId,
          });

          result.smsSent = smsResult.success;

          if (smsResult.success) {
            logger.info('Menu change alert SMS sent', {
              restaurantId,
              to: toPhone,
              messageSid: smsResult.messageSid,
            });
          } else {
            logger.error('Failed to send menu change alert SMS', {
              restaurantId,
              to: toPhone,
              error: smsResult.error,
            });
          }
        } catch (smsError) {
          logger.error('SMS send error', { restaurantId, error: smsError.message });
        }
      } else {
        logger.warn('SMS not sent - missing phone numbers', {
          restaurantId,
          hasFromPhone: !!fromPhone,
          hasToPhone: !!toPhone,
        });
      }
    }

    // Mark alerts as sent
    if (alertIds.length > 0 && (result.emailSent || result.smsSent)) {
      let sentVia = 'email';
      if (result.emailSent && result.smsSent) {
        sentVia = 'both';
      } else if (result.smsSent) {
        sentVia = 'sms';
      }

      await markAlertsSent(alertIds, sentVia);
    }

    return result;
  } catch (error) {
    logger.error('Error sending menu change alert', {
      restaurantId,
      error: error.message,
    });
    throw error;
  }
}

/**
 * Process menu changes and send alerts for a restaurant
 * This is the main entry point called from the menu callback
 * @param {string} restaurantId - Restaurant UUID
 * @param {Object} oldMenuData - Previous menu data
 * @param {Object} newMenuData - New menu data
 * @returns {Promise<{changes: Object, alertsSent: boolean}>}
 */
export async function processMenuChangesAndAlert(restaurantId, oldMenuData, newMenuData) {
  const { detectMenuChanges, saveMenuChanges, getAlertPreferences } = await import('./menu-change-detector.js');

  // Get restaurant name
  const restaurantResult = await query(`
    SELECT name FROM restaurants WHERE id = $1
  `, [restaurantId]);

  const restaurantName = restaurantResult.rows[0]?.name || 'Your Restaurant';

  // Get preferences for threshold
  const prefs = await getAlertPreferences(restaurantId);
  const threshold = prefs?.price_change_threshold_percent || 10;

  // Detect changes
  const changes = detectMenuChanges(oldMenuData, newMenuData, threshold);

  if (!changes.hasSignificantChanges) {
    logger.info('No significant menu changes detected', { restaurantId });
    return { changes, alertsSent: false };
  }

  // Save changes to database
  const savedAlerts = await saveMenuChanges(restaurantId, changes);
  const alertIds = savedAlerts.map(a => a.id);

  // Send notifications
  const alertResult = await sendMenuChangeAlert(restaurantId, restaurantName, changes, alertIds);

  logger.info('Menu change processing complete', {
    restaurantId,
    restaurantName,
    totalChanges: savedAlerts.length,
    emailSent: alertResult.emailSent,
    smsSent: alertResult.smsSent,
  });

  return {
    changes,
    alertsSent: alertResult.emailSent || alertResult.smsSent,
  };
}

export default {
  sendMenuChangeAlert,
  processMenuChangesAndAlert,
  generateAlertEmailHtml,
  generateAlertEmailText,
  generateAlertSms,
};
