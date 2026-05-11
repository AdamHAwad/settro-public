import crypto from 'crypto';

function normalizeKey() {
  const raw = process.env.AGENCY_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('Missing AGENCY_ENCRYPTION_KEY');
  }

  const trimmed = raw.trim();

  try {
    const b64 = Buffer.from(trimmed, 'base64');
    if (b64.length === 32) return b64;
  } catch {
    // noop
  }

  if (trimmed.length === 64 && /^[a-fA-F0-9]+$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  if (trimmed.length === 32) {
    return Buffer.from(trimmed, 'utf8');
  }

  throw new Error('AGENCY_ENCRYPTION_KEY must be 32-byte raw, 64-char hex, or base64(32-byte)');
}

const KEY = (() => {
  try {
    return normalizeKey();
  } catch {
    return null;
  }
})();

export function canEncrypt() {
  return Boolean(KEY);
}

export function encryptString(value) {
  if (!KEY) throw new Error('Encryption key not configured');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptString(payload) {
  if (!KEY) throw new Error('Encryption key not configured');
  if (!payload || typeof payload !== 'string') throw new Error('Invalid encrypted payload');
  const [ivB64, tagB64, dataB64] = payload.split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Malformed encrypted payload');

  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
