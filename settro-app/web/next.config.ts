import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withSentryConfig } from "@sentry/nextjs";

function getRepoRoot() {
  const webDir = path.dirname(fileURLToPath(import.meta.url));
  const worktreeMarker = `${path.sep}.worktrees${path.sep}`;
  const worktreeIndex = webDir.indexOf(worktreeMarker);

  if (worktreeIndex >= 0) {
    return webDir.slice(0, worktreeIndex);
  }

  return path.resolve(webDir, "..");
}

const nextConfig: NextConfig = {
  turbopack: {
    root: getRepoRoot(),
  },
  outputFileTracingRoot: getRepoRoot(),
  // Allow images from external sources
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/.well-known/apple-app-site-association",
        headers: [
          {
            key: "Content-Type",
            value: "application/json; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=300",
          },
        ],
      },
      {
        source: "/.well-known/apple-developer-merchantid-domain-association",
        headers: [
          {
            key: "Content-Type",
            value: "text/plain; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=300",
          },
        ],
      },
    ];
  },
};

// Sentry configuration options
const sentryConfig = {
  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // Upload source maps for better stack traces (requires SENTRY_AUTH_TOKEN)
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Upload a larger set of source maps for prettier stack traces
  widenClientFileUpload: true,

  // Tunnel Sentry events through Next.js to avoid ad blockers
  tunnelRoute: "/monitoring",
};

export default withSentryConfig(nextConfig, sentryConfig);
