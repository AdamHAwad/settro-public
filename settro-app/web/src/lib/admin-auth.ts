import { cookies } from "next/headers";
import crypto from "crypto";

const ADMIN_SESSION_COOKIE = "settro_admin_session";
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

interface AdminSession {
  username: string;
  createdAt: number;
  expiresAt: number;
}

/**
 * Verify admin credentials against environment variables.
 */
export function verifyAdminCredentials(
  username: string,
  password: string
): boolean {
  const adminUsername = process.env.ADMIN_USERNAME;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminUsername || !adminPassword) {
    console.error("Admin credentials not configured in environment");
    return false;
  }

  // Use constant-time comparison to prevent timing attacks
  const usernameMatch =
    username.length === adminUsername.length &&
    crypto.timingSafeEqual(Buffer.from(username), Buffer.from(adminUsername));

  const passwordMatch =
    password.length === adminPassword.length &&
    crypto.timingSafeEqual(Buffer.from(password), Buffer.from(adminPassword));

  return usernameMatch && passwordMatch;
}

/**
 * Create an admin session token.
 */
export function createSessionToken(username: string): string {
  const session: AdminSession = {
    username,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_DURATION_MS,
  };

  const sessionJson = JSON.stringify(session);
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "fallback-secret";

  // Create HMAC signature
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(sessionJson);
  const signature = hmac.digest("hex");

  // Encode session data with signature
  const token = Buffer.from(`${sessionJson}.${signature}`).toString("base64");
  return token;
}

/**
 * Verify and decode a session token.
 */
export function verifySessionToken(token: string): AdminSession | null {
  try {
    const decoded = Buffer.from(token, "base64").toString("utf-8");
    const lastDotIndex = decoded.lastIndexOf(".");

    if (lastDotIndex === -1) return null;

    const sessionJson = decoded.substring(0, lastDotIndex);
    const providedSignature = decoded.substring(lastDotIndex + 1);

    const secret = process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "fallback-secret";

    // Verify HMAC signature
    const hmac = crypto.createHmac("sha256", secret);
    hmac.update(sessionJson);
    const expectedSignature = hmac.digest("hex");

    // Constant-time comparison
    if (
      providedSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(
        Buffer.from(providedSignature),
        Buffer.from(expectedSignature)
      )
    ) {
      return null;
    }

    const session: AdminSession = JSON.parse(sessionJson);

    // Check expiration
    if (session.expiresAt < Date.now()) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

/**
 * Get current admin session from cookies (server-side).
 */
export async function getAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(ADMIN_SESSION_COOKIE);

  if (!sessionCookie?.value) {
    return null;
  }

  return verifySessionToken(sessionCookie.value);
}

/**
 * Set admin session cookie (server-side).
 */
export async function setAdminSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    maxAge: SESSION_DURATION_MS / 1000,
    path: "/",
  });
}

/**
 * Clear admin session cookie (server-side).
 */
export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}

export { ADMIN_SESSION_COOKIE };
