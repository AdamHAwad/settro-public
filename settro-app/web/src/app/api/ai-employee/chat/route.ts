import { NextResponse } from "next/server";
import { getAiEmployeeApiContext } from "@/lib/ai-employee/context";
import { resolveAiEmployeeRequestId, withAiEmployeeRequestId } from "@/lib/ai-employee/request-id";
import { answerAiEmployeeChat } from "@/lib/ai-employee/service";

interface ChatInput {
  message?: string;
}

export async function POST(request: Request) {
  const requestId = resolveAiEmployeeRequestId(request.headers);
  try {
    const loaded = await getAiEmployeeApiContext();
    if ("response" in loaded) {
      return withAiEmployeeRequestId(loaded.response, requestId);
    }

    const body = (await request.json().catch(() => ({}))) as ChatInput;
    const result = await answerAiEmployeeChat({
      context: loaded.context,
      chat: {
        message: String(body.message || ""),
        requestId,
      },
    });

    return withAiEmployeeRequestId(NextResponse.json(result), requestId);
  } catch (error) {
    return withAiEmployeeRequestId(
      NextResponse.json(
        {
          error: "AI Employee chat failed",
          code: "ai_employee_chat_failed",
          request_id: requestId,
        },
        { status: 500 }
      ),
      requestId
    );
  }
}
