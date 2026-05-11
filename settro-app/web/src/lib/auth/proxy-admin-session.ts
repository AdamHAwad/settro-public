export const ADMIN_SESSION_COOKIE = "settro_admin_session";

export const ALLOWED_IPS = process.env.ALLOWED_IPS
  ? process.env.ALLOWED_IPS.split(",").map((ip) => ip.trim()).filter(Boolean)
  : [];

function stringToBuffer(str: string): BufferSource {
  return new TextEncoder().encode(str);
}

function arrayBufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeCompare(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let result = aBytes.length ^ bBytes.length;

  for (let i = 0; i < maxLen; i++) {
    result |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }

  return result === 0;
}

export async function verifyAdminSessionInProxy(token: string): Promise<boolean> {
  try {
    const decoded = atob(token);
    const lastDotIndex = decoded.lastIndexOf(".");

    if (lastDotIndex === -1) return false;

    const sessionJson = decoded.substring(0, lastDotIndex);
    const providedSignature = decoded.substring(lastDotIndex + 1);

    const secret =
      process.env.ADMIN_SESSION_SECRET ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      "fallback-secret";

    const key = await crypto.subtle.importKey(
      "raw",
      stringToBuffer(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );

    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      stringToBuffer(sessionJson)
    );

    const expectedSignature = arrayBufferToHex(signature);

    if (!constantTimeCompare(providedSignature, expectedSignature)) {
      return false;
    }

    const session = JSON.parse(sessionJson);

    if (session.expiresAt < Date.now()) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}
