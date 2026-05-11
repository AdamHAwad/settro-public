import dns from "node:dns/promises";
import net from "node:net";
import sharp from "sharp";

export const REMOTE_IMAGE_FETCH_TIMEOUT_MS = 10_000;
export const MAX_REMOTE_IMAGE_BYTES = 12 * 1024 * 1024;
export const GEMINI_INLINE_TOTAL_INPUT_BYTE_CAP = 20 * 1024 * 1024;
export const STUDIO_PRIMARY_INPUT_MAX_BYTES = 10 * 1024 * 1024;

const NORMALIZATION_WIDTH_STEPS = [1600, 1400, 1200, 1000, 900];
const NORMALIZATION_QUALITY_STEPS = [82, 74, 66, 58];

export type ProjectImageImportTarget = "primary";

function isPrivateIpv4(ip: string): boolean {
  const octets = ip.split(".").map(Number);
  if (octets.length !== 4 || octets.some((value) => Number.isNaN(value))) {
    return true;
  }

  const [a, b] = octets;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (
    lower.startsWith("fe8") ||
    lower.startsWith("fe9") ||
    lower.startsWith("fea") ||
    lower.startsWith("feb")
  ) {
    return true;
  }

  if (lower.startsWith("::ffff:")) {
    const mapped = lower.split("::ffff:")[1];
    if (mapped && net.isIP(mapped) === 4) {
      return isPrivateIpv4(mapped);
    }
  }

  return false;
}

function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

export async function assertSafePublicImageUrl(imageUrl: string): Promise<string> {
  const parsed = new URL(imageUrl);
  const host = parsed.hostname.toLowerCase();

  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("Selected image URL must be publicly reachable.");
  }

  if (net.isIP(host) && isPrivateIp(host)) {
    throw new Error("Selected image URL must be publicly reachable.");
  }

  const records = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  for (const record of records) {
    if (record?.address && isPrivateIp(record.address)) {
      throw new Error("Selected image URL must be publicly reachable.");
    }
  }

  return parsed.toString();
}

export async function fetchPublicImageBuffer(
  imageUrl: string,
  userAgent: string
): Promise<{
  buffer: Buffer;
  contentType: string;
  originalUrl: string;
}> {
  const safeImageUrl = await assertSafePublicImageUrl(imageUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REMOTE_IMAGE_FETCH_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(safeImageUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": userAgent,
      },
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error(`Image fetch failed (${response.status})`);
  }

  const contentType = String(response.headers.get("content-type") || "").trim().toLowerCase();
  if (!contentType.startsWith("image/")) {
    throw new Error("Selected image URL did not return an image.");
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length === 0) {
    throw new Error("Selected image was empty.");
  }
  if (buffer.length > MAX_REMOTE_IMAGE_BYTES) {
    throw new Error("Selected image is too large.");
  }

  return {
    buffer,
    contentType,
    originalUrl: safeImageUrl,
  };
}

export async function normalizeProjectImportImage(input: {
  buffer: Buffer;
  target: ProjectImageImportTarget;
}): Promise<{
  buffer: Buffer;
  contentType: "image/jpeg";
  extension: "jpg";
  maxBytes: number;
}> {
  const sourceBuffer = Buffer.isBuffer(input.buffer)
    ? input.buffer
    : Buffer.from(input.buffer || []);
  if (!sourceBuffer.length) {
    throw new Error("Selected image was empty.");
  }

  const maxBytes = STUDIO_PRIMARY_INPUT_MAX_BYTES;

  for (const maxDimension of NORMALIZATION_WIDTH_STEPS) {
    for (const quality of NORMALIZATION_QUALITY_STEPS) {
      const normalizedBuffer = await sharp(sourceBuffer, { animated: false })
        .rotate()
        .resize({
          width: maxDimension,
          height: maxDimension,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({
          quality,
          mozjpeg: true,
        })
        .toBuffer();

      if (normalizedBuffer.length <= maxBytes) {
        return {
          buffer: normalizedBuffer,
          contentType: "image/jpeg",
          extension: "jpg",
          maxBytes,
        };
      }
    }
  }

  throw new Error("Selected image could not be normalized within the supported size limit.");
}

export async function importProjectReferenceImage(input: {
  admin: any;
  restaurantId: string;
  projectId: string;
  imageUrl: string;
  target: ProjectImageImportTarget;
  userAgent: string;
}): Promise<{
  path: string;
  contentType: "image/jpeg";
  sourceUrl: string;
}> {
  const fetched = await fetchPublicImageBuffer(input.imageUrl, input.userAgent);
  const normalized = await normalizeProjectImportImage({
    buffer: fetched.buffer,
    target: input.target,
  });
  const filePrefix = "input";
  const path = `${input.restaurantId}/${input.projectId}/${filePrefix}-${Date.now()}.${normalized.extension}`;

  const { error } = await input.admin.storage
    .from("studio-inputs")
    .upload(path, normalized.buffer, {
      contentType: normalized.contentType,
      upsert: true,
    });

  if (error) {
    throw new Error("Failed to upload input image.");
  }

  return {
    path,
    contentType: normalized.contentType,
    sourceUrl: fetched.originalUrl,
  };
}
