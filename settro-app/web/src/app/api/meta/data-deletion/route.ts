import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import crypto from "crypto";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import {
  buildDeletionCallbackResponse,
  parseSignedRequest,
  sha256Hex,
  type ParsedSignedRequest,
} from "@/lib/meta-data-deletion";

interface MetaDeletionRequestRow {
  id: string;
  confirmation_code: string;
}

function getMetaAppSecret(): string | null {
  return (
    process.env.META_APP_SECRET ||
    process.env.FACEBOOK_APP_SECRET ||
    process.env.INSTAGRAM_APP_SECRET ||
    null
  );
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function getPublicAppBaseUrl(): string {
  return stripTrailingSlash(process.env.NEXT_PUBLIC_APP_URL || "https://app.settro.net");
}

function buildStatusUrl(requestId: string, confirmationCode: string): string {
  const baseUrl = getPublicAppBaseUrl();
  return `${baseUrl}/deletion-status/${requestId}?code=${encodeURIComponent(confirmationCode)}`;
}

async function extractSignedRequest(request: NextRequest): Promise<string | null> {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const text = await request.text();
    const params = new URLSearchParams(text);
    return params.get("signed_request");
  }

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as {
      signed_request?: string;
    } | null;
    return typeof body?.signed_request === "string" ? body.signed_request : null;
  }

  // Fallback: try URL-encoded parse first, then JSON.
  const rawText = await request.text();
  const params = new URLSearchParams(rawText);
  const formValue = params.get("signed_request");
  if (formValue) return formValue;

  try {
    const parsed = JSON.parse(rawText) as { signed_request?: string };
    return typeof parsed.signed_request === "string" ? parsed.signed_request : null;
  } catch {
    return null;
  }
}

async function getExistingBySignedHash(
  supabase = createAdminClient(),
  signedRequestHash: string
): Promise<MetaDeletionRequestRow | null> {
  const { data } = await supabase
    .from("meta_data_deletion_requests")
    .select("id, confirmation_code")
    .eq("signed_request_hash", signedRequestHash)
    .maybeSingle();

  return data || null;
}

export async function POST(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.webhook);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const appSecret = getMetaAppSecret();
  if (!appSecret) {
    return NextResponse.json(
      { error: "META_APP_SECRET is not configured" },
      { status: 500 }
    );
  }

  try {
    const signedRequest = await extractSignedRequest(request);
    if (!signedRequest) {
      return NextResponse.json(
        { error: "signed_request is required" },
        { status: 400 }
      );
    }

    let parsed: ParsedSignedRequest;
    try {
      parsed = parseSignedRequest(signedRequest, appSecret);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid signed_request";
      const isSignatureError = message.toLowerCase().includes("signature");
      return NextResponse.json(
        { error: message },
        { status: isSignatureError ? 403 : 400 }
      );
    }

    const supabase = createAdminClient();
    const signedRequestHash = sha256Hex(signedRequest);
    const appScopedUserIdHash = sha256Hex(parsed.payload.user_id);

    const existing = await getExistingBySignedHash(supabase, signedRequestHash);
    if (existing) {
      return NextResponse.json(
        buildDeletionCallbackResponse(
          buildStatusUrl(existing.id, existing.confirmation_code),
          existing.confirmation_code
        ),
        { status: 200 }
      );
    }

    const requestId = crypto.randomUUID();
    const confirmationCode = crypto.randomBytes(16).toString("hex");

    const { data: inserted, error: insertError } = await supabase
      .from("meta_data_deletion_requests")
      .insert({
        id: requestId,
        confirmation_code: confirmationCode,
        status: "received",
        provider: "meta",
        app_scoped_user_id: parsed.payload.user_id,
        app_scoped_user_id_hash: appScopedUserIdHash,
        signed_request_hash: signedRequestHash,
        request_payload: parsed.payload,
      })
      .select("id, confirmation_code")
      .single();

    if (insertError || !inserted) {
      // In case of a concurrent insert on unique signed_request_hash, return existing record.
      if (insertError?.code === "23505") {
        const concurrent = await getExistingBySignedHash(supabase, signedRequestHash);
        if (concurrent) {
          return NextResponse.json(
            buildDeletionCallbackResponse(
              buildStatusUrl(concurrent.id, concurrent.confirmation_code),
              concurrent.confirmation_code
            ),
            { status: 200 }
          );
        }
      }

      throw insertError || new Error("Failed to persist deletion request");
    }

    const backendApiBaseUrl = getBackendApiBaseUrl();
    const internalApiKey = process.env.INTERNAL_API_KEY;

    let queueErrorMessage: string | null = null;

    try {
      const enqueueResponse = await fetch(
        `${backendApiBaseUrl}/privacy/process-meta-deletion`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(internalApiKey ? { "X-Internal-API-Key": internalApiKey } : {}),
          },
          body: JSON.stringify({
            requestId: inserted.id,
            appScopedUserId: parsed.payload.user_id,
            provider: "meta",
          }),
        }
      );

      if (!enqueueResponse.ok) {
        const bodyText = await enqueueResponse.text().catch(() => "");
        queueErrorMessage =
          bodyText?.slice(0, 500) ||
          `Enqueue failed with status ${enqueueResponse.status}`;
      }
    } catch (error) {
      queueErrorMessage = error instanceof Error ? error.message : "Failed to enqueue deletion job";
    }

    if (queueErrorMessage) {
      await supabase
        .from("meta_data_deletion_requests")
        .update({
          status: "failed",
          error_message: queueErrorMessage,
          completed_at: new Date().toISOString(),
        })
        .eq("id", inserted.id);
    } else {
      await supabase
        .from("meta_data_deletion_requests")
        .update({
          status: "queued",
          queued_at: new Date().toISOString(),
        })
        .eq("id", inserted.id);
    }

    return NextResponse.json(
      buildDeletionCallbackResponse(
        buildStatusUrl(inserted.id, inserted.confirmation_code),
        inserted.confirmation_code
      ),
      { status: 200 }
    );
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to process Meta data deletion request" },
      { status: 500 }
    );
  }
}
