-- Metrics KPI Foundation (additive only)
-- Adds canonical metric source tables and SQL views for:
-- Revenue, Net Burn, Runway, Gross Margin, NDR, Logo Retention, and MRR support.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------
-- 1) Canonical Plan Price Table
-- -----------------------------
CREATE TABLE IF NOT EXISTS public.metrics_plan_prices (
  plan TEXT PRIMARY KEY CHECK (plan IN ('minimal', 'growth', 'scale')),
  monthly_price_cents INTEGER NOT NULL CHECK (monthly_price_cents > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.metrics_plan_prices (plan, monthly_price_cents, is_active)
VALUES
  ('minimal', 2900, TRUE),
  ('growth', 5900, TRUE),
  ('scale', 8900, TRUE)
ON CONFLICT (plan) DO UPDATE
SET monthly_price_cents = EXCLUDED.monthly_price_cents,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- ----------------------------------------
-- 2) Append-only Billing Invoice Event Log
-- ----------------------------------------
CREATE TABLE IF NOT EXISTS public.billing_invoice_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stripe_event_id TEXT NOT NULL UNIQUE,
  stripe_invoice_id TEXT NOT NULL,
  stripe_subscription_id TEXT,
  stripe_customer_id TEXT,
  restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('invoice.payment_succeeded', 'invoice.payment_failed')),
  invoice_status TEXT,
  billing_reason TEXT,
  amount_paid_cents INTEGER NOT NULL DEFAULT 0,
  amount_due_cents INTEGER NOT NULL DEFAULT 0,
  amount_remaining_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'usd',
  occurred_at TIMESTAMPTZ NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_invoice_events_occurred_at
  ON public.billing_invoice_events (occurred_at);

CREATE INDEX IF NOT EXISTS idx_billing_invoice_events_restaurant_occurred_at
  ON public.billing_invoice_events (restaurant_id, occurred_at);

CREATE INDEX IF NOT EXISTS idx_billing_invoice_events_type_occurred_at
  ON public.billing_invoice_events (event_type, occurred_at);

-- -------------------------
-- 3) Finance Cost Fact Rows
-- -------------------------
CREATE TABLE IF NOT EXISTS public.finance_cost_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month DATE NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'cogs_sms',
      'cogs_ai',
      'cogs_stripe_fees',
      'cogs_hosting_variable',
      'opex_payroll',
      'opex_software',
      'opex_marketing',
      'opex_g_and_a',
      'opex_other'
    )
  ),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  note TEXT,
  source TEXT NOT NULL DEFAULT 'manual_admin',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT finance_cost_entries_month_first_day CHECK (
    date_trunc('month', month::timestamp)::date = month
  )
);

CREATE INDEX IF NOT EXISTS idx_finance_cost_entries_month
  ON public.finance_cost_entries (month);

CREATE INDEX IF NOT EXISTS idx_finance_cost_entries_category_month
  ON public.finance_cost_entries (category, month);

-- ----------------------------
-- 4) Cash Snapshot Fact Rows
-- ----------------------------
CREATE TABLE IF NOT EXISTS public.finance_cash_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  as_of_at TIMESTAMPTZ NOT NULL,
  cash_balance_cents BIGINT NOT NULL CHECK (cash_balance_cents >= 0),
  note TEXT,
  source TEXT NOT NULL DEFAULT 'manual_admin',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finance_cash_snapshots_as_of_at_desc
  ON public.finance_cash_snapshots (as_of_at DESC);

-- -----------------------
-- 5) KPI / Support Views
-- -----------------------

-- Current contracted MRR (active subscriptions + active plan prices).
CREATE OR REPLACE VIEW public.metrics_v_current_mrr AS
SELECT
  COALESCE(SUM(mpp.monthly_price_cents), 0)::bigint AS mrr_active_cents,
  COUNT(*)::bigint AS active_restaurant_count
FROM public.restaurants r
JOIN public.metrics_plan_prices mpp
  ON mpp.plan = r.subscription_plan
 AND mpp.is_active = TRUE
WHERE r.subscription_status = 'active';

-- Monthly cash-basis revenue from successful invoice payment events.
CREATE OR REPLACE VIEW public.metrics_v_monthly_revenue AS
SELECT
  date_trunc('month', bie.occurred_at)::date AS month,
  COALESCE(SUM(bie.amount_paid_cents), 0)::bigint AS revenue_cents
FROM public.billing_invoice_events bie
WHERE bie.event_type = 'invoice.payment_succeeded'
GROUP BY 1
ORDER BY 1;

-- Monthly cost buckets (COGS + OPEX).
CREATE OR REPLACE VIEW public.metrics_v_monthly_costs AS
SELECT
  fce.month,
  COALESCE(SUM(CASE WHEN fce.category LIKE 'cogs_%' THEN fce.amount_cents ELSE 0 END), 0)::bigint AS cogs_cents,
  COALESCE(SUM(CASE WHEN fce.category LIKE 'opex_%' THEN fce.amount_cents ELSE 0 END), 0)::bigint AS opex_cents,
  COALESCE(SUM(fce.amount_cents), 0)::bigint AS total_costs_cents
FROM public.finance_cost_entries fce
GROUP BY fce.month
ORDER BY fce.month;

-- Monthly net burn: (COGS + OPEX) - revenue.
CREATE OR REPLACE VIEW public.metrics_v_monthly_net_burn AS
WITH months AS (
  SELECT month FROM public.metrics_v_monthly_revenue
  UNION
  SELECT month FROM public.metrics_v_monthly_costs
)
SELECT
  m.month,
  COALESCE(r.revenue_cents, 0)::bigint AS revenue_cents,
  COALESCE(c.cogs_cents, 0)::bigint AS cogs_cents,
  COALESCE(c.opex_cents, 0)::bigint AS opex_cents,
  COALESCE(c.total_costs_cents, 0)::bigint AS total_costs_cents,
  (COALESCE(c.total_costs_cents, 0) - COALESCE(r.revenue_cents, 0))::bigint AS net_burn_cents
FROM months m
LEFT JOIN public.metrics_v_monthly_revenue r ON r.month = m.month
LEFT JOIN public.metrics_v_monthly_costs c ON c.month = m.month
ORDER BY m.month;

-- Monthly gross margin: (revenue - cogs) / revenue.
CREATE OR REPLACE VIEW public.metrics_v_monthly_gross_margin AS
WITH months AS (
  SELECT month FROM public.metrics_v_monthly_revenue
  UNION
  SELECT month FROM public.metrics_v_monthly_costs
)
SELECT
  m.month,
  COALESCE(r.revenue_cents, 0)::bigint AS revenue_cents,
  COALESCE(c.cogs_cents, 0)::bigint AS cogs_cents,
  CASE
    WHEN COALESCE(r.revenue_cents, 0) = 0 THEN NULL::numeric
    ELSE ROUND((((COALESCE(r.revenue_cents, 0) - COALESCE(c.cogs_cents, 0))::numeric / r.revenue_cents::numeric) * 100.0), 2)
  END AS gross_margin_pct
FROM months m
LEFT JOIN public.metrics_v_monthly_revenue r ON r.month = m.month
LEFT JOIN public.metrics_v_monthly_costs c ON c.month = m.month
ORDER BY m.month;

-- Monthly restaurant revenue with cohort anchoring (first paid month).
CREATE OR REPLACE VIEW public.metrics_v_cohort_revenue AS
WITH monthly_restaurant_revenue AS (
  SELECT
    bie.restaurant_id,
    date_trunc('month', bie.occurred_at)::date AS revenue_month,
    COALESCE(SUM(bie.amount_paid_cents), 0)::bigint AS monthly_revenue_cents
  FROM public.billing_invoice_events bie
  WHERE bie.event_type = 'invoice.payment_succeeded'
    AND bie.restaurant_id IS NOT NULL
  GROUP BY 1, 2
),
cohorts AS (
  SELECT
    mrr.restaurant_id,
    MIN(mrr.revenue_month) AS cohort_month
  FROM monthly_restaurant_revenue mrr
  GROUP BY mrr.restaurant_id
),
cohort_month_spine AS (
  SELECT
    c.restaurant_id,
    c.cohort_month,
    generate_series(
      c.cohort_month::timestamp,
      date_trunc('month', NOW()),
      interval '1 month'
    )::date AS revenue_month
  FROM cohorts c
)
SELECT
  cms.restaurant_id,
  cms.cohort_month,
  cms.revenue_month,
  (
    (EXTRACT(YEAR FROM age(cms.revenue_month, cms.cohort_month)) * 12)
    + EXTRACT(MONTH FROM age(cms.revenue_month, cms.cohort_month))
  )::int AS months_since_cohort,
  COALESCE(mrr.monthly_revenue_cents, 0)::bigint AS monthly_revenue_cents,
  (COALESCE(mrr.monthly_revenue_cents, 0) > 0) AS has_payment
FROM cohort_month_spine cms
LEFT JOIN monthly_restaurant_revenue mrr
  ON mrr.restaurant_id = cms.restaurant_id
 AND mrr.revenue_month = cms.revenue_month
ORDER BY cms.cohort_month, months_since_cohort, cms.restaurant_id;

-- Logo retention by cohort month and age.
CREATE OR REPLACE VIEW public.metrics_v_logo_retention AS
WITH cohort_sizes AS (
  SELECT
    c.cohort_month,
    COUNT(DISTINCT c.restaurant_id)::bigint AS cohort_size
  FROM (
    SELECT DISTINCT restaurant_id, cohort_month
    FROM public.metrics_v_cohort_revenue
  ) c
  GROUP BY c.cohort_month
),
cohort_ages AS (
  SELECT
    cs.cohort_month,
    generate_series(
      0,
      (
        (EXTRACT(YEAR FROM age(date_trunc('month', NOW())::date, cs.cohort_month)) * 12)
        + EXTRACT(MONTH FROM age(date_trunc('month', NOW())::date, cs.cohort_month))
      )::int
    )::int AS months_since_cohort
  FROM cohort_sizes cs
),
retained AS (
  SELECT
    cr.cohort_month,
    cr.months_since_cohort,
    COUNT(DISTINCT cr.restaurant_id)::bigint AS logos_retained
  FROM public.metrics_v_cohort_revenue cr
  WHERE cr.has_payment = TRUE
  GROUP BY cr.cohort_month, cr.months_since_cohort
)
SELECT
  ca.cohort_month,
  ca.months_since_cohort,
  COALESCE(r.logos_retained, 0)::bigint AS logos_retained,
  cs.cohort_size,
  CASE
    WHEN cs.cohort_size = 0 THEN NULL::numeric
    ELSE ROUND((COALESCE(r.logos_retained, 0)::numeric / cs.cohort_size::numeric) * 100.0, 2)
  END AS retention_pct
FROM cohort_ages ca
JOIN cohort_sizes cs ON cs.cohort_month = ca.cohort_month
LEFT JOIN retained r
  ON r.cohort_month = ca.cohort_month
 AND r.months_since_cohort = ca.months_since_cohort
ORDER BY ca.cohort_month, ca.months_since_cohort;

-- NDR by cohort month and age.
CREATE OR REPLACE VIEW public.metrics_v_ndr AS
WITH cohort_start AS (
  SELECT
    cr.cohort_month,
    COALESCE(SUM(cr.monthly_revenue_cents), 0)::bigint AS start_revenue_cents
  FROM public.metrics_v_cohort_revenue cr
  WHERE cr.months_since_cohort = 0
  GROUP BY cr.cohort_month
),
cohort_age_revenue AS (
  SELECT
    cr.cohort_month,
    cr.months_since_cohort,
    COALESCE(SUM(cr.monthly_revenue_cents), 0)::bigint AS cohort_revenue_cents
  FROM public.metrics_v_cohort_revenue cr
  GROUP BY cr.cohort_month, cr.months_since_cohort
)
SELECT
  car.cohort_month,
  car.months_since_cohort,
  cs.start_revenue_cents,
  car.cohort_revenue_cents,
  CASE
    WHEN cs.start_revenue_cents = 0 THEN NULL::numeric
    ELSE ROUND((car.cohort_revenue_cents::numeric / cs.start_revenue_cents::numeric) * 100.0, 2)
  END AS ndr_pct
FROM cohort_age_revenue car
JOIN cohort_start cs ON cs.cohort_month = car.cohort_month
ORDER BY car.cohort_month, car.months_since_cohort;

-- Current runway from latest cash snapshot + trailing 3 months avg positive burn.
CREATE OR REPLACE VIEW public.metrics_v_runway_current AS
WITH latest_cash AS (
  SELECT
    fcs.as_of_at,
    fcs.cash_balance_cents
  FROM public.finance_cash_snapshots fcs
  ORDER BY fcs.as_of_at DESC
  LIMIT 1
),
latest_three_positive_burn AS (
  SELECT
    mnb.month,
    mnb.net_burn_cents
  FROM public.metrics_v_monthly_net_burn mnb
  WHERE mnb.net_burn_cents > 0
  ORDER BY mnb.month DESC
  LIMIT 3
),
burn_avg AS (
  SELECT
    CASE
      WHEN COUNT(*) = 0 THEN NULL::numeric
      ELSE AVG(net_burn_cents::numeric)
    END AS trailing_3_month_avg_positive_net_burn_cents
  FROM latest_three_positive_burn
)
SELECT
  lc.as_of_at,
  lc.cash_balance_cents,
  ba.trailing_3_month_avg_positive_net_burn_cents,
  CASE
    WHEN ba.trailing_3_month_avg_positive_net_burn_cents IS NULL THEN NULL::numeric
    WHEN ba.trailing_3_month_avg_positive_net_burn_cents <= 0 THEN NULL::numeric
    ELSE ROUND((lc.cash_balance_cents::numeric / ba.trailing_3_month_avg_positive_net_burn_cents), 2)
  END AS runway_months
FROM latest_cash lc
CROSS JOIN burn_avg ba;

-- Data freshness summary for dashboard badges.
CREATE OR REPLACE VIEW public.metrics_v_data_freshness AS
SELECT
  (SELECT MAX(occurred_at) FROM public.billing_invoice_events) AS billing_last_event_at,
  (SELECT MAX(created_at) FROM public.finance_cost_entries) AS finance_last_cost_entry_at,
  (SELECT MAX(as_of_at) FROM public.finance_cash_snapshots) AS finance_last_cash_snapshot_at,
  NOW() AS generated_at;
