import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getAdminSession } from "@/lib/admin-auth";
import {
  MetricsDrilldownMetric,
  getAdminMetricsDrilldown,
} from "@/lib/admin/metrics";

const ALLOWED_METRICS = new Set<MetricsDrilldownMetric>([
  "revenue",
  "burn",
  "gross_margin",
  "ndr",
  "retention",
]);

export async function GET(request: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = request.nextUrl.searchParams;
    const metric = params.get("metric") as MetricsDrilldownMetric | null;

    if (!metric || !ALLOWED_METRICS.has(metric)) {
      return NextResponse.json(
        {
          error:
            "metric is required and must be one of revenue|burn|gross_margin|ndr|retention",
        },
        { status: 400 }
      );
    }

    const monthsSinceRaw = params.get("months_since_cohort");
    const monthsSince =
      monthsSinceRaw !== null ? Number(monthsSinceRaw) : null;

    if (
      monthsSinceRaw !== null &&
      (!Number.isFinite(monthsSince ?? NaN) || (monthsSince ?? 0) < 0)
    ) {
      return NextResponse.json(
        { error: "months_since_cohort must be a non-negative number" },
        { status: 400 }
      );
    }

    const payload = await getAdminMetricsDrilldown({
      metric,
      month: params.get("month"),
      cohort_month: params.get("cohort_month"),
      months_since_cohort:
        monthsSince !== null ? Math.floor(monthsSince) : null,
    });

    return NextResponse.json(payload);
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to load metrics drilldown" },
      { status: 500 }
    );
  }
}
