import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkStudioAccess } from "@/lib/plan-gate";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import { createClient } from "@/lib/supabase/server";
import { getStudioProjectForRestaurant, isStudioEnabled } from "../../../_shared";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    if (!isStudioEnabled()) {
      return NextResponse.json(
        { error: "Studio is disabled", code: "studio_disabled" },
        { status: 403 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized", code: "unauthorized" },
        { status: 401 }
      );
    }

    const access = await checkStudioAccess(supabase, user.id);

    if (!access.allowed || !access.restaurantId) {
      return NextResponse.json(
        { error: "Restaurant not found", code: "unauthorized" },
        { status: 404 }
      );
    }

    if (access.used >= access.weeklyCap) {
      return NextResponse.json(
        {
          error: `Weekly studio quota reached (${access.used}/${access.weeklyCap}).`,
          code: "quota_exceeded",
          quota: access,
        },
        { status: 429 }
      );
    }

    const { id } = await context.params;
    const project = await getStudioProjectForRestaurant(id, access.restaurantId);
    if (!project) {
      return NextResponse.json(
        { error: "Project not found", code: "project_not_found" },
        { status: 404 }
      );
    }

    if (project.status === "generating" || project.status === "publishing") {
      return NextResponse.json(
        { error: "Project is already processing. Please wait.", code: "project_busy" },
        { status: 409 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const modelAlias = body?.modelAlias ? String(body.modelAlias) : undefined;

    const backendResponse = await fetch(`${getBackendApiBaseUrl()}/studio/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.INTERNAL_API_KEY
          ? { "x-internal-api-key": process.env.INTERNAL_API_KEY }
          : {}),
      },
      body: JSON.stringify({
        projectId: id,
        modelAlias,
      }),
    });

    const payload = await backendResponse.json().catch(() => ({}));

    if (!backendResponse.ok) {
      const backendCode = String(payload?.code || "").trim().toLowerCase();
      return NextResponse.json(
        {
          error: payload?.error || "Failed to queue generation",
          code: backendCode || "project_busy",
        },
        { status: backendResponse.status }
      );
    }

    const admin = createAdminClient();
    await admin
      .from("social_video_projects")
      .update({
        status: "generating",
        agent_status: "generating",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("restaurant_id", access.restaurantId);

    return NextResponse.json({
      status: "queued",
      jobId: payload.jobId,
      requestId: payload.requestId,
      quota: access,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio generate failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
