/**
 * Menu Change Alert Notifications
 *
 * Sends email and/or SMS notifications to restaurant owners
 * when significant menu changes are detected.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import {
  MenuChanges,
  getAlertPreferences,
  formatPrice,
  generateDiffSummary,
} from "./menu-change-detector";

// Initialize Resend client
const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

const DEFAULT_FROM = process.env.EMAIL_FROM || "Settro <noreply@settro.com>";

interface OwnerContactInfo {
  email: string | null;
  phone: string | null;
  name: string | null;
}

/**
 * Generate HTML email content for menu change alert
 */
function generateAlertEmailHtml(
  restaurantName: string,
  changes: MenuChanges
): string {
  const newItemsHtml =
    changes.newItems.length > 0
      ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #22c55e; font-size: 16px;">
        New Items Added (${changes.newItems.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.newItems
          .map(
            (item) => `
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
        `
          )
          .join("")}
      </table>
    </div>
  `
      : "";

  const removedItemsHtml =
    changes.removedItems.length > 0
      ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #ef4444; font-size: 16px;">
        Items Removed (${changes.removedItems.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.removedItems
          .map(
            (item) => `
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
        `
          )
          .join("")}
      </table>
    </div>
  `
      : "";

  const priceIncreasesHtml =
    changes.priceIncreases.length > 0
      ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #f97316; font-size: 16px;">
        Price Increases (${changes.priceIncreases.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.priceIncreases
          .map(
            (item) => `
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
        `
          )
          .join("")}
      </table>
    </div>
  `
      : "";

  const priceDecreasesHtml =
    changes.priceDecreases.length > 0
      ? `
    <div style="margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px; color: #22c55e; font-size: 16px;">
        Price Decreases (${changes.priceDecreases.length})
      </h3>
      <table style="width: 100%; border-collapse: collapse;">
        ${changes.priceDecreases
          .map(
            (item) => `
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
        `
          )
          .join("")}
      </table>
    </div>
  `
      : "";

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
                  <strong>${totalChanges} menu change${totalChanges !== 1 ? "s" : ""}</strong> detected during today's menu sync. Please review the changes below.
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
 */
function generateAlertEmailText(
  restaurantName: string,
  changes: MenuChanges
): string {
  const totalChanges =
    changes.newItems.length +
    changes.removedItems.length +
    changes.priceIncreases.length +
    changes.priceDecreases.length;

  return `
Menu Changes Detected - ${restaurantName}
${"=".repeat(50)}

${totalChanges} menu change${totalChanges !== 1 ? "s" : ""} detected during today's menu sync.

${generateDiffSummary(changes)}

---
This alert was sent because your menu sync detected significant changes.
You can manage your alert preferences in your Settro dashboard.
  `.trim();
}

/**
 * Generate SMS message for menu change alert
 */
function generateAlertSms(restaurantName: string, changes: MenuChanges): string {
  const parts: string[] = [];

  if (changes.newItems.length > 0) {
    parts.push(
      `${changes.newItems.length} new item${changes.newItems.length !== 1 ? "s" : ""}`
    );
  }
  if (changes.removedItems.length > 0) {
    parts.push(`${changes.removedItems.length} removed`);
  }
  if (changes.priceIncreases.length > 0) {
    parts.push(
      `${changes.priceIncreases.length} price increase${changes.priceIncreases.length !== 1 ? "s" : ""}`
    );
  }
  if (changes.priceDecreases.length > 0) {
    parts.push(
      `${changes.priceDecreases.length} price decrease${changes.priceDecreases.length !== 1 ? "s" : ""}`
    );
  }

  const summary = parts.join(", ");

  return `Menu Alert for ${restaurantName}: ${summary}. Check your email or Settro dashboard for details.`;
}

/**
 * Get owner contact info for a restaurant
 */
async function getOwnerContactInfo(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<OwnerContactInfo> {
  // First check alert preferences for custom contact info
  const { data: prefs } = await supabase
    .from("menu_alert_preferences")
    .select("alert_email, alert_phone")
    .eq("restaurant_id", restaurantId)
    .single();

  if (prefs && (prefs.alert_email || prefs.alert_phone)) {
    return {
      email: prefs.alert_email,
      phone: prefs.alert_phone,
      name: null,
    };
  }

  // Fall back to owner from user_restaurants
  const { data: owner } = await supabase
    .from("user_restaurants")
    .select(
      `
      user_id,
      restaurants!inner (rep_phone, rep_first_name)
    `
    )
    .eq("restaurant_id", restaurantId)
    .eq("role", "owner")
    .single();

  if (owner) {
    const { data: user } = await supabase
      .from("app_users")
      .select("email")
      .eq("id", owner.user_id)
      .maybeSingle();

    const restaurant = owner.restaurants as unknown as {
      rep_phone: string | null;
      rep_first_name: string | null;
    };

    return {
      email: user?.email || null,
      phone: restaurant?.rep_phone || null,
      name: restaurant?.rep_first_name || null,
    };
  }

  return { email: null, phone: null, name: null };
}

/**
 * Mark alerts as sent
 */
async function markAlertsSent(
  supabase: SupabaseClient,
  alertIds: string[],
  sentVia: "email" | "sms" | "both"
): Promise<void> {
  if (!alertIds || alertIds.length === 0) return;

  await supabase
    .from("menu_change_alerts")
    .update({
      alert_sent_at: new Date().toISOString(),
      alert_sent_via: sentVia,
    })
    .in("id", alertIds);
}

/**
 * Send email using Resend
 */
async function sendEmail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  if (!resend) {
    console.warn("Email not sent - RESEND_API_KEY not configured");
    return { success: false, error: "Email service not configured" };
  }

  try {
    const { data, error } = await resend.emails.send({
      from: DEFAULT_FROM,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    });

    if (error) {
      console.error("Failed to send email:", error);
      return { success: false, error: error.message };
    }

    return { success: true, id: data?.id };
  } catch (err) {
    const error = err as Error;
    console.error("Email send error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Send SMS using Twilio
 */
async function sendSms(
  to: string,
  from: string,
  body: string
): Promise<{ success: boolean; messageSid?: string; error?: string }> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    console.warn("SMS not sent - Twilio credentials not configured");
    return { success: false, error: "SMS service not configured" };
  }

  try {
    // Use Twilio REST API directly
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization:
            "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: to,
          From: from,
          Body: body,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.message || "SMS send failed" };
    }

    return { success: true, messageSid: data.sid };
  } catch (err) {
    const error = err as Error;
    console.error("SMS send error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Send menu change alert notifications
 */
export async function sendMenuChangeAlert(
  supabase: SupabaseClient,
  restaurantId: string,
  restaurantName: string,
  changes: MenuChanges,
  alertIds: string[] = [],
  twilioNumber?: string | null
): Promise<{ emailSent: boolean; smsSent: boolean }> {
  const result = { emailSent: false, smsSent: false };

  try {
    // Get alert preferences
    const prefs = await getAlertPreferences(supabase, restaurantId);

    // Filter changes based on preferences
    const filteredChanges: MenuChanges = {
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
      console.log("No changes to alert based on preferences", { restaurantId });
      return result;
    }

    // Get contact info
    const contact = await getOwnerContactInfo(supabase, restaurantId);

    // Send email if configured
    if (prefs.notify_via_email && (contact.email || prefs.alert_email)) {
      const toEmail = prefs.alert_email || contact.email;

      if (toEmail) {
        const emailResult = await sendEmail({
          to: toEmail,
          subject: `Menu Changes Detected - ${restaurantName}`,
          html: generateAlertEmailHtml(restaurantName, filteredChanges),
          text: generateAlertEmailText(restaurantName, filteredChanges),
        });

        result.emailSent = emailResult.success;

        if (emailResult.success) {
          console.log("Menu change alert email sent", {
            restaurantId,
            to: toEmail,
            emailId: emailResult.id,
          });
        }
      }
    }

    // Send SMS if configured
    if (prefs.notify_via_sms && (contact.phone || prefs.alert_phone)) {
      const toPhone = prefs.alert_phone || contact.phone;

      if (twilioNumber && toPhone) {
        const smsResult = await sendSms(
          toPhone,
          twilioNumber,
          generateAlertSms(restaurantName, filteredChanges)
        );

        result.smsSent = smsResult.success;

        if (smsResult.success) {
          console.log("Menu change alert SMS sent", {
            restaurantId,
            to: toPhone,
            messageSid: smsResult.messageSid,
          });
        }
      }
    }

    // Mark alerts as sent
    if (alertIds.length > 0 && (result.emailSent || result.smsSent)) {
      let sentVia: "email" | "sms" | "both" = "email";
      if (result.emailSent && result.smsSent) {
        sentVia = "both";
      } else if (result.smsSent) {
        sentVia = "sms";
      }

      await markAlertsSent(supabase, alertIds, sentVia);
    }

    return result;
  } catch (err) {
    const error = err as Error;
    console.error("Error sending menu change alert:", {
      restaurantId,
      error: error.message,
    });
    throw error;
  }
}
