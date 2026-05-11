/**
 * Email Service
 *
 * Provides email sending functionality using Resend.
 * Logs all email events to the database for tracking.
 */

import { Resend } from 'resend';
import logger from '../lib/logger.js';

// Initialize Resend client
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// Default from address
const DEFAULT_FROM = process.env.EMAIL_FROM || 'Settro <noreply@settro.com>';

/**
 * Send an email using Resend
 * @param {Object} options - Email options
 * @param {string} options.to - Recipient email address
 * @param {string} options.subject - Email subject
 * @param {string} options.html - HTML content
 * @param {string} [options.text] - Plain text content (optional)
 * @param {string} [options.from] - From address (optional, uses default)
 * @returns {Promise<{success: boolean, id?: string, error?: string}>}
 */
export async function sendEmail({ to, subject, html, text, from = DEFAULT_FROM }) {
  if (!resend) {
    logger.warn('Email not sent - RESEND_API_KEY not configured', { to, subject });
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const { data, error } = await resend.emails.send({
      from,
      to,
      subject,
      html,
      text,
    });

    if (error) {
      logger.error('Failed to send email', { to, subject, error: error.message });
      return { success: false, error: error.message };
    }

    logger.info('Email sent successfully', { to, subject, id: data.id });
    return { success: true, id: data.id };
  } catch (error) {
    logger.error('Email send error', error);
    return { success: false, error: error.message };
  }
}

/**
 * Check if email service is configured
 * @returns {boolean}
 */
export function isEmailConfigured() {
  return !!resend;
}

export default { sendEmail, isEmailConfigured };
