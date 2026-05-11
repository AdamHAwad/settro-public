import { NextResponse } from "next/server";
import { getAiEmployeeApiContext } from "@/lib/ai-employee/context";
import { resolveAiEmployeeRequestId, withAiEmployeeRequestId } from "@/lib/ai-employee/request-id";
import { dismissAiEmployeeRecommendation } from "@/lib/ai-employee/service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveAiEmployeeRequestId(request.headers);
  try {
    const loaded = await getAiEmployeeApiContext();
    if ("response" in loaded) {
      return withAiEmployeeRequestId(loaded.response, requestId);
    }

    const { id } = await context.params;
    const result = await dismissAiEmployeeRecommendation({
      context: loaded.context,
      recommendationId: id,
      requestId,
    });

    if (!result) {
      return withAiEmployeeRequestId(
        NextResponse.json(
          { error: "Recommendation not found", code: "recommendation_not_found", request_id: requestId },
          { status: 404 }
        ),
        requestId
      );
    }

    return withAiEmployeeRequestId(NextResponse.json(result), requestId);
  } catch (error) {
    return withAiEmployeeRequestId(
      NextResponse.json(
        {
          error: "AI Employee recommendation dismissal failed",
          code: "ai_employee_dismiss_failed",
          request_id: requestId,
        },
        { status: 500 }
      ),
      requestId
    );
  }
}
