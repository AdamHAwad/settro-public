import { NextResponse } from "next/server";
import { getAiEmployeeApiContext } from "@/lib/ai-employee/context";
import { resolveAiEmployeeRequestId, withAiEmployeeRequestId } from "@/lib/ai-employee/request-id";
import { decideAiEmployeeApproval } from "@/lib/ai-employee/service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface DecisionInput {
  decision?: "approved" | "rejected";
}

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveAiEmployeeRequestId(request.headers);
  try {
    const loaded = await getAiEmployeeApiContext();
    if ("response" in loaded) {
      return withAiEmployeeRequestId(loaded.response, requestId);
    }

    const body = (await request.json().catch(() => ({}))) as DecisionInput;
    const decision = body.decision;
    if (decision !== "approved" && decision !== "rejected") {
      return withAiEmployeeRequestId(
        NextResponse.json(
          {
            error: "Invalid approval decision",
            code: "invalid_decision",
            request_id: requestId,
          },
          { status: 400 }
        ),
        requestId
      );
    }

    const { id } = await context.params;
    const result = await decideAiEmployeeApproval({
      context: loaded.context,
      approvalId: id,
      decision,
      requestId,
    });

    if (!result) {
      return withAiEmployeeRequestId(
        NextResponse.json(
          {
            error: "Approval request not found",
            code: "approval_not_found",
            request_id: requestId,
          },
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
          error: "AI Employee approval decision failed",
          code: "ai_employee_approval_decision_failed",
          request_id: requestId,
        },
        { status: 500 }
      ),
      requestId
    );
  }
}
