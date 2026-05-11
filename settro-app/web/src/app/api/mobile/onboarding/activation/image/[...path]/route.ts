import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isOnboardingActivationImagePath,
  ONBOARDING_ACTIVATION_IMAGE_BUCKET,
} from "@/lib/onboarding-activation-image";

interface RouteContext {
  params: Promise<{ path?: string[] }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { path: rawSegments = [] } = await context.params;
    const decodedSegments = rawSegments.map((segment) => decodeURIComponent(segment));
    const storagePath = decodedSegments.join("/");

    if (!isOnboardingActivationImagePath(storagePath)) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin.storage
      .from(ONBOARDING_ACTIVATION_IMAGE_BUCKET)
      .download(storagePath);

    if (error || !data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const arrayBuffer = await data.arrayBuffer();
    return new NextResponse(arrayBuffer, {
      headers: {
        "Content-Type": data.type || "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
