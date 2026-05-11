/**
 * Admin 2FA (TOTP) Utilities
 *
 * Implements TOTP (Time-based One-Time Password) for admin two-factor authentication.
 * Uses Google Authenticator compatible settings (SHA1, 6 digits, 30 second period).
 */

import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import crypto from "crypto";
import { encryptSensitiveData, decryptSensitiveData } from "./pci-compliance";
import { createAdminClient } from "./supabase/admin";

const TOTP_ISSUER = "Settro Admin";
const TOTP_ALGORITHM = "SHA1";
const TOTP_DIGITS = 6;
const TOTP_PERIOD = 30;
const BACKUP_CODE_COUNT = 10;
const BACKUP_CODE_LENGTH = 8;

export interface TwoFactorSetupData {
  secret: string;
  qrCodeDataUrl: string;
  backupCodes: string[];
}

export interface Admin2FAStatus {
  enabled: boolean;
  enabledAt: string | null;
  lastUsedAt: string | null;
}

/**
 * Generate a new TOTP secret for 2FA setup.
 */
export function generateTotpSecret(): string {
  // Generate a 20-byte random secret (160 bits, standard for TOTP)
  const secretBytes = crypto.randomBytes(20);
  // Convert to base32 for TOTP compatibility
  return base32Encode(secretBytes);
}

/**
 * Generate backup codes for account recovery.
 */
export function generateBackupCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < BACKUP_CODE_COUNT; i++) {
    // Generate random alphanumeric codes
    const code = crypto
      .randomBytes(BACKUP_CODE_LENGTH)
      .toString("hex")
      .slice(0, BACKUP_CODE_LENGTH)
      .toUpperCase();
    codes.push(code);
  }
  return codes;
}

/**
 * Hash backup codes for storage (one-way hash).
 */
export function hashBackupCodes(codes: string[]): string {
  const hashed = codes.map((code) =>
    crypto.createHash("sha256").update(code.toUpperCase()).digest("hex")
  );
  return JSON.stringify(hashed);
}

/**
 * Verify a backup code against stored hashes.
 * Returns the index of the matched code, or -1 if not found.
 */
export function verifyBackupCode(code: string, hashedCodes: string): number {
  const hashes: string[] = JSON.parse(hashedCodes);
  const codeHash = crypto
    .createHash("sha256")
    .update(code.toUpperCase())
    .digest("hex");

  for (let i = 0; i < hashes.length; i++) {
    if (hashes[i] && hashes[i] === codeHash) {
      return i;
    }
  }
  return -1;
}

/**
 * Mark a backup code as used (replace with null).
 */
export function markBackupCodeUsed(hashedCodes: string, index: number): string {
  const hashes: string[] = JSON.parse(hashedCodes);
  hashes[index] = "";
  return JSON.stringify(hashes);
}

/**
 * Generate QR code data URL for TOTP setup.
 */
export async function generateQrCodeDataUrl(
  secret: string,
  username: string
): Promise<string> {
  const totp = new OTPAuth.TOTP({
    issuer: TOTP_ISSUER,
    label: username,
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD,
    secret: OTPAuth.Secret.fromBase32(secret),
  });

  const uri = totp.toString();
  return QRCode.toDataURL(uri);
}

/**
 * Verify a TOTP code against the secret.
 * Allows 1 period of drift (30 seconds before/after).
 */
export function verifyTotpCode(secret: string, code: string): boolean {
  const totp = new OTPAuth.TOTP({
    issuer: TOTP_ISSUER,
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD,
    secret: OTPAuth.Secret.fromBase32(secret),
  });

  // Allow 1 period of drift (window = 1 means current + 1 before/after)
  const delta = totp.validate({ token: code, window: 1 });
  return delta !== null;
}

/**
 * Base32 encoding for TOTP secrets.
 */
function base32Encode(buffer: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let output = "";

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Get the current 2FA status from the database.
 */
export async function get2FAStatus(): Promise<Admin2FAStatus> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("admin_2fa_settings")
    .select("enabled, enabled_at, last_used_at")
    .single();

  if (error || !data) {
    return { enabled: false, enabledAt: null, lastUsedAt: null };
  }

  return {
    enabled: data.enabled,
    enabledAt: data.enabled_at,
    lastUsedAt: data.last_used_at,
  };
}

/**
 * Start 2FA setup: generate secret and QR code.
 */
export async function start2FASetup(username: string): Promise<TwoFactorSetupData> {
  const secret = generateTotpSecret();
  const backupCodes = generateBackupCodes();
  const qrCodeDataUrl = await generateQrCodeDataUrl(secret, username);

  // Store encrypted secret temporarily (not enabled yet)
  const supabase = createAdminClient();
  const encryptedSecret = encryptSensitiveData(secret);
  const hashedBackupCodes = hashBackupCodes(backupCodes);

  await supabase
    .from("admin_2fa_settings")
    .update({
      totp_secret_encrypted: encryptedSecret,
      backup_codes_hash: hashedBackupCodes,
      enabled: false,
    })
    .eq("singleton_key", true);

  return {
    secret,
    qrCodeDataUrl,
    backupCodes,
  };
}

/**
 * Complete 2FA setup by verifying a code.
 */
export async function complete2FASetup(code: string): Promise<boolean> {
  const supabase = createAdminClient();

  const { data } = await supabase
    .from("admin_2fa_settings")
    .select("totp_secret_encrypted")
    .single();

  if (!data?.totp_secret_encrypted) {
    return false;
  }

  const secret = decryptSensitiveData(data.totp_secret_encrypted);
  const isValid = verifyTotpCode(secret, code);

  if (isValid) {
    await supabase
      .from("admin_2fa_settings")
      .update({
        enabled: true,
        enabled_at: new Date().toISOString(),
      })
      .eq("singleton_key", true);
  }

  return isValid;
}

/**
 * Verify 2FA code during login.
 */
export async function verify2FACode(code: string): Promise<{ success: boolean; isBackupCode?: boolean }> {
  const supabase = createAdminClient();

  const { data } = await supabase
    .from("admin_2fa_settings")
    .select("totp_secret_encrypted, backup_codes_hash, enabled")
    .single();

  if (!data?.enabled || !data?.totp_secret_encrypted) {
    return { success: false };
  }

  const secret = decryptSensitiveData(data.totp_secret_encrypted);

  // First try TOTP code
  if (verifyTotpCode(secret, code)) {
    await supabase
      .from("admin_2fa_settings")
      .update({ last_used_at: new Date().toISOString() })
      .eq("singleton_key", true);
    return { success: true, isBackupCode: false };
  }

  // Try backup code
  if (data.backup_codes_hash) {
    const backupIndex = verifyBackupCode(code, data.backup_codes_hash);
    if (backupIndex !== -1) {
      // Mark backup code as used
      const updatedHashes = markBackupCodeUsed(data.backup_codes_hash, backupIndex);
      await supabase
        .from("admin_2fa_settings")
        .update({
          backup_codes_hash: updatedHashes,
          last_used_at: new Date().toISOString(),
        })
        .eq("singleton_key", true);
      return { success: true, isBackupCode: true };
    }
  }

  return { success: false };
}

/**
 * Disable 2FA (requires password verification first).
 */
export async function disable2FA(): Promise<void> {
  const supabase = createAdminClient();

  await supabase
    .from("admin_2fa_settings")
    .update({
      totp_secret_encrypted: null,
      backup_codes_hash: null,
      enabled: false,
      enabled_at: null,
    })
    .eq("singleton_key", true);
}

/**
 * Log 2FA audit event.
 */
export async function log2FAAuditEvent(
  eventType: "setup_started" | "setup_completed" | "verify_success" | "verify_failed" | "disabled" | "backup_code_used",
  ipAddress?: string,
  userAgent?: string,
  details?: Record<string, unknown>
): Promise<void> {
  const supabase = createAdminClient();

  await supabase.from("admin_2fa_audit_log").insert({
    event_type: eventType,
    ip_address: ipAddress || null,
    user_agent: userAgent || null,
    details: details || null,
  });
}
