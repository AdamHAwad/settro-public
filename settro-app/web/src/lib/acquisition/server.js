import { createHmac, timingSafeEqual } from "node:crypto";
import {
  buildAcquisitionSourceDetail,
  buildAcquisitionSourcePrimary,
  extractAttributionFields,
  hasAnyAttribution,
  hasSignedMcpShape,
} from "./shared.js";

function sign(secret, value) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function buildSignatureInput(fields) {
  return Object.entries(fields)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

export function verifyMcpAttributionFields(fields, secret) {
  const normalized = extractAttributionFields(fields);
  const signature = String(normalized.mcp_sig || "");

  if (!secret || !hasSignedMcpShape(normalized) || !signature) {
    return false;
  }

  const { mcp_sig: _mcpSig, ...signedFields } = normalized;
  const expected = sign(secret, buildSignatureInput(signedFields));
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export function buildAcquisitionSnapshot(fields, secret, now = new Date()) {
  const normalized = extractAttributionFields(fields);

  if (!hasAnyAttribution(normalized)) {
    return null;
  }

  const verifiedMcpSignature = verifyMcpAttributionFields(normalized, secret);

  return {
    sourcePrimary: verifiedMcpSignature
      ? "mcp"
      : buildAcquisitionSourcePrimary(normalized),
    sourceDetail: verifiedMcpSignature
      ? [normalized.mcp_tool, normalized.mcp_cta].filter(Boolean).join(":")
      : buildAcquisitionSourceDetail(normalized),
    verifiedMcpSignature,
    attribution: {
      ...normalized,
      verified_mcp_signature: verifiedMcpSignature,
      captured_at: now.toISOString(),
    },
  };
}

