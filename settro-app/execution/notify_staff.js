/**
 * Execution Tool: notify_staff
 *
 * Notifies restaurant staff about an escalation or event.
 *
 * Input (JSON via stdin):
 *   - restaurantId: string (UUID)
 *   - notificationType: string ("escalation" | "order_complete" | "done_received")
 *   - message: string (notification message)
 *   - details: object (additional details)
 *     - contactPhone: string
 *     - conversationState: string
 *     - lastMessage: string
 *     - suggestedAction: string (optional)
 *
 * Output (JSON to stdout):
 *   - success: boolean
 *   - notificationsSent: array of {type, target, success}
 *   - error?: string
 *
 * Exit codes:
 *   0 = at least one notification sent
 *   1 = error or no notifications sent
 */

import { pool } from '../src/db/pool.js';
import twilio from 'twilio';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { restaurantId, notificationType, message, details } = JSON.parse(input);

    if (!restaurantId || !message) {
      console.log(JSON.stringify({ success: false, error: 'Missing required fields: restaurantId, message' }));
      process.exit(1);
    }

    // Get restaurant and notification targets
    const restaurant = await pool.query(`
      SELECT name, twilio_number, staff_notification_targets
      FROM restaurants WHERE id = $1
    `, [restaurantId]);

    if (restaurant.rows.length === 0) {
      console.log(JSON.stringify({ success: false, error: 'Restaurant not found' }));
      process.exit(1);
    }

    const { name: restaurantName, twilio_number, staff_notification_targets } = restaurant.rows[0];
    const targets = staff_notification_targets || [];

    if (targets.length === 0) {
      console.log(JSON.stringify({
        success: false,
        error: 'No staff notification targets configured',
        notificationsSent: [],
      }));
      process.exit(1);
    }

    // Format the notification message
    const fullMessage = formatNotification(restaurantName, notificationType, message, details);

    const notificationsSent = [];
    let anySuccess = false;

    // Send notifications to all targets
    for (const target of targets) {
      try {
        if (target.type === 'sms') {
          const result = await sendSmsNotification(twilio_number, target.target, fullMessage);
          notificationsSent.push({ type: 'sms', target: target.target, success: result.success, error: result.error });
          if (result.success) anySuccess = true;
        } else if (target.type === 'email') {
          // Email sending would go here - stubbed for v1
          notificationsSent.push({ type: 'email', target: target.target, success: false, error: 'Email not implemented in v1' });
        } else if (target.type === 'slack') {
          // Slack webhook would go here - stubbed for v1
          notificationsSent.push({ type: 'slack', target: target.target, success: false, error: 'Slack not implemented in v1' });
        }
      } catch (err) {
        notificationsSent.push({ type: target.type, target: target.target, success: false, error: err.message });
      }
    }

    console.log(JSON.stringify({
      success: anySuccess,
      notificationsSent,
    }));

    process.exit(anySuccess ? 0 : 1);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ success: false, error: error.message }));
    process.exit(1);
  }
}

function formatNotification(restaurantName, notificationType, message, details) {
  const lines = [`[${restaurantName}] ${message}`];

  if (details) {
    if (details.contactPhone) {
      lines.push(`Phone: ${details.contactPhone}`);
    }
    if (details.conversationState) {
      lines.push(`State: ${details.conversationState}`);
    }
    if (details.lastMessage) {
      lines.push(`Last msg: "${details.lastMessage}"`);
    }
    if (details.suggestedAction) {
      lines.push(`Suggested: ${details.suggestedAction}`);
    }
  }

  return lines.join('\n');
}

async function sendSmsNotification(from, to, body) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    return { success: false, error: 'Twilio credentials not configured' };
  }

  try {
    const client = twilio(accountSid, authToken);
    await client.messages.create({ to, from, body });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

main();
