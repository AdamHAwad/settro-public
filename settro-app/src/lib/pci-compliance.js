/**
 * PCI-DSS Compliance Utilities (Node.js Backend)
 *
 * This module provides utilities for handling sensitive payment data
 * in a PCI-DSS compliant manner.
 *
 * Key principles:
 * - Never log full card numbers, CVV/CVC, or sensitive authentication data
 * - Mask PAN to show only last 4 digits when needed for reference
 * - Encrypt sensitive data at rest (e.g., API keys)
 * - Implement secure data retention and deletion policies
 */

import crypto from 'crypto';

/**
 * Field names that contain sensitive payment data and should be redacted.
 */
const SENSITIVE_FIELDS = [
  'number',
  'card_number',
  'cardNumber',
  'pan',
  'cvc',
  'cvv',
  'cvv2',
  'cvc2',
  'security_code',
  'securityCode',
  'exp_month',
  'expMonth',
  'exp_year',
  'expYear',
  'expiration',
  'expiry',
  'encrypted_card',
  'encryptedCard',
  'api_key',
  'apiKey',
];

/**
 * Patterns that match sensitive payment data that should never be logged.
 */
const SENSITIVE_PATTERNS = [
  // Credit card numbers (13-19 digits, with or without spaces/dashes)
  /\b(?:\d[ -]*?){13,19}\b/g,
  // CVV/CVC (3-4 digit codes near related keywords)
  /\b(?:cvv|cvc|cvv2|cvc2|security.?code)['":\s]*\d{3,4}\b/gi,
];

/**
 * Masks a credit card number to show only the last 4 digits.
 *
 * @param {string} cardNumber - The full card number
 * @returns {string} Masked card number or "[INVALID]" if input is invalid
 */
export function maskCardNumber(cardNumber) {
  const digitsOnly = String(cardNumber || '').replace(/\D/g, '');
  if (digitsOnly.length < 4) {
    return '[INVALID]';
  }
  const last4 = digitsOnly.slice(-4);
  return `****-****-****-${last4}`;
}

/**
 * Sanitizes a string by masking any detected card numbers or sensitive patterns.
 *
 * @param {string} str - String to sanitize
 * @returns {string} Sanitized string
 */
function sanitizeString(str) {
  let result = str;
  for (const pattern of SENSITIVE_PATTERNS) {
    result = result.replace(pattern, '[REDACTED]');
  }
  return result;
}

/**
 * Sanitizes an object by redacting sensitive payment fields.
 * Creates a deep copy and replaces sensitive values with "[REDACTED]".
 *
 * @param {*} obj - Object to sanitize
 * @returns {*} Sanitized copy of the object
 */
export function sanitizeForLogging(obj) {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (typeof obj === 'string') {
    return sanitizeString(obj);
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeForLogging(item));
  }

  if (typeof obj === 'object') {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      if (SENSITIVE_FIELDS.some((field) => key.toLowerCase().includes(field.toLowerCase()))) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = sanitizeForLogging(value);
      } else if (typeof value === 'string') {
        sanitized[key] = sanitizeString(value);
      } else {
        sanitized[key] = value;
      }
    }
    return sanitized;
  }

  return obj;
}

/**
 * Creates a safe error object for logging that excludes sensitive data.
 *
 * @param {*} error - The original error
 * @param {object} context - Additional context to include (will be sanitized)
 * @returns {object} Safe error object for logging
 */
export function createSafeErrorLog(error, context = null) {
  const safeError = {
    message: 'Unknown error',
  };

  if (error instanceof Error) {
    safeError.message = sanitizeString(error.message);
    safeError.name = error.name;
    if (error.stack) {
      safeError.stack = sanitizeString(error.stack);
    }
  } else if (typeof error === 'string') {
    safeError.message = sanitizeString(error);
  } else if (error && typeof error === 'object') {
    safeError.message = sanitizeString(JSON.stringify(sanitizeForLogging(error)));
  }

  if (context) {
    safeError.context = sanitizeForLogging(context);
  }

  return safeError;
}

/**
 * Derives an encryption key from the service role key.
 * Uses PBKDF2 with a project-specific salt.
 *
 * @returns {Buffer} 32-byte encryption key
 */
function deriveEncryptionKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for encryption');
  }
  // Use a fixed salt derived from the project URL for consistency
  const projectUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'settro';
  const salt = crypto.createHash('sha256').update(projectUrl).digest();
  return crypto.pbkdf2Sync(secret, salt, 100000, 32, 'sha256');
}

/**
 * Encrypts sensitive data (like API keys) for storage at rest.
 * Uses AES-256-GCM with a unique IV for each encryption.
 *
 * @param {string} plaintext - The data to encrypt
 * @returns {string} Base64-encoded encrypted data with IV prefix
 */
export function encryptSensitiveData(plaintext) {
  if (!plaintext) {
    return plaintext;
  }

  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'base64');
  encrypted += cipher.final('base64');
  const authTag = cipher.getAuthTag();

  // Format: iv:authTag:ciphertext (all base64)
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted}`;
}

/**
 * Decrypts sensitive data that was encrypted with encryptSensitiveData.
 *
 * @param {string} encryptedData - The encrypted data in format iv:authTag:ciphertext
 * @returns {string} The decrypted plaintext
 */
export function decryptSensitiveData(encryptedData) {
  if (!encryptedData) {
    return encryptedData;
  }

  // Check if data is already plaintext (for migration)
  if (!encryptedData.includes(':')) {
    return encryptedData;
  }

  const parts = encryptedData.split(':');
  if (parts.length !== 3) {
    // Not in encrypted format, return as-is (migration case)
    return encryptedData;
  }

  try {
    const key = deriveEncryptionKey();
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = parts[2];

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, 'base64', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (error) {
    // Decryption failed - might be plaintext or corrupted
    // Return as-is to allow migration
    console.warn('Decryption failed, returning data as-is (may be plaintext)');
    return encryptedData;
  }
}

/**
 * Checks if a string appears to be encrypted (in our format).
 *
 * @param {string} data - String to check
 * @returns {boolean} True if the string appears to be encrypted
 */
export function isEncrypted(data) {
  if (!data || typeof data !== 'string') {
    return false;
  }
  const parts = data.split(':');
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

/**
 * Constants for PCI compliance
 */
export const PCI_CONSTANTS = {
  // Maximum time (in hours) to retain any encrypted card payloads (legacy; kept for safety)
  ENCRYPTED_CARD_RETENTION_HOURS: 24,
  // Maximum time (in minutes) payment tokens are valid
  PAYMENT_TOKEN_EXPIRY_MINUTES: 15,
  // Log prefix for PCI-related audit logs
  AUDIT_LOG_PREFIX: '[PCI-AUDIT]',
};

/**
 * Logs a PCI-relevant audit event.
 *
 * @param {string} event - Type of event
 * @param {object} details - Event details (will be sanitized)
 */
export function logPciAuditEvent(event, details) {
  const sanitizedDetails = sanitizeForLogging(details);
  console.log(
    `${PCI_CONSTANTS.AUDIT_LOG_PREFIX} ${event}:`,
    JSON.stringify({
      timestamp: new Date().toISOString(),
      event,
      ...sanitizedDetails,
    })
  );
}

export default {
  maskCardNumber,
  sanitizeForLogging,
  createSafeErrorLog,
  encryptSensitiveData,
  decryptSensitiveData,
  isEncrypted,
  logPciAuditEvent,
  PCI_CONSTANTS,
};
