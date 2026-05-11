# Settro Metrics Contract

Version: `v1`
Owner: `Founding team (finance + product + engineering)`
Last updated: `2026-02-18`

## Scope

This contract defines the canonical B2B SaaS metrics for Settro's admin metrics stack.

## KPI Definitions (v1)

### 1) Revenue (cash basis, monthly)

- Metric key: `revenue_monthly_cash_cents`
- Formula: sum of `amount_paid_cents` from `billing_invoice_events` where `event_type = 'invoice.payment_succeeded'`, grouped by month of `occurred_at` (UTC).
- Grain: monthly.
- Source tables: `billing_invoice_events`.
- Filters: successful invoice payment events only.
- Owner: finance + engineering.
- Failure modes:
  - missing webhook events
  - duplicate ingestion if idempotency breaks
  - incorrect event-type mapping

### 2) Net Burn (monthly)

- Metric key: `net_burn_monthly_cents`
- Formula: `(total COGS + total OPEX) - revenue`.
- Grain: monthly.
- Source tables: `finance_cost_entries`, `billing_invoice_events`.
- Filters:
  - COGS rows where `category LIKE 'cogs_%'`
  - OPEX rows where `category LIKE 'opex_%'`
  - revenue from successful invoice payments.
- Owner: finance + engineering.
- Failure modes:
  - delayed/manual finance entry lag
  - category misclassification between COGS and OPEX

### 3) Runway (months)

- Metric key: `runway_months_current`
- Formula: `latest_cash_balance_cents / trailing_3_month_avg_positive_net_burn_cents`.
- Grain: point-in-time snapshot.
- Source tables: `finance_cash_snapshots`, `metrics_v_monthly_net_burn`.
- Filters:
  - trailing 3 months, positive net burn only.
  - when average burn <= 0, runway is `null`.
- Owner: finance + engineering.
- Failure modes:
  - stale cash snapshot
  - not enough months of burn history

### 4) Gross Margin (monthly)

- Metric key: `gross_margin_monthly_pct`
- Formula: `(revenue - COGS) / revenue`.
- Grain: monthly.
- Source tables: `billing_invoice_events`, `finance_cost_entries`.
- Filters:
  - revenue from successful invoice payments only
  - COGS rows only (`category LIKE 'cogs_%'`).
- Owner: finance + engineering.
- Failure modes:
  - COGS under-reporting
  - zero revenue month gives `null` margin

### 5) Net Dollar Retention (NDR)

- Metric key: `ndr_pct`
- Formula: `cohort_revenue_at_month_(M+N) / cohort_revenue_at_month_M`, cohort pinned to first paid month.
- Grain: cohort month x cohort age (months).
- Source tables: `billing_invoice_events`, `metrics_v_cohort_revenue`.
- Filters: successful invoice payments only.
- Owner: product + finance + engineering.
- Failure modes:
  - incorrect cohort assignment
  - restaurants with missing `restaurant_id` attribution

### 6) Logo Retention (supporting chart)

- Metric key: `logo_retention_pct`
- Formula: paying logos active in month `(M+N)` / paying logos in cohort month `M`.
- Grain: cohort month x cohort age (months).
- Source tables: `metrics_v_cohort_revenue`.
- Filters: active means monthly cohort revenue > 0.
- Owner: product + engineering.
- Failure modes:
  - sparse cohorts
  - partial backfill windows

### 7) MRR (supporting card, contracted not cash)

- Metric key: `mrr_active_cents`
- Formula: sum of active plan monthly prices for restaurants where `subscription_status = 'active'` and plan price row is active.
- Grain: current snapshot.
- Source tables: `restaurants`, `metrics_plan_prices`.
- Filters: active subscription status only.
- Owner: finance + engineering.
- Failure modes:
  - stale plan-price table
  - legacy plan mapping mistakes

## Canonical Sources

- Billing events: `billing_invoice_events`
- Finance facts: `finance_cost_entries`, `finance_cash_snapshots`
- KPI views:
  - `metrics_v_current_mrr`
  - `metrics_v_monthly_revenue`
  - `metrics_v_monthly_costs`
  - `metrics_v_monthly_net_burn`
  - `metrics_v_monthly_gross_margin`
  - `metrics_v_cohort_revenue`
  - `metrics_v_logo_retention`
  - `metrics_v_ndr`
  - `metrics_v_runway_current`
  - `metrics_v_data_freshness`

## Change Management

Rules:

1. Any formula/filter/source change must increment the metrics version and append a changelog entry below.
2. Prior definitions remain in this document for historical comparison.
3. No silent metric redefinition in code or dashboards.

## Changelog

- `v1` (`2026-02-18`):
  - initial contract for Revenue, Net Burn, Runway, Gross Margin, NDR, Logo Retention, and supporting MRR
  - cash-basis revenue locked to successful Stripe invoice payment events
