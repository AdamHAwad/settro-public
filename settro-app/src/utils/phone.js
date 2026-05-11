/**
 * Phone Number Utilities
 *
 * Normalizes phone numbers to E.164 format for consistent storage and SMS sending.
 */

/**
 * Normalize a phone number to E.164 format.
 *
 * E.164 format: +[country code][subscriber number]
 * Example: +15851234567
 *
 * @param {string} phone - The phone number to normalize
 * @param {string} defaultCountryCode - Default country code if not present (default: '1' for US/Canada)
 * @returns {string} The normalized phone number in E.164 format
 */
export function normalizePhoneE164(phone, defaultCountryCode = '1') {
  if (!phone) {
    return phone;
  }

  // Remove all non-digit characters except leading +
  let normalized = phone.replace(/[^\d+]/g, '');

  // If it already starts with +, validate and return
  if (normalized.startsWith('+')) {
    // Ensure it has enough digits (minimum 10 for US)
    const digits = normalized.slice(1);
    if (digits.length >= 10) {
      return normalized;
    }
    // Invalid, try to fix
    normalized = digits;
  }

  // Remove leading + if present (we'll add it back)
  normalized = normalized.replace(/^\+/, '');

  // If it starts with the country code, add + and return
  if (normalized.startsWith(defaultCountryCode) && normalized.length >= 11) {
    return `+${normalized}`;
  }

  // If it's exactly 10 digits (US number without country code), add +1
  if (normalized.length === 10) {
    return `+${defaultCountryCode}${normalized}`;
  }

  // If it's 11 digits starting with 1 (US with country code), add +
  if (normalized.length === 11 && normalized.startsWith('1')) {
    return `+${normalized}`;
  }

  // For other lengths, assume it needs the country code
  if (normalized.length >= 10) {
    return `+${defaultCountryCode}${normalized}`;
  }

  // Return with + prefix as best effort
  return `+${normalized}`;
}

/**
 * Validate that a phone number is in valid E.164 format.
 *
 * @param {string} phone - The phone number to validate
 * @returns {boolean} True if valid E.164 format
 */
export function isValidE164(phone) {
  if (!phone) return false;
  // E.164: + followed by 1-15 digits
  return /^\+[1-9]\d{1,14}$/.test(phone);
}

export default {
  normalizePhoneE164,
  isValidE164,
};
