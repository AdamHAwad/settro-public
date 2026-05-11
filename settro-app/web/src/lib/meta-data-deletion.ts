import crypto from "crypto";

export interface MetaSignedRequestPayload {
  algorithm: string;
  user_id: string;
  issued_at?: number;
  expires?: number;
  [key: string]: unknown;
}

export interface ParsedSignedRequest {
  payload: MetaSignedRequestPayload;
  encodedSignature: string;
  encodedPayload: string;
}

export function base64UrlDecodeToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4;
  const padded =
    padding === 0
      ? normalized
      : normalized + "=".repeat(4 - padding);

  return Buffer.from(padded, "base64");
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function buildDeletionCallbackResponse(statusUrl: string, confirmationCode: string): {
  url: string;
  confirmation_code: string;
} {
  return {
    url: statusUrl,
    confirmation_code: confirmationCode,
  };
}

export function parseSignedRequest(
  signedRequest: string,
  appSecret: string
): ParsedSignedRequest {
  const trimmed = signedRequest?.trim();
  if (!trimmed) {
    throw new Error("signed_request is required");
  }

  const dotIndex = trimmed.indexOf(".");
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) {
    throw new Error("Invalid signed_request format");
  }

  const encodedSignature = trimmed.slice(0, dotIndex);
  const encodedPayload = trimmed.slice(dotIndex + 1);

  const receivedSignature = base64UrlDecodeToBuffer(encodedSignature);
  const expectedSignature = crypto
    .createHmac("sha256", appSecret)
    .update(encodedPayload)
    .digest();

  if (
    receivedSignature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(receivedSignature, expectedSignature)
  ) {
    throw new Error("Invalid signed_request signature");
  }

  const payloadJson = base64UrlDecodeToBuffer(encodedPayload).toString("utf8");

  let parsed: MetaSignedRequestPayload;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    throw new Error("Invalid signed_request payload JSON");
  }

  if (parsed.algorithm !== "HMAC-SHA256") {
    throw new Error("Unsupported signed_request algorithm");
  }

  if (!parsed.user_id || typeof parsed.user_id !== "string") {
    throw new Error("signed_request payload missing user_id");
  }

  return {
    payload: parsed,
    encodedSignature,
    encodedPayload,
  };
}
