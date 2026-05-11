import { headers } from "next/headers";
import { withAuth } from "@workos-inc/authkit-nextjs";
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";
import { getWorkOSClient } from "@/lib/auth/workos";
import { toAppAuthUser, type AppAuthUser } from "@/lib/auth/workos-user";

export interface ResolvedServerAuth {
  accessToken: string | null;
  user: AppAuthUser | null;
  source: "bearer" | "cookie" | "none";
}

function parseBearerToken(value: string | null | undefined): string | null {
  if (!value) return null;
  const [scheme, token] = String(value).trim().split(/\s+/, 2);
  if (!scheme || !token) return null;
  return scheme.toLowerCase() === "bearer" ? token.trim() : null;
}

let workosJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getWorkOSJwks() {
  if (workosJwks) {
    return workosJwks;
  }

  const clientId = String(process.env.WORKOS_CLIENT_ID || "").trim();
  if (!clientId) {
    throw new Error("Missing WORKOS_CLIENT_ID");
  }

  const workos = getWorkOSClient();
  workosJwks = createRemoteJWKSet(
    new URL(workos.userManagement.getJwksUrl(clientId))
  );
  return workosJwks;
}

async function resolveBearerAuth(): Promise<ResolvedServerAuth | null> {
  const headerStore = await headers();
  const accessToken = parseBearerToken(headerStore.get("authorization"));

  if (!accessToken) {
    return null;
  }

  const workos = getWorkOSClient();
  try {
    await jwtVerify(accessToken, getWorkOSJwks());
  } catch {
    return {
      accessToken: null,
      user: null,
      source: "none",
    };
  }

  const payload = decodeJwt(accessToken);
  const workosUserId = typeof payload.sub === "string" ? payload.sub.trim() : "";
  if (!workosUserId) {
    return {
      accessToken: null,
      user: null,
      source: "none",
    };
  }

  const user = await workos.userManagement.getUser(workosUserId);

  return {
    accessToken,
    user: toAppAuthUser(user),
    source: "bearer",
  };
}

export async function resolveServerAuth(): Promise<ResolvedServerAuth> {
  const bearerAuth = await resolveBearerAuth();
  if (bearerAuth) {
    return bearerAuth;
  }

  const auth = await withAuth();
  const user = toAppAuthUser(auth.user);

  return {
    accessToken: auth.accessToken ?? null,
    user,
    source: user ? "cookie" : "none",
  };
}
