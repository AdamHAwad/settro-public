import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { Resend } from "resend";
import {
  peekAcquisitionCookie,
  persistProspectLeadCookie,
} from "@/lib/acquisition/cookies";
import { sendGa4Event } from "@/lib/acquisition/ga4";
import { buildAcquisitionSnapshot } from "@/lib/acquisition/server.js";
import {
  buildAcquisitionSourceDetail,
  buildAcquisitionSourcePrimary,
  extractAttributionFields,
  hasAnyAttribution,
  mergeFirstTouch,
} from "@/lib/acquisition/shared.js";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

function normalizeString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeOptionalString(value: unknown) {
  const normalized = normalizeString(value);
  return normalized.length > 0 ? normalized : null;
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function getResendFromEmail() {
  return process.env.RESEND_FROM_EMAIL?.trim() || "Settro <noreply@settro.net>";
}

function getInternalLeadRecipient() {
  return "support@settro.net";
}

async function sendProspectEmails(options: {
  name: string;
  email: string;
  restaurantName: string;
  phone: string | null;
  message: string | null;
  interestKind: string;
}) {
  if (!resend) {
    console.warn("[prospect-leads] RESEND_API_KEY missing; skipping email send.");
    return;
  }

  const from = getResendFromEmail();

  try {
    await resend.emails.send({
      from,
      to: getInternalLeadRecipient(),
      subject: `New Settro demo request: ${options.restaurantName}`,
      html: `
        <h1>New demo request</h1>
        <p><strong>Name:</strong> ${options.name}</p>
        <p><strong>Email:</strong> ${options.email}</p>
        <p><strong>Restaurant:</strong> ${options.restaurantName}</p>
        <p><strong>Phone:</strong> ${options.phone || "Not provided"}</p>
        <p><strong>Interest:</strong> ${options.interestKind}</p>
        <p><strong>Message:</strong> ${options.message || "Not provided"}</p>
      `,
      text:
        `New demo request\n\n` +
        `Name: ${options.name}\n` +
        `Email: ${options.email}\n` +
        `Restaurant: ${options.restaurantName}\n` +
        `Phone: ${options.phone || "Not provided"}\n` +
        `Interest: ${options.interestKind}\n` +
        `Message: ${options.message || "Not provided"}\n`,
    });

    await resend.emails.send({
      from,
      to: options.email,
      subject: "We received your Settro demo request",
      html: `
        <p>Hi ${options.name},</p>
        <p>We received your request for ${options.restaurantName} and will follow up shortly.</p>
        <p>If there is anything urgent, reply to this email with the fastest way to reach you.</p>
        <p>Settro</p>
      `,
      text:
        `Hi ${options.name},\n\n` +
        `We received your request for ${options.restaurantName} and will follow up shortly.\n\n` +
        `Settro\n`,
    });
  } catch (error) {
    console.error(
      "[prospect-leads] Failed to send email:",
      error instanceof Error ? error.message : String(error)
    );
  }
}

async function handler(request: NextRequest) {
  try {
    const body = await request.json();
    const name = normalizeString(body?.name);
    const email = normalizeString(body?.email).toLowerCase();
    const restaurantName = normalizeString(body?.restaurantName);
    const phone = normalizeOptionalString(body?.phone);
    const message = normalizeOptionalString(body?.message);
    const interestKind = normalizeString(body?.interestKind) || "demo_request";

    if (!name || !email || !restaurantName) {
      return NextResponse.json(
        { error: "Name, email, and restaurant name are required." },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: "Enter a valid email address." },
        { status: 400 }
      );
    }

    const requestAttribution = extractAttributionFields(body?.attribution);
    const cookieAttribution = await peekAcquisitionCookie();
    const mergedAttribution = mergeFirstTouch(
      cookieAttribution || {},
      requestAttribution
    );
    const acquisitionSnapshot = buildAcquisitionSnapshot(
      mergedAttribution || {},
      process.env.MCP_ATTRIBUTION_SECRET?.trim() || ""
    );
    const verifiedAttribution = acquisitionSnapshot?.attribution as
      | Record<string, unknown>
      | undefined;
    const mcpRunId =
      typeof verifiedAttribution?.mcp_run_id === "string"
        ? verifiedAttribution.mcp_run_id
        : "";
    const mcpTool =
      typeof verifiedAttribution?.mcp_tool === "string"
        ? verifiedAttribution.mcp_tool
        : undefined;
    const mcpCta =
      typeof verifiedAttribution?.mcp_cta === "string"
        ? verifiedAttribution.mcp_cta
        : undefined;
    const now = new Date().toISOString();
    const sourcePrimary = acquisitionSnapshot?.sourcePrimary
      || (hasAnyAttribution(mergedAttribution || {})
        ? buildAcquisitionSourcePrimary(mergedAttribution || {})
        : "direct");
    const sourceDetail = acquisitionSnapshot?.sourceDetail
      || (hasAnyAttribution(mergedAttribution || {})
        ? buildAcquisitionSourceDetail(mergedAttribution || {})
        : null);
    const acquisitionAttribution =
      acquisitionSnapshot?.attribution ||
      (hasAnyAttribution(mergedAttribution || {})
        ? {
            ...(mergedAttribution || {}),
            verified_mcp_signature: false,
            captured_at: now,
          }
        : {
            source_primary: "direct",
            captured_at: now,
          });

    const supabase = createAdminClient();
    const { data: lead, error } = await supabase
      .from("prospect_leads")
      .insert({
        name,
        email,
        phone,
        restaurant_name: restaurantName,
        message,
        interest_kind: interestKind,
        source_primary: sourcePrimary,
        source_detail: sourceDetail,
        acquisition_attribution: acquisitionAttribution,
        verified_mcp_signature:
          acquisitionSnapshot?.verifiedMcpSignature === true,
        status: "new",
      })
      .select("id")
      .single();

    if (error || !lead) {
      console.error("[prospect-leads] Insert failed:", error);
      return NextResponse.json(
        { error: "Failed to submit demo request." },
        { status: 500 }
      );
    }

    await persistProspectLeadCookie(lead.id);

    if (
      acquisitionSnapshot?.verifiedMcpSignature &&
      mcpRunId
    ) {
      await sendGa4Event(
        "mcp_demo_submit",
        {
          mcp_tool: mcpTool,
          mcp_run_id: mcpRunId,
          mcp_cta: mcpCta,
        },
        mcpRunId
      );
    }

    await sendProspectEmails({
      name,
      email,
      restaurantName,
      phone,
      message,
      interestKind,
    });

    return NextResponse.json({
      success: true,
      leadId: lead.id,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error(
      "[prospect-leads] Unexpected error:",
      error instanceof Error ? error.message : String(error)
    );
    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  return handler(request);
}
