/**
 * Normalize buyer/recipient phone values for provider APIs.
 *
 * Square accepts:
 * - leading + country code, and
 * - 9-16 digits total.
 *
 * We normalize to canonical E.164-like `+<digits>` and return `null` when
 * the input is clearly not a phone number.
 */
export function normalizeProviderPhone(value, defaultCountryCode = '1') {
  if (!value) return null;

  const raw = String(value).trim();
  if (!raw) return null;

  // Reject identifiers/placeholders that include alphabetic characters
  // (for example: "facebook:12345", "instagram:abc").
  if (/[A-Za-z]/.test(raw)) return null;

  const startsWithPlus = raw.startsWith('+');
  const digits = raw.replace(/[^\d]/g, '');

  if (!digits) return null;

  if (startsWithPlus) {
    if (digits.length < 9 || digits.length > 16) return null;
    return `+${digits}`;
  }

  // Common US/CA local formats.
  if (digits.length === 10) {
    return `+${defaultCountryCode}${digits}`;
  }
  if (digits.length === 11 && digits.startsWith(defaultCountryCode)) {
    return `+${digits}`;
  }

  // International numbers without +.
  if (digits.length >= 9 && digits.length <= 16) {
    return `+${digits}`;
  }

  return null;
}

export default {
  normalizeProviderPhone,
};
