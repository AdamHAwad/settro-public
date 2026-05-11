"use client";

import { useState, useEffect } from "react";
import { Shield, Smartphone, Key, AlertTriangle, Check, Copy, RefreshCw } from "lucide-react";

interface TwoFAStatus {
  enabled: boolean;
  enabledAt: string | null;
  lastUsedAt: string | null;
}

interface SetupData {
  qrCodeDataUrl: string;
  secret: string;
  backupCodes: string[];
}

export default function AdminSecurityPage() {
  const [status, setStatus] = useState<TwoFAStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupData, setSetupData] = useState<SetupData | null>(null);
  const [setupStep, setSetupStep] = useState<"idle" | "setup" | "verify" | "backup">("idle");
  const [verifyCode, setVerifyCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisableConfirm, setShowDisableConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [copiedBackupCodes, setCopiedBackupCodes] = useState(false);

  useEffect(() => {
    fetchStatus();
  }, []);

  const fetchStatus = async () => {
    try {
      const response = await fetch("/api/admin/2fa/status");
      if (response.ok) {
        const data = await response.json();
        setStatus(data);
      }
    } catch (err) {
      console.error("Failed to fetch 2FA status:", err);
    } finally {
      setLoading(false);
    }
  };

  const startSetup = async () => {
    setError(null);
    setActionLoading(true);
    try {
      const response = await fetch("/api/admin/2fa/setup", {
        method: "POST",
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to start 2FA setup");
        return;
      }

      setSetupData(data);
      setSetupStep("setup");
    } catch {
      setError("An unexpected error occurred");
    } finally {
      setActionLoading(false);
    }
  };

  const verifyAndEnable = async () => {
    setError(null);
    setActionLoading(true);
    try {
      const response = await fetch("/api/admin/2fa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: verifyCode }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to verify code");
        return;
      }

      setSetupStep("backup");
    } catch {
      setError("An unexpected error occurred");
    } finally {
      setActionLoading(false);
    }
  };

  const completeSetup = () => {
    setSetupStep("idle");
    setSetupData(null);
    setVerifyCode("");
    setSuccessMessage("Two-factor authentication has been enabled successfully!");
    fetchStatus();
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  const disable2FA = async () => {
    setError(null);
    setActionLoading(true);
    try {
      const response = await fetch("/api/admin/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: disablePassword }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to disable 2FA");
        return;
      }

      setShowDisableConfirm(false);
      setDisablePassword("");
      setSuccessMessage("Two-factor authentication has been disabled.");
      fetchStatus();
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch {
      setError("An unexpected error occurred");
    } finally {
      setActionLoading(false);
    }
  };

  const copyBackupCodes = () => {
    if (setupData?.backupCodes) {
      navigator.clipboard.writeText(setupData.backupCodes.join("\n"));
      setCopiedBackupCodes(true);
      setTimeout(() => setCopiedBackupCodes(false), 2000);
    }
  };

  const cancelSetup = () => {
    setSetupStep("idle");
    setSetupData(null);
    setVerifyCode("");
    setError(null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <RefreshCw className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Security Settings</h1>
        <p className="text-text-secondary mt-1">
          Manage two-factor authentication and other security settings
        </p>
      </div>

      {successMessage && (
        <div className="bg-success/10 border border-success/20 rounded-xl p-4 flex items-center gap-3">
          <Check className="w-5 h-5 text-success flex-shrink-0" />
          <p className="text-sm text-success">{successMessage}</p>
        </div>
      )}

      {error && (
        <div className="bg-error/10 border border-error/20 rounded-xl p-4 flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-error flex-shrink-0" />
          <p className="text-sm text-error">{error}</p>
        </div>
      )}

      {/* 2FA Status Card */}
      <div className="card">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className={`p-3 rounded-xl ${status?.enabled ? "bg-success/10" : "bg-warning/10"}`}>
              <Shield className={`w-6 h-6 ${status?.enabled ? "text-success" : "text-warning"}`} />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-text-primary">
                Two-Factor Authentication
              </h3>
              <p className="text-text-secondary text-sm mt-1">
                Add an extra layer of security to your admin account using an authenticator app
              </p>
              {status?.enabled && (
                <div className="mt-3 space-y-1">
                  <p className="text-xs text-text-muted">
                    Enabled: {status.enabledAt ? new Date(status.enabledAt).toLocaleString() : "Unknown"}
                  </p>
                  {status.lastUsedAt && (
                    <p className="text-xs text-text-muted">
                      Last used: {new Date(status.lastUsedAt).toLocaleString()}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
          <span className={`badge ${status?.enabled ? "badge-success" : "badge-warning"}`}>
            {status?.enabled ? "Enabled" : "Disabled"}
          </span>
        </div>

        {setupStep === "idle" && (
          <div className="mt-6 pt-6 border-t border-border">
            {status?.enabled ? (
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-secondary">
                  Your account is protected with two-factor authentication.
                </p>
                <button
                  onClick={() => setShowDisableConfirm(true)}
                  className="btn btn-secondary text-error"
                >
                  Disable 2FA
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-secondary">
                  Enable 2FA to protect your admin account from unauthorized access.
                </p>
                <button
                  onClick={startSetup}
                  disabled={actionLoading}
                  className="btn btn-primary"
                >
                  {actionLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    "Enable 2FA"
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Setup Step 1: Scan QR Code */}
        {setupStep === "setup" && setupData && (
          <div className="mt-6 pt-6 border-t border-border space-y-6">
            <div className="flex items-start gap-4">
              <div className="p-2 rounded-lg bg-primary/10">
                <Smartphone className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1">
                <h4 className="font-medium text-text-primary">
                  Step 1: Scan QR Code
                </h4>
                <p className="text-sm text-text-secondary mt-1">
                  Open your authenticator app (Google Authenticator, Authy, etc.) and scan this QR code:
                </p>
              </div>
            </div>

            <div className="flex justify-center">
              <div className="bg-white p-4 rounded-xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={setupData.qrCodeDataUrl}
                  alt="2FA QR Code"
                  className="w-48 h-48"
                />
              </div>
            </div>

            <div className="text-center">
              <p className="text-xs text-text-muted mb-2">
                Can&apos;t scan? Enter this code manually:
              </p>
              <code className="px-4 py-2 bg-surface-light rounded-lg text-sm font-mono text-text-primary break-all">
                {setupData.secret}
              </code>
            </div>

            <div className="flex items-start gap-4">
              <div className="p-2 rounded-lg bg-primary/10">
                <Key className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1">
                <h4 className="font-medium text-text-primary">
                  Step 2: Enter Verification Code
                </h4>
                <p className="text-sm text-text-secondary mt-1">
                  Enter the 6-digit code from your authenticator app to verify setup:
                </p>
                <div className="mt-3 flex gap-3">
                  <input
                    type="text"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="input text-center text-xl tracking-widest w-40"
                    maxLength={6}
                  />
                  <button
                    onClick={verifyAndEnable}
                    disabled={verifyCode.length !== 6 || actionLoading}
                    className="btn btn-primary"
                  >
                    {actionLoading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      "Verify & Enable"
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button onClick={cancelSetup} className="btn btn-secondary">
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Setup Step 2: Show Backup Codes */}
        {setupStep === "backup" && setupData && (
          <div className="mt-6 pt-6 border-t border-border space-y-6">
            <div className="bg-warning/10 border border-warning/20 rounded-xl p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-warning flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-medium text-warning">Save Your Backup Codes</h4>
                  <p className="text-sm text-text-secondary mt-1">
                    Store these backup codes in a safe place. Each code can only be used once
                    to access your account if you lose your authenticator device.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-surface-light rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-text-primary">Backup Codes</span>
                <button
                  onClick={copyBackupCodes}
                  className="btn btn-secondary btn-sm flex items-center gap-2"
                >
                  {copiedBackupCodes ? (
                    <>
                      <Check className="w-4 h-4" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Copy All
                    </>
                  )}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {setupData.backupCodes.map((code, index) => (
                  <code
                    key={index}
                    className="px-3 py-2 bg-background rounded-lg text-sm font-mono text-text-primary text-center"
                  >
                    {code}
                  </code>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button onClick={completeSetup} className="btn btn-primary">
                I&apos;ve Saved My Backup Codes
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Disable 2FA Confirmation Modal */}
      {showDisableConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card max-w-md w-full">
            <div className="flex items-start gap-4">
              <div className="p-3 rounded-xl bg-error/10">
                <AlertTriangle className="w-6 h-6 text-error" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-text-primary">
                  Disable Two-Factor Authentication?
                </h3>
                <p className="text-sm text-text-secondary mt-1">
                  This will remove the extra security layer from your account.
                  You will need to set up 2FA again to re-enable it.
                </p>
              </div>
            </div>

            <div className="mt-6">
              <label className="label">Confirm with your password</label>
              <input
                type="password"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                className="input"
                placeholder="Enter your password"
              />
            </div>

            {error && (
              <div className="mt-4 bg-error/10 border border-error/20 rounded-xl p-3">
                <p className="text-sm text-error">{error}</p>
              </div>
            )}

            <div className="mt-6 flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowDisableConfirm(false);
                  setDisablePassword("");
                  setError(null);
                }}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={disable2FA}
                disabled={!disablePassword || actionLoading}
                className="btn bg-error text-white hover:bg-error/90"
              >
                {actionLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  "Disable 2FA"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Security Tips */}
      <div className="card bg-surface-light border-primary/20">
        <h3 className="text-sm font-medium text-text-primary mb-3">
          Security Best Practices
        </h3>
        <ul className="text-sm text-text-secondary space-y-2">
          <li className="flex items-start gap-2">
            <Check className="w-4 h-4 text-success flex-shrink-0 mt-0.5" />
            Use a strong, unique password for your admin account
          </li>
          <li className="flex items-start gap-2">
            <Check className="w-4 h-4 text-success flex-shrink-0 mt-0.5" />
            Enable two-factor authentication to protect against unauthorized access
          </li>
          <li className="flex items-start gap-2">
            <Check className="w-4 h-4 text-success flex-shrink-0 mt-0.5" />
            Store backup codes securely (password manager or secure location)
          </li>
          <li className="flex items-start gap-2">
            <Check className="w-4 h-4 text-success flex-shrink-0 mt-0.5" />
            Regularly review admin access logs for suspicious activity
          </li>
        </ul>
      </div>
    </div>
  );
}
