import crypto from "crypto";

function verifySignature(
  payload: string,
  signature: string | null,
  appSecret: string,
  algorithm: "sha256" | "sha1"
): boolean {
  if (!signature) return false;

  const expectedSignature =
    `${algorithm}=` +
    crypto.createHmac(algorithm, appSecret).update(payload).digest("hex");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );
  } catch {
    // timingSafeEqual throws if buffer lengths differ.
    return false;
  }
}

export function verifyFacebookSignature(
  payload: string,
  signature: string | null,
  appSecret: string
): boolean {
  if (!signature) {
    console.warn("No X-Hub-Signature-256 header found");
    return false;
  }
  return verifySignature(payload, signature, appSecret, "sha256");
}

export function verifyInstagramSignature(
  payload: string,
  signature: string | null,
  appSecret: string
): boolean {
  return verifySignature(payload, signature, appSecret, "sha256");
}

export function verifyLegacyMetaSignature(
  payload: string,
  signature: string | null,
  appSecret: string
): boolean {
  return verifySignature(payload, signature, appSecret, "sha1");
}
