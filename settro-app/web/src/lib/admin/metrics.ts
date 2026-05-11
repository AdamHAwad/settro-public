import { createAdminClient } from "@/lib/supabase/admin";

export type MetricsDrilldownMetric =
  | "revenue"
  | "burn"
  | "gross_margin"
  | "ndr"
  | "retention";

const COST_CATEGORIES = [
  "cogs_sms",
  "cogs_ai",
  "cogs_stripe_fees",
  "cogs_hosting_variable",
  "opex_payroll",
  "opex_software",
  "opex_marketing",
  "opex_g_and_a",
  "opex_other",
] as const;

const DRILLDOWN_LIMIT = 250;
const BILLING_STALE_DAYS = 7;
const COST_STALE_DAYS = 45;
const CASH_STALE_DAYS = 14;
const RUNWAY_ALERT_THRESHOLD_MONTHS = 9;

type CostCategory = (typeof COST_CATEGORIES)[number];

export interface AdminMetricsDashboardData {
  as_of: string;
  cards: {
    mrr_active_cents: number;
    revenue_mtd_cents: number;
    net_burn_last_month_cents: number | null;
    runway_months: number | null;
    gross_margin_last_month_pct: number | null;
    ndr_12m_pct: number | null;
  };
  series: {
    monthly_revenue: Array<{ month: string; revenue_cents: number }>;
    monthly_net_burn: Array<{
      month: string;
      revenue_cents: number;
      cogs_cents: number;
      opex_cents: number;
      total_costs_cents: number;
      net_burn_cents: number;
    }>;
    monthly_gross_margin: Array<{
      month: string;
      revenue_cents: number;
      cogs_cents: number;
      gross_margin_pct: number | null;
    }>;
    logo_retention: Array<{
      cohort_month: string;
      months_since_cohort: number;
      logos_retained: number;
      cohort_size: number;
      retention_pct: number | null;
    }>;
    ndr_cohorts: Array<{
      cohort_month: string;
      months_since_cohort: number;
      start_revenue_cents: number;
      cohort_revenue_cents: number;
      ndr_pct: number | null;
    }>;
  };
  alerts: {
    ndr_below_100: boolean;
    gross_margin_deterioration: boolean;
    runway_below_threshold: boolean;
  };
  freshness: {
    billing_last_event_at: string | null;
    finance_last_cost_entry_at: string | null;
    finance_last_cash_snapshot_at: string | null;
    generated_at: string;
    billing_stale: boolean;
    cost_entries_stale: boolean;
    cash_snapshot_stale: boolean;
    stale: boolean;
  };
}

export interface MetricsDrilldownResponse {
  metric: MetricsDrilldownMetric;
  filters: {
    month: string | null;
    cohort_month: string | null;
    months_since_cohort: number | null;
    limit: number;
  };
  summary_rows?: unknown[];
  rows: unknown[];
  row_count: number;
}

export interface CreateFinanceCostEntryInput {
  month: string;
  category: CostCategory;
  amount_cents: number;
  note: string | null;
}

export interface CreateCashSnapshotInput {
  as_of_at: string;
  cash_balance_cents: number;
  note: string | null;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toInt(value: unknown, defaultValue = 0): number {
  const parsed = toNumber(value);
  if (parsed === null) {
    return defaultValue;
  }
  return Math.trunc(parsed);
}

function monthKey(value: unknown): string {
  const raw = typeof value === "string" ? value : String(value || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return `${raw.slice(0, 7)}-01`;
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return raw;
  }
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

function normalizeMonthInput(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    return `${trimmed}-01`;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed.slice(0, 7)}-01`;
  }

  return null;
}

function nextMonth(month: string): string {
  const parsed = normalizeMonthInput(month);
  if (!parsed) {
    return month;
  }

  const [yearRaw, monthRaw] = parsed.slice(0, 7).split("-");
  const year = Number(yearRaw);
  const monthIndex = Number(monthRaw) - 1;
  const d = new Date(Date.UTC(year, monthIndex, 1));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function currentMonthUtc(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function previousMonthUtc(): string {
  const now = new Date();
  now.setUTCDate(1);
  now.setUTCMonth(now.getUTCMonth() - 1);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function isStale(timestamp: string | null, maxAgeDays: number): boolean {
  if (!timestamp) {
    return true;
  }
  const ms = new Date(timestamp).getTime();
  if (Number.isNaN(ms)) {
    return true;
  }
  const ageMs = Date.now() - ms;
  return ageMs > maxAgeDays * 24 * 60 * 60 * 1000;
}

async function attachRestaurantContext<T extends { restaurant_id?: string | null }>(
  rows: T[]
): Promise<Array<T & { restaurant_name: string | null; admin_restaurant_path: string | null }>> {
  const supabase = createAdminClient();
  const ids = [...new Set(rows.map((row) => row.restaurant_id).filter((id): id is string => Boolean(id)))];

  const nameById = new Map<string, string>();

  if (ids.length > 0) {
    const { data } = await supabase
      .from("restaurants")
      .select("id, name")
      .in("id", ids);

    for (const row of data || []) {
      if (row.id && row.name) {
        nameById.set(row.id, row.name);
      }
    }
  }

  return rows.map((row) => {
    const restaurantId = row.restaurant_id || null;
    return {
      ...row,
      restaurant_name: restaurantId ? nameById.get(restaurantId) || null : null,
      admin_restaurant_path: restaurantId ? `/admin/restaurants/${restaurantId}` : null,
    };
  });
}

export async function getAdminMetricsDashboard(): Promise<AdminMetricsDashboardData> {
  const supabase = createAdminClient();

  const [
    mrrResponse,
    revenueResponse,
    burnResponse,
    grossMarginResponse,
    ndrResponse,
    retentionResponse,
    runwayResponse,
    freshnessResponse,
  ] = await Promise.all([
    supabase.from("metrics_v_current_mrr").select("*").maybeSingle(),
    supabase
      .from("metrics_v_monthly_revenue")
      .select("month, revenue_cents")
      .order("month", { ascending: false })
      .limit(36),
    supabase
      .from("metrics_v_monthly_net_burn")
      .select("month, revenue_cents, cogs_cents, opex_cents, total_costs_cents, net_burn_cents")
      .order("month", { ascending: false })
      .limit(36),
    supabase
      .from("metrics_v_monthly_gross_margin")
      .select("month, revenue_cents, cogs_cents, gross_margin_pct")
      .order("month", { ascending: false })
      .limit(36),
    supabase
      .from("metrics_v_ndr")
      .select("cohort_month, months_since_cohort, start_revenue_cents, cohort_revenue_cents, ndr_pct")
      .order("cohort_month", { ascending: false })
      .order("months_since_cohort", { ascending: true })
      .limit(1000),
    supabase
      .from("metrics_v_logo_retention")
      .select("cohort_month, months_since_cohort, logos_retained, cohort_size, retention_pct")
      .order("cohort_month", { ascending: false })
      .order("months_since_cohort", { ascending: true })
      .limit(1000),
    supabase.from("metrics_v_runway_current").select("*").maybeSingle(),
    supabase.from("metrics_v_data_freshness").select("*").maybeSingle(),
  ]);

  if (revenueResponse.error) {
    throw new Error(`Failed to load monthly revenue: ${revenueResponse.error.message}`);
  }
  if (burnResponse.error) {
    throw new Error(`Failed to load monthly burn: ${burnResponse.error.message}`);
  }
  if (grossMarginResponse.error) {
    throw new Error(`Failed to load gross margin: ${grossMarginResponse.error.message}`);
  }
  if (ndrResponse.error) {
    throw new Error(`Failed to load NDR cohorts: ${ndrResponse.error.message}`);
  }
  if (retentionResponse.error) {
    throw new Error(`Failed to load retention cohorts: ${retentionResponse.error.message}`);
  }

  const monthlyRevenue = (revenueResponse.data || [])
    .map((row) => ({
      month: monthKey(row.month),
      revenue_cents: toInt(row.revenue_cents),
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const monthlyBurn = (burnResponse.data || [])
    .map((row) => ({
      month: monthKey(row.month),
      revenue_cents: toInt(row.revenue_cents),
      cogs_cents: toInt(row.cogs_cents),
      opex_cents: toInt(row.opex_cents),
      total_costs_cents: toInt(row.total_costs_cents),
      net_burn_cents: toInt(row.net_burn_cents),
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const monthlyGrossMargin = (grossMarginResponse.data || [])
    .map((row) => ({
      month: monthKey(row.month),
      revenue_cents: toInt(row.revenue_cents),
      cogs_cents: toInt(row.cogs_cents),
      gross_margin_pct: toNumber(row.gross_margin_pct),
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const ndrCohorts = (ndrResponse.data || [])
    .map((row) => ({
      cohort_month: monthKey(row.cohort_month),
      months_since_cohort: toInt(row.months_since_cohort),
      start_revenue_cents: toInt(row.start_revenue_cents),
      cohort_revenue_cents: toInt(row.cohort_revenue_cents),
      ndr_pct: toNumber(row.ndr_pct),
    }))
    .sort((a, b) => {
      if (a.cohort_month === b.cohort_month) {
        return a.months_since_cohort - b.months_since_cohort;
      }
      return a.cohort_month.localeCompare(b.cohort_month);
    });

  const logoRetention = (retentionResponse.data || [])
    .map((row) => ({
      cohort_month: monthKey(row.cohort_month),
      months_since_cohort: toInt(row.months_since_cohort),
      logos_retained: toInt(row.logos_retained),
      cohort_size: toInt(row.cohort_size),
      retention_pct: toNumber(row.retention_pct),
    }))
    .sort((a, b) => {
      if (a.cohort_month === b.cohort_month) {
        return a.months_since_cohort - b.months_since_cohort;
      }
      return a.cohort_month.localeCompare(b.cohort_month);
    });

  const currentMonth = currentMonthUtc();
  const lastMonth = previousMonthUtc();

  const revenueMtd = monthlyRevenue.find((row) => row.month === currentMonth)?.revenue_cents || 0;
  const netBurnLastMonth = monthlyBurn.find((row) => row.month === lastMonth)?.net_burn_cents ?? null;
  const grossMarginLastMonth =
    monthlyGrossMargin.find((row) => row.month === lastMonth)?.gross_margin_pct ?? null;

  const ndr12Rows = ndrCohorts
    .filter((row) => row.months_since_cohort === 12 && row.ndr_pct !== null)
    .sort((a, b) => b.cohort_month.localeCompare(a.cohort_month));
  const ndr12m = ndr12Rows.length > 0 ? ndr12Rows[0].ndr_pct : null;

  const latestTwoGrossMargins = monthlyGrossMargin
    .filter((row) => row.gross_margin_pct !== null)
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, 2);

  const runwayMonths = toNumber(runwayResponse.data?.runway_months);

  const billingLastEventAt = freshnessResponse.data?.billing_last_event_at || null;
  const financeLastCostEntryAt = freshnessResponse.data?.finance_last_cost_entry_at || null;
  const financeLastCashSnapshotAt = freshnessResponse.data?.finance_last_cash_snapshot_at || null;
  const generatedAt = freshnessResponse.data?.generated_at || new Date().toISOString();

  const billingStale = isStale(billingLastEventAt, BILLING_STALE_DAYS);
  const costEntriesStale = isStale(financeLastCostEntryAt, COST_STALE_DAYS);
  const cashSnapshotStale = isStale(financeLastCashSnapshotAt, CASH_STALE_DAYS);

  return {
    as_of: new Date().toISOString(),
    cards: {
      mrr_active_cents: toInt(mrrResponse.data?.mrr_active_cents),
      revenue_mtd_cents: revenueMtd,
      net_burn_last_month_cents: netBurnLastMonth,
      runway_months: runwayMonths,
      gross_margin_last_month_pct: grossMarginLastMonth,
      ndr_12m_pct: ndr12m,
    },
    series: {
      monthly_revenue: monthlyRevenue,
      monthly_net_burn: monthlyBurn,
      monthly_gross_margin: monthlyGrossMargin,
      logo_retention: logoRetention,
      ndr_cohorts: ndrCohorts,
    },
    alerts: {
      ndr_below_100: ndr12m !== null ? ndr12m < 100 : false,
      gross_margin_deterioration:
        latestTwoGrossMargins.length === 2
          ? (latestTwoGrossMargins[0].gross_margin_pct || 0) <
            (latestTwoGrossMargins[1].gross_margin_pct || 0)
          : false,
      runway_below_threshold:
        runwayMonths !== null ? runwayMonths < RUNWAY_ALERT_THRESHOLD_MONTHS : false,
    },
    freshness: {
      billing_last_event_at: billingLastEventAt,
      finance_last_cost_entry_at: financeLastCostEntryAt,
      finance_last_cash_snapshot_at: financeLastCashSnapshotAt,
      generated_at: generatedAt,
      billing_stale: billingStale,
      cost_entries_stale: costEntriesStale,
      cash_snapshot_stale: cashSnapshotStale,
      stale: billingStale || costEntriesStale || cashSnapshotStale,
    },
  };
}

export async function getAdminMetricsDrilldown(input: {
  metric: MetricsDrilldownMetric;
  month?: string | null;
  cohort_month?: string | null;
  months_since_cohort?: number | null;
}): Promise<MetricsDrilldownResponse> {
  const supabase = createAdminClient();
  const normalizedMonth = normalizeMonthInput(input.month || null);
  const normalizedCohortMonth = normalizeMonthInput(input.cohort_month || null);
  const monthsSinceCohort =
    typeof input.months_since_cohort === "number" && input.months_since_cohort >= 0
      ? Math.floor(input.months_since_cohort)
      : null;

  if (input.metric === "revenue") {
    let query = supabase
      .from("billing_invoice_events")
      .select(
        "stripe_event_id, stripe_invoice_id, stripe_subscription_id, stripe_customer_id, restaurant_id, amount_paid_cents, currency, occurred_at, billing_reason"
      )
      .eq("event_type", "invoice.payment_succeeded")
      .order("occurred_at", { ascending: false })
      .limit(DRILLDOWN_LIMIT);

    if (normalizedMonth) {
      query = query
        .gte("occurred_at", `${normalizedMonth}T00:00:00.000Z`)
        .lt("occurred_at", `${nextMonth(normalizedMonth)}T00:00:00.000Z`);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to load revenue drilldown: ${error.message}`);
    }

    const rows = await attachRestaurantContext(data || []);

    return {
      metric: input.metric,
      filters: {
        month: normalizedMonth,
        cohort_month: null,
        months_since_cohort: null,
        limit: DRILLDOWN_LIMIT,
      },
      rows,
      row_count: rows.length,
    };
  }

  if (input.metric === "burn") {
    let query = supabase
      .from("finance_cost_entries")
      .select("id, month, category, amount_cents, note, source, created_by, created_at")
      .order("created_at", { ascending: false })
      .limit(DRILLDOWN_LIMIT);

    if (normalizedMonth) {
      query = query.eq("month", normalizedMonth);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to load burn drilldown: ${error.message}`);
    }

    const rows = (data || []).map((row) => ({
      ...row,
      bucket: String(row.category).startsWith("cogs_") ? "cogs" : "opex",
    }));

    return {
      metric: input.metric,
      filters: {
        month: normalizedMonth,
        cohort_month: null,
        months_since_cohort: null,
        limit: DRILLDOWN_LIMIT,
      },
      rows,
      row_count: rows.length,
    };
  }

  if (input.metric === "gross_margin") {
    let selectedMonth = normalizedMonth;

    if (!selectedMonth) {
      const { data: latestMonthRow } = await supabase
        .from("metrics_v_monthly_gross_margin")
        .select("month")
        .order("month", { ascending: false })
        .limit(1)
        .maybeSingle();

      selectedMonth = latestMonthRow?.month ? monthKey(latestMonthRow.month) : null;
    }

    const [summaryResponse, revenueResponse, cogsResponse] = await Promise.all([
      selectedMonth
        ? supabase
            .from("metrics_v_monthly_gross_margin")
            .select("month, revenue_cents, cogs_cents, gross_margin_pct")
            .eq("month", selectedMonth)
            .limit(1)
        : Promise.resolve({ data: [], error: null }),
      selectedMonth
        ? supabase
            .from("billing_invoice_events")
            .select(
              "stripe_event_id, stripe_invoice_id, restaurant_id, amount_paid_cents, currency, occurred_at"
            )
            .eq("event_type", "invoice.payment_succeeded")
            .gte("occurred_at", `${selectedMonth}T00:00:00.000Z`)
            .lt("occurred_at", `${nextMonth(selectedMonth)}T00:00:00.000Z`)
            .order("occurred_at", { ascending: false })
            .limit(DRILLDOWN_LIMIT)
        : Promise.resolve({ data: [], error: null }),
      selectedMonth
        ? supabase
            .from("finance_cost_entries")
            .select("id, category, amount_cents, month, note, created_at")
            .eq("month", selectedMonth)
            .like("category", "cogs_%")
            .order("created_at", { ascending: false })
            .limit(DRILLDOWN_LIMIT)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (summaryResponse.error) {
      throw new Error(`Failed to load gross margin summary: ${summaryResponse.error.message}`);
    }
    if (revenueResponse.error) {
      throw new Error(`Failed to load gross margin revenue rows: ${revenueResponse.error.message}`);
    }
    if (cogsResponse.error) {
      throw new Error(`Failed to load gross margin COGS rows: ${cogsResponse.error.message}`);
    }

    const revenueRows = await attachRestaurantContext(
      (revenueResponse.data || []).map((row) => ({
        ...row,
        row_type: "revenue_event",
      }))
    );

    const cogsRows = (cogsResponse.data || []).map((row) => ({
      ...row,
      row_type: "cogs_entry",
    }));

    const rows = [...revenueRows, ...cogsRows];

    return {
      metric: input.metric,
      filters: {
        month: selectedMonth,
        cohort_month: null,
        months_since_cohort: null,
        limit: DRILLDOWN_LIMIT,
      },
      summary_rows: summaryResponse.data || [],
      rows,
      row_count: rows.length,
    };
  }

  if (input.metric === "ndr") {
    let query = supabase
      .from("metrics_v_cohort_revenue")
      .select(
        "restaurant_id, cohort_month, revenue_month, months_since_cohort, monthly_revenue_cents, has_payment"
      )
      .order("cohort_month", { ascending: false })
      .order("months_since_cohort", { ascending: true })
      .limit(DRILLDOWN_LIMIT);

    let summaryQuery = supabase
      .from("metrics_v_ndr")
      .select(
        "cohort_month, months_since_cohort, start_revenue_cents, cohort_revenue_cents, ndr_pct"
      )
      .order("cohort_month", { ascending: false })
      .order("months_since_cohort", { ascending: true })
      .limit(DRILLDOWN_LIMIT);

    if (normalizedCohortMonth) {
      query = query.eq("cohort_month", normalizedCohortMonth);
      summaryQuery = summaryQuery.eq("cohort_month", normalizedCohortMonth);
    }

    if (monthsSinceCohort !== null) {
      query = query.eq("months_since_cohort", monthsSinceCohort);
      summaryQuery = summaryQuery.eq("months_since_cohort", monthsSinceCohort);
    }

    if (normalizedMonth) {
      query = query.eq("revenue_month", normalizedMonth);
    }

    const [{ data, error }, { data: summaryRows, error: summaryError }] = await Promise.all([
      query,
      summaryQuery,
    ]);

    if (error) {
      throw new Error(`Failed to load NDR drilldown rows: ${error.message}`);
    }
    if (summaryError) {
      throw new Error(`Failed to load NDR summary rows: ${summaryError.message}`);
    }

    const rows = await attachRestaurantContext(data || []);

    return {
      metric: input.metric,
      filters: {
        month: normalizedMonth,
        cohort_month: normalizedCohortMonth,
        months_since_cohort: monthsSinceCohort,
        limit: DRILLDOWN_LIMIT,
      },
      summary_rows: summaryRows || [],
      rows,
      row_count: rows.length,
    };
  }

  let query = supabase
    .from("metrics_v_cohort_revenue")
    .select("restaurant_id, cohort_month, revenue_month, months_since_cohort, monthly_revenue_cents, has_payment")
    .eq("has_payment", true)
    .order("cohort_month", { ascending: false })
    .order("months_since_cohort", { ascending: true })
    .limit(DRILLDOWN_LIMIT);

  let summaryQuery = supabase
    .from("metrics_v_logo_retention")
    .select("cohort_month, months_since_cohort, logos_retained, cohort_size, retention_pct")
    .order("cohort_month", { ascending: false })
    .order("months_since_cohort", { ascending: true })
    .limit(DRILLDOWN_LIMIT);

  if (normalizedCohortMonth) {
    query = query.eq("cohort_month", normalizedCohortMonth);
    summaryQuery = summaryQuery.eq("cohort_month", normalizedCohortMonth);
  }

  if (monthsSinceCohort !== null) {
    query = query.eq("months_since_cohort", monthsSinceCohort);
    summaryQuery = summaryQuery.eq("months_since_cohort", monthsSinceCohort);
  }

  if (normalizedMonth) {
    query = query.eq("revenue_month", normalizedMonth);
  }

  const [{ data, error }, { data: summaryRows, error: summaryError }] = await Promise.all([
    query,
    summaryQuery,
  ]);

  if (error) {
    throw new Error(`Failed to load retention drilldown rows: ${error.message}`);
  }
  if (summaryError) {
    throw new Error(`Failed to load retention summary rows: ${summaryError.message}`);
  }

  const rows = await attachRestaurantContext(data || []);

  return {
    metric: input.metric,
    filters: {
      month: normalizedMonth,
      cohort_month: normalizedCohortMonth,
      months_since_cohort: monthsSinceCohort,
      limit: DRILLDOWN_LIMIT,
    },
    summary_rows: summaryRows || [],
    rows,
    row_count: rows.length,
  };
}

export function validateCreateFinanceCostEntry(
  payload: unknown
): { ok: true; value: CreateFinanceCostEntryInput } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Payload must be an object" };
  }

  const raw = payload as Record<string, unknown>;
  const normalizedMonth = normalizeMonthInput(
    typeof raw.month === "string" ? raw.month : null
  );
  if (!normalizedMonth) {
    return { ok: false, error: "month must be YYYY-MM or YYYY-MM-01" };
  }

  const category = typeof raw.category === "string" ? raw.category : "";
  if (!COST_CATEGORIES.includes(category as CostCategory)) {
    return {
      ok: false,
      error: `category must be one of: ${COST_CATEGORIES.join(", ")}`,
    };
  }

  const amountCents = Number(raw.amount_cents);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return { ok: false, error: "amount_cents must be a positive integer" };
  }

  const note =
    raw.note === undefined || raw.note === null ? null : String(raw.note).trim() || null;

  return {
    ok: true,
    value: {
      month: normalizedMonth,
      category: category as CostCategory,
      amount_cents: amountCents,
      note,
    },
  };
}

export function validateCreateCashSnapshot(
  payload: unknown
): { ok: true; value: CreateCashSnapshotInput } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Payload must be an object" };
  }

  const raw = payload as Record<string, unknown>;
  const asOfAtRaw = typeof raw.as_of_at === "string" ? raw.as_of_at.trim() : "";
  const asOfAtMs = asOfAtRaw ? new Date(asOfAtRaw).getTime() : NaN;
  if (!Number.isFinite(asOfAtMs)) {
    return { ok: false, error: "as_of_at must be a valid ISO datetime" };
  }

  const cashBalanceCents = Number(raw.cash_balance_cents);
  if (!Number.isSafeInteger(cashBalanceCents) || cashBalanceCents < 0) {
    return { ok: false, error: "cash_balance_cents must be a non-negative integer" };
  }

  const note =
    raw.note === undefined || raw.note === null ? null : String(raw.note).trim() || null;

  return {
    ok: true,
    value: {
      as_of_at: new Date(asOfAtMs).toISOString(),
      cash_balance_cents: cashBalanceCents,
      note,
    },
  };
}

export async function createFinanceCostEntry(
  input: CreateFinanceCostEntryInput,
  createdBy: string | null
): Promise<Record<string, unknown>> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("finance_cost_entries")
    .insert({
      month: input.month,
      category: input.category,
      amount_cents: input.amount_cents,
      note: input.note,
      source: "manual_admin",
      created_by: createdBy,
    })
    .select("id, month, category, amount_cents, note, source, created_by, created_at")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create finance cost entry");
  }

  return data;
}

export async function createCashSnapshot(
  input: CreateCashSnapshotInput,
  createdBy: string | null
): Promise<Record<string, unknown>> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("finance_cash_snapshots")
    .insert({
      as_of_at: input.as_of_at,
      cash_balance_cents: input.cash_balance_cents,
      note: input.note,
      source: "manual_admin",
      created_by: createdBy,
    })
    .select("id, as_of_at, cash_balance_cents, note, source, created_by, created_at")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create cash snapshot");
  }

  return data;
}
