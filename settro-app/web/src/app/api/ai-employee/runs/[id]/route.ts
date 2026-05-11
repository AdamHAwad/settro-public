import { NextResponse } from "next/server";
import { getAiEmployeeApiContext } from "@/lib/ai-employee/context";
import { resolveAiEmployeeRequestId, withAiEmployeeRequestId } from "@/lib/ai-employee/request-id";
import { getAiEmployeeRunDetail } from "@/lib/ai-employee/service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveAiEmployeeRequestId(request.headers);
  const loaded = await getAiEmployeeApiContext();
  if ("response" in loaded) {
    return withAiEmployeeRequestId(loaded.response, requestId);
  }

  const { id } = await context.params;
  const detail = await getAiEmployeeRunDetail({
    context: loaded.context,
    runId: id,
    requestId,
  });

  if (!detail) {
    return withAiEmployeeRequestId(
      NextResponse.json(
        { error: "Run not found", code: "run_not_found" },
        { status: 404 }
      ),
      requestId
    );
  }

  return withAiEmployeeRequestId(NextResponse.json(detail), requestId);
}
