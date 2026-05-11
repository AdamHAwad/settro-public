import { NextResponse } from "next/server";
import { getAiEmployeeApiContext } from "@/lib/ai-employee/context";
import { resolveAiEmployeeRequestId, withAiEmployeeRequestId } from "@/lib/ai-employee/request-id";
import { getAiEmployeeConsolePayload } from "@/lib/ai-employee/service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const requestId = resolveAiEmployeeRequestId(request.headers);
  const loaded = await getAiEmployeeApiContext();
  if ("response" in loaded) {
    return withAiEmployeeRequestId(loaded.response, requestId);
  }

  const payload = await getAiEmployeeConsolePayload({
    context: loaded.context,
    requestId,
  });

  return withAiEmployeeRequestId(
    NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store",
      },
    }),
    requestId
  );
}
