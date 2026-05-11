"use client";

import { useMemo, useState } from "react";
import { CheckCircle, Loader2, RotateCcw, Save } from "lucide-react";

type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

type DbOpenHours = Partial<Record<DayKey, { open: string; close: string }>>;

type FormDay = { open: string; close: string; closed: boolean };
type FormHours = Record<DayKey, FormDay>;

const DAY_LABELS: Array<{ key: DayKey; label: string }> = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

// Keep aligned with backend defaults (src/services/business-hours.js) and provider menu sync callbacks.
const DEFAULT_TIMES: Record<DayKey, { open: string; close: string }> = {
  mon: { open: "11:00", close: "20:00" },
  tue: { open: "11:00", close: "20:00" },
  wed: { open: "11:00", close: "20:00" },
  thu: { open: "11:00", close: "20:00" },
  fri: { open: "11:00", close: "20:00" },
  sat: { open: "11:00", close: "20:00" },
  sun: { open: "11:00", close: "19:00" },
};

const TIME_24H_RE = /^[0-2][0-9]:[0-5][0-9]$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeInitialOpenHours(value: unknown): FormHours {
  const initial = isPlainObject(value) ? (value as Record<string, unknown>) : {};

  const out = {} as FormHours;
  for (const { key } of DAY_LABELS) {
    const maybeDay = initial[key];
    const maybeHours = isPlainObject(maybeDay) ? (maybeDay as Record<string, unknown>) : null;
    const open = String(maybeHours?.open ?? "").trim();
    const close = String(maybeHours?.close ?? "").trim();
    const hasValidTimes = TIME_24H_RE.test(open) && TIME_24H_RE.test(close);
    const isClosedSentinel = hasValidTimes && open === close;

    out[key] = {
      open: hasValidTimes && !isClosedSentinel ? open : DEFAULT_TIMES[key].open,
      close: hasValidTimes && !isClosedSentinel ? close : DEFAULT_TIMES[key].close,
      closed: !hasValidTimes || isClosedSentinel, // missing/invalid/sentinel day entries are treated as closed
    };
  }

  return out;
}

export default function BusinessHoursEditor({
  restaurantId,
  timezone,
  initialOpenHours,
}: {
  restaurantId: string;
  timezone: string | null | undefined;
  initialOpenHours: unknown;
}) {
  const initialForm = useMemo(() => normalizeInitialOpenHours(initialOpenHours), [initialOpenHours]);
  const [hours, setHours] = useState<FormHours>(initialForm);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateDay = (day: DayKey, patch: Partial<FormDay>) => {
    setHours((prev) => ({
      ...prev,
      [day]: {
        ...prev[day],
        ...patch,
      },
    }));
  };

  const buildDbPayload = (): DbOpenHours => {
    const out: DbOpenHours = {};
    for (const { key } of DAY_LABELS) {
      const day = hours[key];
      if (day.closed) continue;
      out[key] = { open: day.open, close: day.close };
    }
    return out;
  };

  const validate = (): string | null => {
    for (const { key, label } of DAY_LABELS) {
      const day = hours[key];
      if (day.closed) continue;
      if (!TIME_24H_RE.test(day.open) || !TIME_24H_RE.test(day.close)) {
        return `Invalid time for ${label}.`;
      }
    }
    return null;
  };

  const handleSave = async () => {
    setError(null);
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setSaved(false);

    try {
      const res = await fetch(`/api/admin/restaurants/${restaurantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          open_hours: buildDbPayload(),
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Failed to update business hours.");
        return;
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      console.error(e);
      setError("Failed to update business hours.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setError(null);
    setHours(initialForm);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-muted">
        Used for off-hours handling. Days without hours are treated as closed.
        {timezone ? ` Timezone: ${timezone}` : null}
      </p>

      <div className="space-y-3">
        {DAY_LABELS.map(({ key, label }) => (
          <div key={key} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <div className="w-28 text-sm text-text-primary font-medium">{label}</div>

            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={!hours[key].closed}
                onChange={(e) => updateDay(key, { closed: !e.target.checked })}
                className="rounded border-border bg-surface text-primary focus:ring-primary"
              />
              <span className="text-sm text-text-muted">Open</span>
            </label>

            {!hours[key].closed ? (
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={hours[key].open}
                  onChange={(e) => updateDay(key, { open: e.target.value })}
                  className="input-field w-32"
                />
                <span className="text-text-muted text-sm">to</span>
                <input
                  type="time"
                  value={hours[key].close}
                  onChange={(e) => updateDay(key, { close: e.target.value })}
                  className="input-field w-32"
                />
              </div>
            ) : (
              <span className="text-sm text-text-muted">Closed</span>
            )}
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-error">{error}</p>}

      <div className="flex flex-wrap gap-2 pt-2">
        <button
          type="button"
          onClick={handleReset}
          disabled={saving}
          className="btn btn-secondary"
        >
          <RotateCcw className="w-4 h-4 mr-2" />
          Reset
        </button>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="btn btn-primary"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : saved ? (
            <CheckCircle className="w-4 h-4 mr-2" />
          ) : (
            <Save className="w-4 h-4 mr-2" />
          )}
          {saving ? "Saving..." : saved ? "Saved!" : "Save Hours"}
        </button>
      </div>
    </div>
  );
}
