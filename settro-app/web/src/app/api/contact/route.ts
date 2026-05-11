import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

const DEFAULT_APP_BASE_URL = "https://app.settro.net";
const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.APP_BASE_URL ||
  process.env.NEXT_PUBLIC_APP_BASE_URL ||
  DEFAULT_APP_BASE_URL;

type SubmissionMode = "json" | "form";

type ParsedSubmission = {
  mode: SubmissionMode;
  slug: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  smsConsent: boolean;
  marketingConsent: boolean;
  consentVersion: string | null;
  consentSource: string | null;
  returnUrl: string | null;
};

function normalizeString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeOptionalString(value: unknown): string | null {
  const normalized = normalizeString(value);
  return normalized.length > 0 ? normalized : null;
}

function parseBoolean(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}

function isJsonRequest(request: NextRequest): boolean {
  const contentType = request.headers.get("content-type") || "";
  return contentType.toLowerCase().includes("application/json");
}

async function parseSubmission(request: NextRequest): Promise<ParsedSubmission> {
  if (isJsonRequest(request)) {
    const body = await request.json();
    return {
      mode: "json",
      slug: normalizeString(body?.slug),
      firstName: normalizeString(body?.firstName),
      lastName: normalizeString(body?.lastName),
      phone: normalizeOptionalString(body?.phone),
      email: normalizeOptionalString(body?.email)?.toLowerCase() ?? null,
      smsConsent: body?.smsConsent === true,
      marketingConsent: body?.marketingConsent === true,
      consentVersion: normalizeOptionalString(body?.consentVersion),
      consentSource: normalizeOptionalString(body?.consentSource),
      returnUrl: normalizeOptionalString(body?.returnUrl),
    };
  }

  const form = await request.formData();
  return {
    mode: "form",
    slug: normalizeString(form.get("slug")),
    firstName: normalizeString(form.get("first_name")),
    lastName: normalizeString(form.get("last_name")),
    phone: normalizeOptionalString(form.get("phone")),
    email: normalizeOptionalString(form.get("email"))?.toLowerCase() ?? null,
    smsConsent: parseBoolean(form.get("sms_consent")),
    marketingConsent: parseBoolean(form.get("marketing_consent")),
    consentVersion: normalizeOptionalString(form.get("consent_version")),
    consentSource: normalizeOptionalString(form.get("consent_source")),
    returnUrl: normalizeOptionalString(form.get("return_url")),
  };
}

function parseComplianceSnapshot(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function normalizeCustomDomain(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("http://") || trimmed.startsWith("https://") ? trimmed : `https://${trimmed}`;
}

function buildHostedContactUrl(customDomain: string | null, vercelDeploymentUrl: string | null): string | null {
  const custom = normalizeCustomDomain(customDomain);
  if (custom) return `${custom.replace(/\/+$/, "")}/contact`;

  const deployment = normalizeCustomDomain(vercelDeploymentUrl);
  if (deployment) return `${deployment.replace(/\/+$/, "")}/contact`;

  return null;
}

function isInternalAppContactReturn(value: string | null, slug: string): boolean {
  if (!value) return false;
  try {
    const appOrigin = new URL(APP_BASE_URL);
    const parsed = new URL(value, appOrigin);
    if (parsed.hostname.toLowerCase() !== appOrigin.hostname.toLowerCase()) return false;
    const expectedPath = `/r/${slug}/contact`;
    return parsed.pathname === expectedPath || parsed.pathname.startsWith(`${expectedPath}/`);
  } catch {
    return false;
  }
}

function safeRedirectUrl(
  requestedReturnUrl: string | null,
  allowedCustomDomain: string | null,
  allowedVercelDeploymentUrl: string | null,
  fallbackPath: string
): URL {
  const appOrigin = new URL(APP_BASE_URL);
  const allowedHosts = new Set<string>([appOrigin.hostname.toLowerCase()]);

  const normalizedCustomDomain = normalizeCustomDomain(allowedCustomDomain);
  if (normalizedCustomDomain) {
    try {
      allowedHosts.add(new URL(normalizedCustomDomain).hostname.toLowerCase());
    } catch {
      // Ignore malformed custom domain and continue with app origin fallback
    }
  }

  const normalizedVercelDeploymentUrl = normalizeCustomDomain(allowedVercelDeploymentUrl);
  if (normalizedVercelDeploymentUrl) {
    try {
      allowedHosts.add(new URL(normalizedVercelDeploymentUrl).hostname.toLowerCase());
    } catch {
      // Ignore malformed deployment URL and continue with app origin fallback
    }
  }

  const fallback = fallbackPath.startsWith("http://") || fallbackPath.startsWith("https://")
    ? new URL(fallbackPath)
    : new URL(fallbackPath.startsWith("/") ? fallbackPath : `/${fallbackPath}`, appOrigin);

  if (!requestedReturnUrl) return fallback;

  try {
    const parsed = new URL(requestedReturnUrl, appOrigin);
    if (!["http:", "https:"].includes(parsed.protocol)) return fallback;
    const host = parsed.hostname.toLowerCase();
    if (!allowedHosts.has(host)) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

function withStatusQuery(target: URL, status: "success" | "error", error?: string): URL {
  const next = new URL(target.toString());
  next.searchParams.set("contact_status", status);
  if (status === "error" && error) {
    next.searchParams.set("contact_error", error);
  }
  return next;
}

function isVercelDeploymentHost(hostname: string | null | undefined): boolean {
  return String(hostname || "").toLowerCase().endsWith(".vercel.app");
}

function safeEarlyFormRedirectUrl(request: NextRequest, requestedReturnUrl: string | null): URL | undefined {
  if (!requestedReturnUrl) return undefined;

  const appOrigin = new URL(APP_BASE_URL);
  const allowedHosts = new Set<string>([appOrigin.hostname.toLowerCase()]);

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).hostname.toLowerCase();
      allowedHosts.add(originHost);
    } catch {
      // Ignore malformed origin header and continue with strict defaults.
    }
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      const refererHost = new URL(refererHeader).hostname.toLowerCase();
      allowedHosts.add(refererHost);
    } catch {
      // Ignore malformed referer header and continue with strict defaults.
    }
  }

  try {
    const parsed = new URL(requestedReturnUrl, appOrigin);
    if (!["http:", "https:"].includes(parsed.protocol)) return undefined;
    const host = parsed.hostname.toLowerCase();
    if (!allowedHosts.has(host)) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function respondError(mode: SubmissionMode, message: string, status: number, redirectUrl?: URL): NextResponse {
  if (mode === "json") {
    return NextResponse.json({ error: message }, { status });
  }
  const target = redirectUrl
    ? withStatusQuery(redirectUrl, "error", message)
    : withStatusQuery(new URL("/", APP_BASE_URL), "error", message);
  return NextResponse.redirect(target, 303);
}

async function handler(request: NextRequest) {
  try {
    const submission = await parseSubmission(request);
    const { mode, slug, firstName, lastName, phone, email, smsConsent, marketingConsent, consentVersion, consentSource, returnUrl } =
      submission;
    const appHostedContactRedirect =
      slug
        ? new URL(`/r/${slug}/contact`, APP_BASE_URL)
        : undefined;
    const earlyRedirectCandidate =
      mode === "form"
        ? safeEarlyFormRedirectUrl(request, returnUrl)
        : undefined;
    const earlyRedirectUrl =
      mode !== "form"
        ? undefined
        : earlyRedirectCandidate
          ? isVercelDeploymentHost(earlyRedirectCandidate.hostname)
            ? appHostedContactRedirect
            : earlyRedirectCandidate
          : appHostedContactRedirect;

    if (!slug) {
      return respondError(mode, "Missing restaurant slug", 400, earlyRedirectUrl);
    }

    if (!firstName || !lastName) {
      return respondError(mode, "First name and last name are required", 400, earlyRedirectUrl);
    }

    // At least one contact method required
    if (!phone && !email) {
      return respondError(mode, "Please provide either a phone number or email address", 400, earlyRedirectUrl);
    }

    // For A2P evidence integrity, SMS enrollment requires explicit consent + phone.
    if (smsConsent && !phone) {
      return respondError(mode, "Phone number is required when SMS consent is selected", 400, earlyRedirectUrl);
    }

    if (phone && !smsConsent) {
      return respondError(mode, "SMS consent is required when submitting a phone number", 400, earlyRedirectUrl);
    }

    if (marketingConsent && (!phone || !smsConsent)) {
      return respondError(
        mode,
        "Marketing consent requires a phone number and SMS consent",
        400,
        earlyRedirectUrl
      );
    }

    const supabase = createAdminClient();

    // Find the restaurant by slug
    const { data: restaurant, error: restaurantError } = await supabase
      .from("restaurants")
      .select("id, website_slug, custom_domain, vercel_deployment_url, a2p_compliance_snapshot, a2p_compliance_version")
      .eq("website_slug", slug)
      .single();

    if (restaurantError || !restaurant) {
      return respondError(mode, "Restaurant not found", 404, earlyRedirectUrl);
    }

    const sanitizedReturnUrl =
      returnUrl && returnUrl.startsWith("/") && !returnUrl.startsWith(`/r/${restaurant.website_slug}/`)
        ? null
        : returnUrl;

    const hostedContactUrl = buildHostedContactUrl(
      restaurant.custom_domain,
      restaurant.vercel_deployment_url
    );
    let effectiveReturnUrl = sanitizedReturnUrl;
    if (hostedContactUrl && (!effectiveReturnUrl || isInternalAppContactReturn(effectiveReturnUrl, restaurant.website_slug))) {
      effectiveReturnUrl = hostedContactUrl;
    }

    const redirectUrl = safeRedirectUrl(
      effectiveReturnUrl,
      restaurant.custom_domain,
      restaurant.vercel_deployment_url,
      hostedContactUrl || `/r/${restaurant.website_slug}/contact`
    );
    const appHostedRestaurantRedirect = new URL(`/r/${restaurant.website_slug}/contact`, APP_BASE_URL);
    const safeRedirectTarget = isVercelDeploymentHost(redirectUrl.hostname)
      ? appHostedRestaurantRedirect
      : redirectUrl;

    const complianceSnapshot = parseComplianceSnapshot(restaurant.a2p_compliance_snapshot);
    const consentObject = (complianceSnapshot?.["consent"] || null) as Record<string, unknown> | null;
    const canonicalConsentVersion =
      (typeof complianceSnapshot?.["version"] === "string" ? String(complianceSnapshot["version"]) : null) ||
      restaurant.a2p_compliance_version ||
      consentVersion ||
      "v2";
    const canonicalConsentSource =
      (typeof complianceSnapshot?.["source"] === "string" ? String(complianceSnapshot["source"]) : null) ||
      consentSource ||
      "website_generation";
    const canonicalSmsConsentText =
      typeof consentObject?.["transactional"] === "string" ? String(consentObject["transactional"]) : null;
    const canonicalMarketingConsentText =
      typeof consentObject?.["marketing"] === "string" ? String(consentObject["marketing"]) : null;
    const canonicalPrivacyPolicyUrl =
      typeof complianceSnapshot?.["privacy_policy_url"] === "string"
        ? String(complianceSnapshot["privacy_policy_url"])
        : hostedContactUrl
          ? hostedContactUrl.replace(/\/contact$/, "/privacy")
          : `${APP_BASE_URL}/r/${restaurant.website_slug}/privacy`;
    const canonicalTermsUrl =
      typeof complianceSnapshot?.["terms_url"] === "string"
        ? String(complianceSnapshot["terms_url"])
        : hostedContactUrl
          ? hostedContactUrl.replace(/\/contact$/, "/terms")
          : `${APP_BASE_URL}/r/${restaurant.website_slug}/terms`;

    // Get IP and user agent for spam prevention
    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] ||
                      request.headers.get("x-real-ip") ||
                      "unknown";
    const userAgent = request.headers.get("user-agent") || "";

    // Insert the contact submission
    const { error: insertError } = await supabase
      .from("contact_submissions")
      .insert({
        restaurant_id: restaurant.id,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone?.trim() || null,
        email: email?.trim().toLowerCase() || null,
        sms_consent: smsConsent === true,
        marketing_consent: marketingConsent === true,
        consent_version: canonicalConsentVersion,
        consent_source: canonicalConsentSource,
        sms_consent_text: canonicalSmsConsentText,
        marketing_consent_text: canonicalMarketingConsentText,
        privacy_policy_url: canonicalPrivacyPolicyUrl,
        terms_url: canonicalTermsUrl,
        consent_captured_at: new Date().toISOString(),
        ip_address: ipAddress,
        user_agent: userAgent,
      });

    if (insertError) {
      console.error("Contact submission error:", insertError);
      return respondError(mode, "Failed to submit contact form", 500, safeRedirectTarget);
    }

    if (mode === "form") {
      return NextResponse.redirect(withStatusQuery(safeRedirectTarget, "success"), 303);
    }

    return NextResponse.json({
      success: true,
      message: "Thank you for signing up! We'll be in touch soon.",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Contact form error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  // Apply public rate limiting (20 req/min)
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handler(request);
}
