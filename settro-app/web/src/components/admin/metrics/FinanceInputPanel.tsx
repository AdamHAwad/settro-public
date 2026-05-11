"use client";

import { useMemo, useState } from "react";
import { AppSelect } from "@/components/ui/app-select";

const COST_CATEGORIES = [
  { value: "cogs_sms", label: "COGS - SMS" },
  { value: "cogs_ai", label: "COGS - AI" },
  { value: "cogs_stripe_fees", label: "COGS - Stripe Fees" },
  { value: "cogs_hosting_variable", label: "COGS - Variable Hosting" },
  { value: "opex_payroll", label: "OPEX - Payroll" },
  { value: "opex_software", label: "OPEX - Software" },
  { value: "opex_marketing", label: "OPEX - Marketing" },
  { value: "opex_g_and_a", label: "OPEX - G&A" },
  { value: "opex_other", label: "OPEX - Other" },
] as const;

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function currentDateTimeLocalValue(): string {
  const now = new Date();
  const adjusted = new Date(now.getTime() - now.getTimezoneOffset() * 60 * 1000);
  return adjusted.toISOString().slice(0, 16);
}

interface FinanceInputPanelProps {
  onSaved?: () => void;
}

export default function FinanceInputPanel({ onSaved }: FinanceInputPanelProps) {
  const [costMonth, setCostMonth] = useState(currentMonthValue());
  const [costCategory, setCostCategory] = useState<string>(COST_CATEGORIES[0].value);
  const [costAmountUsd, setCostAmountUsd] = useState("");
  const [costNote, setCostNote] = useState("");
  const [costLoading, setCostLoading] = useState(false);

  const [cashAsOf, setCashAsOf] = useState(currentDateTimeLocalValue());
  const [cashBalanceUsd, setCashBalanceUsd] = useState("");
  const [cashNote, setCashNote] = useState("");
  const [cashLoading, setCashLoading] = useState(false);

  const [message, setMessage] = useState<{ type: "success" | "error"; value: string } | null>(null);

  const selectedCategory = useMemo(
    () => COST_CATEGORIES.find((item) => item.value === costCategory),
    [costCategory]
  );

  async function submitCostEntry(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    const parsedAmount = Number(costAmountUsd);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setMessage({ type: "error", value: "Cost amount must be a positive number" });
      return;
    }

    setCostLoading(true);

    try {
      const response = await fetch("/api/admin/metrics/finance/cost-entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: costMonth,
          category: costCategory,
          amount_cents: Math.round(parsedAmount * 100),
          note: costNote || null,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setMessage({
          type: "error",
          value: payload.error || "Failed to save cost entry",
        });
        return;
      }

      setMessage({
        type: "success",
        value: `Saved cost entry: ${selectedCategory?.label || costCategory}`,
      });
      setCostAmountUsd("");
      setCostNote("");
      onSaved?.();
    } catch {
      setMessage({ type: "error", value: "Failed to save cost entry" });
    } finally {
      setCostLoading(false);
    }
  }

  async function submitCashSnapshot(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    const parsedAmount = Number(cashBalanceUsd);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setMessage({ type: "error", value: "Cash balance must be zero or more" });
      return;
    }

    const asOfAt = new Date(cashAsOf);
    if (Number.isNaN(asOfAt.getTime())) {
      setMessage({ type: "error", value: "as_of timestamp is invalid" });
      return;
    }

    setCashLoading(true);

    try {
      const response = await fetch("/api/admin/metrics/finance/cash-snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          as_of_at: asOfAt.toISOString(),
          cash_balance_cents: Math.round(parsedAmount * 100),
          note: cashNote || null,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setMessage({
          type: "error",
          value: payload.error || "Failed to save cash snapshot",
        });
        return;
      }

      setMessage({ type: "success", value: "Saved cash snapshot" });
      setCashBalanceUsd("");
      setCashNote("");
      onSaved?.();
    } catch {
      setMessage({ type: "error", value: "Failed to save cash snapshot" });
    } finally {
      setCashLoading(false);
    }
  }

  return (
    <div className="card space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-text-primary">Finance Inputs</h3>
        <p className="text-sm text-text-muted mt-1">
          Append-only monthly cost entries and point-in-time cash snapshots.
        </p>
      </div>

      {message && (
        <div
          className={`rounded-lg border px-3 py-2 text-sm ${
            message.type === "success"
              ? "border-success/30 bg-success/10 text-success"
              : "border-error/30 bg-error/10 text-error"
          }`}
        >
          {message.value}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <form className="space-y-3 border border-border rounded-xl p-4" onSubmit={submitCostEntry}>
          <h4 className="text-sm font-semibold text-text-primary">Add Monthly Cost Entry</h4>

          <label className="block text-sm text-text-muted">
            Month
            <input
              type="month"
              className="input mt-1 w-full"
              value={costMonth}
              onChange={(e) => setCostMonth(e.target.value)}
              required
            />
          </label>

          <label className="block text-sm text-text-muted">
            Category
            <AppSelect
              value={costCategory}
              onValueChange={setCostCategory}
              triggerClassName="mt-1 w-full"
              required
              options={COST_CATEGORIES.map((category) => ({
                value: category.value,
                label: category.label,
              }))}
            />
          </label>

          <label className="block text-sm text-text-muted">
            Amount (USD)
            <input
              type="number"
              className="input mt-1 w-full"
              min="0"
              step="0.01"
              value={costAmountUsd}
              onChange={(e) => setCostAmountUsd(e.target.value)}
              required
            />
          </label>

          <label className="block text-sm text-text-muted">
            Note
            <input
              type="text"
              className="input mt-1 w-full"
              value={costNote}
              onChange={(e) => setCostNote(e.target.value)}
              placeholder="Optional"
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={costLoading}>
            {costLoading ? "Saving..." : "Save Cost Entry"}
          </button>
        </form>

        <form className="space-y-3 border border-border rounded-xl p-4" onSubmit={submitCashSnapshot}>
          <h4 className="text-sm font-semibold text-text-primary">Add Cash Snapshot</h4>

          <label className="block text-sm text-text-muted">
            As Of
            <input
              type="datetime-local"
              className="input mt-1 w-full"
              value={cashAsOf}
              onChange={(e) => setCashAsOf(e.target.value)}
              required
            />
          </label>

          <label className="block text-sm text-text-muted">
            Cash Balance (USD)
            <input
              type="number"
              className="input mt-1 w-full"
              min="0"
              step="0.01"
              value={cashBalanceUsd}
              onChange={(e) => setCashBalanceUsd(e.target.value)}
              required
            />
          </label>

          <label className="block text-sm text-text-muted">
            Note
            <input
              type="text"
              className="input mt-1 w-full"
              value={cashNote}
              onChange={(e) => setCashNote(e.target.value)}
              placeholder="Optional"
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={cashLoading}>
            {cashLoading ? "Saving..." : "Save Cash Snapshot"}
          </button>
        </form>
      </div>
    </div>
  );
}
