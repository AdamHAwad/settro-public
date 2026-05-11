"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Beaker, CheckCircle2, Loader2, PlayCircle } from "lucide-react";

interface SandboxPreview {
  mode: string;
  generated_at: string;
  ready_to_submit: boolean;
  blockers: string[];
  missing_fields: string[];
  checks: Record<string, unknown>;
  website_url: string | null;
  campaign_payload: Record<string, unknown> | null;
  campaign_payloads?: Record<string, Record<string, unknown>>;
  compliance_snapshot?: Record<string, unknown> | null;
  field_preview?: Record<string, unknown>;
  payload_validation_errors?: string[];
  twilio_refs: Record<string, unknown>;
  domain?: {
    auto_purchase_domain: boolean;
    proposed_domain: string | null;
    proposed_domain_price_usd: number | null;
    domain_purchase_status: string | null;
    custom_domain: string | null;
    vercel_domain_verified: boolean;
    effective_sandbox_website: string | null;
    effective_live_website: string | null;
  };
  notes: string[];
}

interface SandboxResponse {
  ok: boolean;
  sandbox_enabled: boolean;
  compliance_v2_enabled?: boolean;
  auto_submit_enabled: boolean;
  preview: SandboxPreview | null;
  saved_preview?: SandboxPreview | null;
  simulation_saved?: boolean;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function formatStageTitle(stageKey: string) {
  return stageKey
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function stringifyFieldValue(value: unknown) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value || "—";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function flattenFieldRows(value: unknown, prefix = ""): Array<{ field: string; value: string }> {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return [{ field: prefix || "(value)", value: "[]" }];
    }
    return value.flatMap((entry, index) => flattenFieldRows(entry, `${prefix}[${index}]`));
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) {
      return [{ field: prefix || "(value)", value: "{}" }];
    }
    return entries.flatMap(([key, entry]) => flattenFieldRows(entry, prefix ? `${prefix}.${key}` : key));
  }

  return [{ field: prefix || "(value)", value: stringifyFieldValue(value) }];
}

const STAGE_DESCRIPTIONS: Record<string, string> = {
  trust_hub_customer_profile: "Customer profile + business/representative end-user records and evaluation inputs.",
  trust_hub_a2p_profile: "A2P trust product creation, assignments, and evaluation inputs.",
  brand_registration: "BrandRegistration request fields.",
  campaign_registration: "Usa2p campaign creation fields including deterministic campaign payload.",
};

export default function A2PSandboxPanel({ restaurantId }: { restaurantId: string }) {
  const [data, setData] = useState<SandboxResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurantId}/agency/sandbox`, {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Failed to load sandbox mode");
      }
      setData(payload as SandboxResponse);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load sandbox mode");
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runSimulation = async () => {
    setRunning(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurantId}/agency/sandbox`, {
        method: "POST",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Failed to run sandbox simulation");
      }
      setData(payload as SandboxResponse);
      setMessage("Sandbox simulation completed. No Twilio submission was performed.");
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : "Failed to run sandbox simulation");
    } finally {
      setRunning(false);
    }
  };

  const preview = data?.preview || null;
  const savedPreview = useMemo(() => data?.saved_preview || null, [data]);
  const campaignPayloads = useMemo(() => {
    if (!preview) return {};
    const map = preview.campaign_payloads || {};
    if (Object.keys(map).length > 0) return map;
    return preview.campaign_payload ? { transactional: preview.campaign_payload } : {};
  }, [preview]);
  const mismatchWarnings = useMemo(() => {
    if (!preview) return [];
    const warnings: string[] = [];
    const snapshot = (preview.compliance_snapshot || {}) as Record<string, unknown>;
    const snapshotMessaging = (snapshot["messaging"] || {}) as Record<string, unknown>;
    const snapshotKeywords = snapshotMessaging["opt_out_keywords"] as string[] | undefined;
    const expectedWebsite = preview.domain?.effective_sandbox_website || preview.website_url || null;

    for (const [intent, payload] of Object.entries(campaignPayloads)) {
      const website = String(payload.website || "");
      if (expectedWebsite && website && website !== expectedWebsite) {
        warnings.push(`${intent}: payload website does not match effective sandbox website.`);
      }
      const payloadKeywords = Array.isArray(payload.opt_out_keywords)
        ? payload.opt_out_keywords.map((value) => String(value).toUpperCase())
        : [];
      if (Array.isArray(snapshotKeywords) && snapshotKeywords.length > 0) {
        const missingKeywords = snapshotKeywords.filter((keyword) => !payloadKeywords.includes(String(keyword).toUpperCase()));
        if (missingKeywords.length > 0) {
          warnings.push(`${intent}: payload opt-out keywords missing snapshot keywords (${missingKeywords.join(", ")}).`);
        }
      }
    }

    return warnings;
  }, [campaignPayloads, preview]);

  if (!loading && data && !data.sandbox_enabled) {
    return null;
  }

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary flex items-center gap-2">
            <Beaker className="w-4 h-4" />
            A2P Sandbox Mode
          </h2>
          <p className="text-sm text-text-muted">
            Safe dry-run for auto-fill and auto-submit logic. This mode is active only while <code>AGENCY_AUTO_SUBMIT_ENABLED=false</code>.
          </p>
        </div>
        <span className="badge badge-warning">Sandbox Active</span>
      </div>

      {loading ? (
        <div className="text-sm text-text-muted flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading sandbox state...
        </div>
      ) : null}

      {error ? (
        <div className="alert alert-error text-sm">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div className="alert alert-success text-sm">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      ) : null}

      {preview ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Ready to Submit</p>
              <p className="text-sm font-medium">{preview.ready_to_submit ? "Yes" : "No"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Blockers</p>
              <p className="text-sm font-medium">{preview.blockers.length}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Missing Required Fields</p>
              <p className="text-sm font-medium">{preview.missing_fields.length}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Payload Validation</p>
              <p className="text-sm font-medium">{preview.payload_validation_errors?.length || 0} issues</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Saved Sandbox Preview</p>
              <p className="text-sm font-medium">{formatDate(savedPreview?.generated_at || preview.generated_at)}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Proposed Domain</p>
              <p className="text-sm font-medium break-all">{preview.domain?.proposed_domain || "—"}</p>
              <p className="text-xs text-text-muted">
                {preview.domain?.proposed_domain_price_usd != null
                  ? `$${Number(preview.domain.proposed_domain_price_usd).toFixed(2)}`
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-text-muted">Owned Domain</p>
              <p className="text-sm font-medium break-all">{preview.domain?.custom_domain || "—"}</p>
              <p className="text-xs text-text-muted">
                verified {preview.domain?.vercel_domain_verified ? "yes" : "no"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={running}
              onClick={runSimulation}
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              Run Sandbox Simulation
            </button>
            <span className="text-xs text-text-muted">
              Runs deterministic preflight checks and payload generation without creating/submitting Twilio A2P resources.
            </span>
          </div>

          {preview.blockers.length > 0 ? (
            <div className="rounded-lg border border-warning/40 bg-warning/5 p-3">
              <p className="text-sm font-medium text-text-primary">Current Blockers</p>
              <ul className="mt-2 text-xs text-text-muted space-y-1">
                {preview.blockers.map((blocker) => (
                  <li key={blocker}>- {blocker}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-lg border border-success/40 bg-success/5 p-3">
              <p className="text-sm text-text-primary font-medium">
                Sandbox preflight is clean. This restaurant is ready for real submission once auto-submit is enabled.
              </p>
            </div>
          )}

          {(preview.payload_validation_errors?.length || 0) > 0 ? (
            <div className="rounded-lg border border-error/40 bg-error/5 p-3">
              <p className="text-sm font-medium text-text-primary">Payload Validation Errors</p>
              <ul className="mt-2 text-xs text-text-muted space-y-1">
                {(preview.payload_validation_errors || []).map((issue) => (
                  <li key={issue}>- {issue}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {mismatchWarnings.length > 0 ? (
            <div className="rounded-lg border border-warning/40 bg-warning/5 p-3">
              <p className="text-sm font-medium text-text-primary">Compliance Mismatch Warnings</p>
              <ul className="mt-2 text-xs text-text-muted space-y-1">
                {mismatchWarnings.map((warning) => (
                  <li key={warning}>- {warning}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="rounded-lg border border-border p-3 space-y-2">
            <p className="text-sm font-medium text-text-primary">Campaign payload preview (deterministic, per intent)</p>
            <div className="space-y-2">
              {Object.entries(campaignPayloads).map(([intent, payload]) => (
                <div key={intent} className="rounded border border-border/80 p-2">
                  <p className="text-xs font-semibold uppercase text-text-muted mb-1">{intent}</p>
                  <pre className="text-[11px] overflow-auto rounded bg-surface-light p-3">
                    {JSON.stringify(payload || {}, null, 2)}
                  </pre>
                </div>
              ))}
              {Object.keys(campaignPayloads).length === 0 ? (
                <pre className="text-[11px] overflow-auto rounded bg-surface-light p-3">
                  {JSON.stringify(preview.campaign_payload || {}, null, 2)}
                </pre>
              ) : null}
            </div>
          </div>

          <div className="rounded-lg border border-border p-3 space-y-2">
            <p className="text-sm font-medium text-text-primary">Effective website URL resolution</p>
            <div className="text-xs text-text-muted space-y-1">
              <p>Sandbox URL: <span className="font-mono text-text-primary">{preview.domain?.effective_sandbox_website || "—"}</span></p>
              <p>Live submit URL: <span className="font-mono text-text-primary">{preview.domain?.effective_live_website || "—"}</span></p>
              <p>Domain status: <span className="font-mono text-text-primary">{preview.domain?.domain_purchase_status || "—"}</span></p>
            </div>
          </div>

          <div className="space-y-2">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">A2P Field-by-Field Preview</h3>
              <p className="text-xs text-text-muted">
                Exact field values this workflow would submit for each A2P stage while sandbox mode is active.
              </p>
            </div>
            <div className="space-y-2">
              {Object.entries(preview.field_preview || {}).map(([stageKey, stageValue]) => {
                const rows = flattenFieldRows(stageValue);
                return (
                  <div key={stageKey} className="rounded-lg border border-border p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-text-primary">{formatStageTitle(stageKey)}</p>
                      <span className="text-[11px] text-text-muted">{rows.length} fields</span>
                    </div>
                    <p className="text-xs text-text-muted">
                      {STAGE_DESCRIPTIONS[stageKey] || "Stage-specific field payload preview."}
                    </p>
                    <div className="max-h-72 overflow-auto rounded border border-border">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-surface-light">
                          <tr>
                            <th className="text-left px-3 py-2 font-medium text-text-muted">Field</th>
                            <th className="text-left px-3 py-2 font-medium text-text-muted">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row, index) => (
                            <tr key={`${stageKey}-${row.field}-${index}`} className="border-t border-border/60">
                              <td className="px-3 py-2 align-top font-mono text-[11px] text-text-primary">{row.field}</td>
                              <td className="px-3 py-2 align-top font-mono text-[11px] text-text-muted whitespace-pre-wrap break-all">
                                {row.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
              {Object.keys(preview.field_preview || {}).length === 0 ? (
                <div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs text-text-muted space-y-2">
                  <p>No stage field preview was returned by the agency service for this restaurant.</p>
                  <p>This usually means the running `@settro/agency` deployment is older than the field-preview update.</p>
                  <pre className="text-[11px] overflow-auto rounded bg-surface-light p-3">{JSON.stringify(preview, null, 2)}</pre>
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
