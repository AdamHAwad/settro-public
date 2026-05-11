import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { AI_EMPLOYEE_REQUEST_ID_HEADER } from "@/lib/ai-employee/types";

function readHeaderValue(
  source:
    | Headers
    | { get(name: string): string | null | undefined }
    | Record<string, string | undefined | null>
    | undefined
): string | null {
  if (!source) return null;
  if (typeof source.get === "function") {
    return String(source.get(AI_EMPLOYEE_REQUEST_ID_HEADER) || "").trim() || null;
  }

  const recordSource = source as Record<string, string | undefined | null>;
  const raw =
    recordSource[AI_EMPLOYEE_REQUEST_ID_HEADER] ??
    recordSource[AI_EMPLOYEE_REQUEST_ID_HEADER.toUpperCase()];
  return String(raw || "").trim() || null;
}

export function resolveAiEmployeeRequestId(
  source?:
    | Headers
    | { get(name: string): string | null | undefined }
    | Record<string, string | undefined | null>
): string {
  return readHeaderValue(source) || randomUUID();
}

export function withAiEmployeeRequestId<T extends NextResponse>(
  response: T,
  requestId: string
): T {
  response.headers.set(AI_EMPLOYEE_REQUEST_ID_HEADER, requestId);
  return response;
}
