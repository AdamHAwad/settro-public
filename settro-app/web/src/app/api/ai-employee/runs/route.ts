import { NextResponse } from "next/server";
import { getAiEmployeeApiContext } from "@/lib/ai-employee/context";
import { resolveAiEmployeeRequestId, withAiEmployeeRequestId } from "@/lib/ai-employee/request-id";
import { runAiEmployeeOverviewSignalSummary } from "@/lib/ai-employee/service";
import { AI_EMPLOYEE_ACTIVE_PLAYBOOK } from "@/lib/ai-employee/types";

interface CreateRunInput {
  playbook_type?: string;
  goal_summary?: string | null;
}

export async function POST(request: Request) {
  const requestId = resolveAiEmployeeRequestId(request.headers);
  try {
    const loaded = await getAiEmployeeApiContext();
    if ("response" in loaded) {
      return withAiEmployeeRequestId(loaded.response, requestId);
    }

    const body = (await request.json().catch(() => ({}))) as CreateRunInput;
    const playbookType = String(body.playbook_type || AI_EMPLOYEE_ACTIVE_PLAYBOOK).trim();
    if (playbookType !== AI_EMPLOYEE_ACTIVE_PLAYBOOK) {
      return withAiEmployeeRequestId(
        NextResponse.json(
          {
            error: "Unsupported playbook type for Phase 1",
            code: "invalid_playbook_type",
            request_id: requestId,
          },
          { status: 400 }
        ),
        requestId
      );
    }

    const result = await runAiEmployeeOverviewSignalSummary({
      context: loaded.context,
      requestId,
      triggerSource: "manual_refresh",
      goalSummary: body.goal_summary || null,
    });

    return withAiEmployeeRequestId(NextResponse.json(result), requestId);
  } catch (error) {
    return withAiEmployeeRequestId(
      NextResponse.json(
        {
          error: "AI Employee analysis refresh failed",
          code: "ai_employee_run_failed",
          request_id: requestId,
        },
        { status: 500 }
      ),
      requestId
    );
  }
}
