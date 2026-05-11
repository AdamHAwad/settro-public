/**
 * Rate Limiting Utility for Next.js API Routes
 *
 * Provides tiered rate limiting for different endpoint types:
 * - Authenticated endpoints: 100 req/min
 * - Public endpoints: 20 req/min
 * - Auth endpoints: 5 req/min
 *
 * Returns 429 Too Many Requests with Retry-After header when limit exceeded.
 *
 * Note: This uses in-memory storage, which works well for single-instance
 * deployments. For multi-instance deployments, consider using Redis.
 */

import { NextRequest, NextResponse } from "next/server";

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

interface RateLimitStore {
  [key: string]: RateLimitEntry;
}

interface RateLimitConfig {
  windowMs: number;
  max: number;
  type: string;
}

// In-memory store for rate limiting
// In production with multiple instances, use Redis instead
const stores: { [key: string]: RateLimitStore } = {};

// Clean up expired entries periodically
const CLEANUP_INTERVAL = 60 * 1000; // 1 minute

function getStore(type: string): RateLimitStore {
  if (!stores[type]) {
    stores[type] = {};
  }
  return stores[type];
}

function cleanupStore(type: string): void {
  const store = stores[type];
  if (!store) return;

  const now = Date.now();
  for (const key in store) {
    if (store[key].resetTime <= now) {
      delete store[key];
    }
  }
}

// Schedule cleanup for all stores
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    for (const type in stores) {
      cleanupStore(type);
    }
  }, CLEANUP_INTERVAL);
}

/**
 * Get client IP from request headers
 * Handles proxied requests via x-forwarded-for
 */
function getClientIp(request: NextRequest): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const cfConnectingIp = request.headers.get("cf-connecting-ip");

  // Use the most specific header available
  return (
    cfConnectingIp ||
    realIp ||
    forwardedFor?.split(",")[0]?.trim() ||
    "unknown"
  );
}

/**
 * Check if a request should be rate limited
 * Returns null if allowed, or a NextResponse with 429 status if rate limited
 */
export function checkRateLimit(
  request: NextRequest,
  config: RateLimitConfig
): NextResponse | null {
  const { windowMs, max, type } = config;
  const clientIp = getClientIp(request);
  const store = getStore(type);
  const now = Date.now();

  // Get or create entry for this client
  let entry = store[clientIp];

  if (!entry || entry.resetTime <= now) {
    // Create new entry
    entry = {
      count: 1,
      resetTime: now + windowMs,
    };
    store[clientIp] = entry;
    return null; // Allowed
  }

  // Increment count
  entry.count++;

  // Check if over limit
  if (entry.count > max) {
    const retryAfter = Math.ceil((entry.resetTime - now) / 1000);

    console.warn(
      `[rate-limit] Rate limit exceeded for ${type}`,
      JSON.stringify({
        clientIp,
        path: request.nextUrl.pathname,
        method: request.method,
        count: entry.count,
        limit: max,
      })
    );

    return NextResponse.json(
      {
        error: "Too Many Requests",
        message: `Rate limit exceeded. Please try again in ${retryAfter} seconds.`,
        retryAfter,
      },
      {
        status: 429,
        headers: {
          "Retry-After": retryAfter.toString(),
          "X-RateLimit-Limit": max.toString(),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": Math.ceil(entry.resetTime / 1000).toString(),
        },
      }
    );
  }

  return null; // Allowed
}

/**
 * Rate limit configurations for different endpoint types
 */
export const rateLimitConfigs = {
  // For authenticated endpoints - 100 req/min
  authenticated: {
    windowMs: 60 * 1000, // 1 minute
    max: 100,
    type: "authenticated",
  },

  // For public endpoints - 20 req/min
  public: {
    windowMs: 60 * 1000, // 1 minute
    max: 20,
    type: "public",
  },

  // For auth endpoints (login, register) - 5 req/min
  auth: {
    windowMs: 60 * 1000, // 1 minute
    max: 5,
    type: "auth",
  },

  // For webhook endpoints - 1000 req/min (trusted services)
  webhook: {
    windowMs: 60 * 1000, // 1 minute
    max: 1000,
    type: "webhook",
  },
} as const;

/**
 * Higher-order function to wrap API route handlers with rate limiting
 */
export function withRateLimit(
  handler: (request: NextRequest) => Promise<NextResponse> | NextResponse,
  config: RateLimitConfig
) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const rateLimitResponse = checkRateLimit(request, config);
    if (rateLimitResponse) {
      return rateLimitResponse;
    }
    return handler(request);
  };
}

/**
 * Convenience functions for common rate limit types
 */
export const withAuthenticatedRateLimit = (
  handler: (request: NextRequest) => Promise<NextResponse> | NextResponse
) => withRateLimit(handler, rateLimitConfigs.authenticated);

export const withPublicRateLimit = (
  handler: (request: NextRequest) => Promise<NextResponse> | NextResponse
) => withRateLimit(handler, rateLimitConfigs.public);

export const withAuthRateLimit = (
  handler: (request: NextRequest) => Promise<NextResponse> | NextResponse
) => withRateLimit(handler, rateLimitConfigs.auth);

export const withWebhookRateLimit = (
  handler: (request: NextRequest) => Promise<NextResponse> | NextResponse
) => withRateLimit(handler, rateLimitConfigs.webhook);
