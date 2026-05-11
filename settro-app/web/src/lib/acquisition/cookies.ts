import { cookies } from "next/headers";
import {
  ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
  ATTRIBUTION_COOKIE_NAME,
  MCP_SIGNUP_START_COOKIE_NAME,
  PROSPECT_LEAD_COOKIE_NAME,
  deserializeAttributionFields,
  serializeAttributionFields,
} from "@/lib/acquisition/shared.js";

const SECURE_COOKIE = process.env.NODE_ENV === "production";

function baseCookieOptions(httpOnly: boolean) {
  return {
    httpOnly,
    path: "/",
    sameSite: "lax" as const,
    secure: SECURE_COOKIE,
  };
}

export async function persistAcquisitionCookie(
  attribution: Record<string, string> | null
) {
  const cookieStore = await cookies();

  if (!attribution || Object.keys(attribution).length === 0) {
    cookieStore.delete(ATTRIBUTION_COOKIE_NAME);
    return;
  }

  cookieStore.set({
    name: ATTRIBUTION_COOKIE_NAME,
    value: serializeAttributionFields(attribution),
    maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
    ...baseCookieOptions(false),
  });
}

export async function peekAcquisitionCookie() {
  const cookieStore = await cookies();
  return deserializeAttributionFields(
    cookieStore.get(ATTRIBUTION_COOKIE_NAME)?.value
  );
}

export async function persistProspectLeadCookie(leadId: string | null) {
  const cookieStore = await cookies();

  if (!leadId) {
    cookieStore.delete(PROSPECT_LEAD_COOKIE_NAME);
    return;
  }

  cookieStore.set({
    name: PROSPECT_LEAD_COOKIE_NAME,
    value: leadId,
    maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
    ...baseCookieOptions(true),
  });
}

export async function peekProspectLeadCookie() {
  const cookieStore = await cookies();
  return cookieStore.get(PROSPECT_LEAD_COOKIE_NAME)?.value ?? null;
}

export async function clearProspectLeadCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(PROSPECT_LEAD_COOKIE_NAME);
}

export async function persistMcpSignupStartCookie(runId: string | null) {
  const cookieStore = await cookies();

  if (!runId) {
    cookieStore.delete(MCP_SIGNUP_START_COOKIE_NAME);
    return;
  }

  cookieStore.set({
    name: MCP_SIGNUP_START_COOKIE_NAME,
    value: runId,
    maxAge: 60 * 60 * 24,
    ...baseCookieOptions(true),
  });
}

export async function peekMcpSignupStartCookie() {
  const cookieStore = await cookies();
  return cookieStore.get(MCP_SIGNUP_START_COOKIE_NAME)?.value ?? null;
}

