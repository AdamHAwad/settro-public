import type { NextRequest } from "next/server";

const protectedPaths = [
  "/dashboard",
  "/demo",
  "/conversations",
  "/settings",
  "/analytics",
  "/referrals",
  "/studio",
  "/update-password",
];
const authPaths = ["/login", "/register", "/forgot-password"];

function matchesPathPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function getRouteFlags(pathname: string) {
  const isProtectedPath = protectedPaths.some((path) =>
    matchesPathPrefix(pathname, path)
  );
  const isAuthPath = authPaths.some((path) => matchesPathPrefix(pathname, path));
  const isOnboardingPath = pathname === "/onboarding";
  const isSubscribePath = pathname === "/subscribe";
  const needsUserCheck =
    isProtectedPath || isAuthPath || isOnboardingPath || isSubscribePath;

  return {
    isProtectedPath,
    isAuthPath,
    isOnboardingPath,
    isSubscribePath,
    needsUserCheck,
  };
}

export function shouldBypassIpWhitelist(pathname: string): boolean {
  return (
    pathname === "/maintenance" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/m/") ||
    pathname.startsWith("/r/")
  );
}

export function getClientIp(request: NextRequest): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const cfConnectingIp = request.headers.get("cf-connecting-ip");

  return (
    cfConnectingIp ||
    realIp ||
    forwardedFor?.split(",")[0]?.trim() ||
    "unknown"
  );
}
