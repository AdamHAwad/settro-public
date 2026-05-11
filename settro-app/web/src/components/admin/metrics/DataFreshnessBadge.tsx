"use client";

interface FreshnessPayload {
  billing_last_event_at: string | null;
  finance_last_cost_entry_at: string | null;
  finance_last_cash_snapshot_at: string | null;
  generated_at: string;
  billing_stale: boolean;
  cost_entries_stale: boolean;
  cash_snapshot_stale: boolean;
  stale: boolean;
}

function formatDateTime(value: string | null): string {
  if (!value) {
    return "Never";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Invalid";
  }
  return date.toLocaleString();
}

function freshnessBadgeClass(stale: boolean): string {
  return stale ? "badge badge-warning" : "badge badge-success";
}

interface DataFreshnessBadgeProps {
  freshness: FreshnessPayload;
}

export default function DataFreshnessBadge({
  freshness,
}: DataFreshnessBadgeProps) {
  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold text-text-primary">Data Freshness</h2>
        <span className={freshnessBadgeClass(freshness.stale)}>
          {freshness.stale ? "Stale" : "Fresh"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
        <div className="rounded-xl border border-border p-3 bg-surface-light/40">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">Billing Events</span>
            <span className={freshnessBadgeClass(freshness.billing_stale)}>
              {freshness.billing_stale ? "Stale" : "Fresh"}
            </span>
          </div>
          <p className="mt-2 text-text-primary break-words">
            {formatDateTime(freshness.billing_last_event_at)}
          </p>
        </div>

        <div className="rounded-xl border border-border p-3 bg-surface-light/40">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">Cost Entries</span>
            <span className={freshnessBadgeClass(freshness.cost_entries_stale)}>
              {freshness.cost_entries_stale ? "Stale" : "Fresh"}
            </span>
          </div>
          <p className="mt-2 text-text-primary break-words">
            {formatDateTime(freshness.finance_last_cost_entry_at)}
          </p>
        </div>

        <div className="rounded-xl border border-border p-3 bg-surface-light/40">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">Cash Snapshot</span>
            <span className={freshnessBadgeClass(freshness.cash_snapshot_stale)}>
              {freshness.cash_snapshot_stale ? "Stale" : "Fresh"}
            </span>
          </div>
          <p className="mt-2 text-text-primary break-words">
            {formatDateTime(freshness.finance_last_cash_snapshot_at)}
          </p>
        </div>
      </div>

      <p className="text-xs text-text-muted">
        Generated at: {formatDateTime(freshness.generated_at)}
      </p>
    </div>
  );
}
