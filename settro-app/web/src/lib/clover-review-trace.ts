import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import {
  CLOVER_REVIEW_TRACE_QUERY_PARAM,
  getCloverReviewTraceIdFromSearchParams,
  normalizeCloverReviewTraceId,
} from "@/lib/clover-review-logging";

const CLOVER_REVIEW_TRACE_COOKIE = "settro-clover-review-trace";
const CLOVER_REVIEW_TRACE_TTL_SECONDS = 60 * 60;
const TRACE_COOKIE_SAME_SITE =
  process.env.NODE_ENV === "production" ? "none" : "lax";

type SearchParamsInput =
  | URLSearchParams
  | Record<string, string | string[] | undefined>
  | null
  | undefined;

export async function persistCloverReviewTraceCookie(
  traceId: string | null | undefined
) {
  const cookieStore = await cookies();
  const normalizedTraceId = normalizeCloverReviewTraceId(traceId);

  if (!normalizedTraceId) {
    cookieStore.delete(CLOVER_REVIEW_TRACE_COOKIE);
    return;
  }

  cookieStore.set({
    name: CLOVER_REVIEW_TRACE_COOKIE,
    value: normalizedTraceId,
    httpOnly: true,
    path: "/",
    sameSite: TRACE_COOKIE_SAME_SITE,
    secure: process.env.NODE_ENV === "production",
    maxAge: CLOVER_REVIEW_TRACE_TTL_SECONDS,
  });
}

export async function peekCloverReviewTraceCookie() {
  const cookieStore = await cookies();
  return normalizeCloverReviewTraceId(
    cookieStore.get(CLOVER_REVIEW_TRACE_COOKIE)?.value
  );
}

export async function getOrCreateCloverReviewTraceId(options?: {
  traceId?: string | null;
  searchParams?: SearchParamsInput;
}) {
  const explicitTraceId = normalizeCloverReviewTraceId(options?.traceId);
  if (explicitTraceId) {
    return explicitTraceId;
  }

  const queryTraceId = getCloverReviewTraceIdFromSearchParams(
    options?.searchParams
  );
  if (queryTraceId) {
    return queryTraceId;
  }

  const cookieTraceId = await peekCloverReviewTraceCookie();
  if (cookieTraceId) {
    return cookieTraceId;
  }

  return randomUUID();
}

export function withCloverReviewTraceSearchParam(
  searchParams: URLSearchParams,
  traceId: string | null | undefined
) {
  const normalizedTraceId = normalizeCloverReviewTraceId(traceId);
  if (!normalizedTraceId) {
    return searchParams;
  }

  searchParams.set(CLOVER_REVIEW_TRACE_QUERY_PARAM, normalizedTraceId);
  return searchParams;
}
