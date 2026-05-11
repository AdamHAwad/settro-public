import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeProjectImportImage } from "@/lib/project-image-import";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import {
  buildOnboardingActivationImagePath,
  buildOnboardingActivationImageUrl,
  isAllowedOnboardingActivationImageMimeType,
  MAX_ONBOARDING_ACTIVATION_UPLOAD_BYTES,
  ONBOARDING_ACTIVATION_IMAGE_BUCKET,
} from "@/lib/onboarding-activation-image";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

function normalizeMimeType(request: NextRequest) {
  return String(request.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const membership = await getAuthorizedRestaurantMembershipForUser(user.id, undefined);
    if (!membership?.restaurantId) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const mimeType = normalizeMimeType(request);
    if (!isAllowedOnboardingActivationImageMimeType(mimeType)) {
      return errorResponse(
        "Unsupported image type. Use JPG, PNG, or WEBP.",
        400,
        "unsupported_image_type"
      );
    }

    const arrayBuffer = await request.arrayBuffer();
    const sourceBuffer = Buffer.from(arrayBuffer);
    if (!sourceBuffer.length) {
      return errorResponse("Selected image was empty.", 400, "empty_image");
    }

    if (sourceBuffer.length > MAX_ONBOARDING_ACTIVATION_UPLOAD_BYTES) {
      return errorResponse("Selected image is too large.", 413, "image_too_large");
    }

    logMobileFlowEvent(
      "mobile_onboarding_activation_image_upload_received",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: membership.restaurantId,
        mimeType,
        uploadBytes: sourceBuffer.length,
      })
    );

    const normalized = await normalizeProjectImportImage({
      buffer: sourceBuffer,
      target: "primary",
    });
    const path = buildOnboardingActivationImagePath(membership.restaurantId);
    const admin = createAdminClient();
    const { error } = await admin.storage
      .from(ONBOARDING_ACTIVATION_IMAGE_BUCKET)
      .upload(path, normalized.buffer, {
        contentType: normalized.contentType,
        upsert: true,
      });

    if (error) {
      logMobileFlowEvent(
        "mobile_onboarding_activation_image_upload_storage_failed",
        buildMobileFlowLogContext(request, {
          userId: user.id,
          restaurantId: membership.restaurantId,
          mimeType,
          path,
        }),
        "error"
      );
      return errorResponse(
        "Failed to store activation image.",
        500,
        "activation_image_store_failed"
      );
    }

    const imageUrl = buildOnboardingActivationImageUrl(path);
    logMobileFlowEvent(
      "mobile_onboarding_activation_image_upload_completed",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: membership.restaurantId,
        mimeType,
        path,
        imageUrl,
        normalizedBytes: normalized.buffer.length,
      })
    );

    return NextResponse.json({
      imageUrl,
    });
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "mobile_onboarding_activation_image_upload_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return errorResponse(
      "Failed to upload activation image.",
      500,
      "activation_image_upload_failed"
    );
  }
}
