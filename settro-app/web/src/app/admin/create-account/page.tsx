"use client";

export const dynamic = "force-dynamic";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  UserPlus,
  Mail,
  Lock,
  Store,
  Globe,
  Eye,
  EyeOff,
  CheckCircle,
  Loader2,
  Copy,
  Check,
  CreditCard,
} from "lucide-react";
import { AppSelect } from "@/components/ui/app-select";

const TIMEZONES = [
  { value: "America/New_York", label: "Eastern Time (ET)" },
  { value: "America/Chicago", label: "Central Time (CT)" },
  { value: "America/Denver", label: "Mountain Time (MT)" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT)" },
  { value: "America/Phoenix", label: "Arizona (MST)" },
  { value: "America/Anchorage", label: "Alaska Time (AKT)" },
  { value: "Pacific/Honolulu", label: "Hawaii Time (HST)" },
];

interface CreatedAccount {
  user: { id: string; email: string };
  restaurant: { id: string; name: string };
  password: string;
}

export default function CreateAccountPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [restaurantName, setRestaurantName] = useState("");
  const [timezone, setTimezone] = useState("America/New_York");
  const [stripeCustomerId, setStripeCustomerId] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [createdAccount, setCreatedAccount] = useState<CreatedAccount | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const generatePassword = () => {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%";
    let result = "";
    for (let i = 0; i < 12; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(result);
    setShowPassword(true);
  };

  const copyToClipboard = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      console.error("Failed to copy");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/admin/create-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          restaurantName,
          timezone,
          stripeCustomerId: stripeCustomerId || undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create account");
      }

      // Store the created account info to display
      setCreatedAccount({
        ...data,
        password, // Store the password to display to admin
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAnother = () => {
    setCreatedAccount(null);
    setEmail("");
    setPassword("");
    setRestaurantName("");
    setTimezone("America/New_York");
    setStripeCustomerId("");
    setShowPassword(false);
  };

  // Success state - show created account details
  if (createdAccount) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <Link
            href="/admin/users"
            className="p-2 rounded-lg hover:bg-surface-light transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-text-secondary" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">
              Account Created
            </h1>
            <p className="text-text-secondary mt-1">
              Share these credentials with the client
            </p>
          </div>
        </div>

        <div className="card border-2 border-success/30 bg-success/5">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-xl bg-success/20 flex items-center justify-center">
              <CheckCircle className="w-6 h-6 text-success" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-text-primary">
                {createdAccount.restaurant.name}
              </h2>
              <p className="text-sm text-text-muted">Account successfully created</p>
            </div>
          </div>

          <div className="space-y-4">
            {/* Email */}
            <div className="bg-surface rounded-xl p-4">
              <label className="text-xs text-text-muted uppercase tracking-wider mb-1 block">
                Login Email
              </label>
              <div className="flex items-center justify-between">
                <span className="text-text-primary font-medium">
                  {createdAccount.user.email}
                </span>
                <button
                  onClick={() => copyToClipboard(createdAccount.user.email, "email")}
                  className="btn btn-ghost p-2"
                >
                  {copiedField === "email" ? (
                    <Check className="w-4 h-4 text-success" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Password */}
            <div className="bg-surface rounded-xl p-4">
              <label className="text-xs text-text-muted uppercase tracking-wider mb-1 block">
                Temporary Password
              </label>
              <div className="flex items-center justify-between">
                <span className="text-text-primary font-mono font-medium">
                  {createdAccount.password}
                </span>
                <button
                  onClick={() => copyToClipboard(createdAccount.password, "password")}
                  className="btn btn-ghost p-2"
                >
                  {copiedField === "password" ? (
                    <Check className="w-4 h-4 text-success" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Login URL */}
            <div className="bg-surface rounded-xl p-4">
              <label className="text-xs text-text-muted uppercase tracking-wider mb-1 block">
                Login URL
              </label>
              <div className="flex items-center justify-between">
                <span className="text-text-primary font-medium text-sm">
                  {typeof window !== "undefined"
                    ? `${window.location.origin}/login`
                    : "/login"}
                </span>
                <button
                  onClick={() =>
                    copyToClipboard(
                      typeof window !== "undefined"
                        ? `${window.location.origin}/login`
                        : "/login",
                      "url"
                    )
                  }
                  className="btn btn-ghost p-2"
                >
                  {copiedField === "url" ? (
                    <Check className="w-4 h-4 text-success" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 p-4 bg-accent/10 rounded-xl">
            <p className="text-sm text-text-secondary">
              <strong className="text-text-primary">Important:</strong> The client will
              be directed to complete onboarding after logging in. You can also complete
              the onboarding on their behalf by logging in with these credentials or
              managing their restaurant in the admin panel.
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <button onClick={handleCreateAnother} className="btn btn-secondary flex-1">
            <UserPlus className="w-4 h-4 mr-2" />
            Create Another Account
          </button>
          <Link
            href={`/admin/restaurants/${createdAccount.restaurant.id}`}
            className="btn btn-primary flex-1"
          >
            <Store className="w-4 h-4 mr-2" />
            View Restaurant
          </Link>
        </div>
      </div>
    );
  }

  // Form state
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/admin/users"
          className="p-2 rounded-lg hover:bg-surface-light transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-text-secondary" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-text-primary">
            Create Sub-Account
          </h1>
          <p className="text-text-secondary mt-1">
            Create a new restaurant account with login credentials
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-6">
        {error && (
          <div className="p-4 bg-error/10 border border-error/20 rounded-xl text-error text-sm">
            {error}
          </div>
        )}

        {/* Restaurant Name */}
        <div>
          <label className="block text-sm font-medium text-text-primary mb-2">
            Restaurant Name <span className="text-error">*</span>
          </label>
          <div className="relative">
            <Store className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <input
              type="text"
              value={restaurantName}
              onChange={(e) => setRestaurantName(e.target.value)}
              placeholder="Enter restaurant name"
              className="input pl-10"
              required
            />
          </div>
        </div>

        {/* Email */}
        <div>
          <label className="block text-sm font-medium text-text-primary mb-2">
            Login Email <span className="text-error">*</span>
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="client@example.com"
              className="input pl-10"
              required
            />
          </div>
          <p className="text-xs text-text-muted mt-1">
            The client will use this email to log in
          </p>
        </div>

        {/* Password */}
        <div>
          <label className="block text-sm font-medium text-text-primary mb-2">
            Password <span className="text-error">*</span>
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="input pl-10 pr-24"
              required
              minLength={8}
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="p-1.5 rounded-lg hover:bg-surface-light transition-colors"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4 text-text-muted" />
                ) : (
                  <Eye className="w-4 h-4 text-text-muted" />
                )}
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between mt-2">
            <p className="text-xs text-text-muted">
              Share this password with the client securely
            </p>
            <button
              type="button"
              onClick={generatePassword}
              className="text-xs text-primary hover:underline"
            >
              Generate strong password
            </button>
          </div>
        </div>

        {/* Timezone */}
        <div>
          <label className="block text-sm font-medium text-text-primary mb-2">
            Timezone
          </label>
          <div className="relative">
            <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <AppSelect
              value={timezone}
              onValueChange={setTimezone}
              triggerClassName="pl-10"
              options={TIMEZONES}
            />
          </div>
        </div>

        {/* Stripe Customer ID */}
        <div>
          <label className="block text-sm font-medium text-text-primary mb-2">
            Stripe Customer ID
          </label>
          <div className="relative">
            <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <input
              type="text"
              value={stripeCustomerId}
              onChange={(e) => setStripeCustomerId(e.target.value)}
              placeholder="cus_xxxxxxxxxxxxxx (optional)"
              className="input pl-10"
            />
          </div>
          <p className="text-xs text-text-muted mt-1">
            If provided, the account will be marked as having an active subscription.
            Leave empty if the client needs to subscribe via payment link.
          </p>
        </div>

        {/* Info note */}
        <div className="p-4 bg-surface-light rounded-xl">
          <p className="text-sm text-text-secondary">
            <strong className="text-text-primary">What happens next:</strong>
          </p>
          <ul className="text-sm text-text-muted mt-2 space-y-1 list-disc list-inside">
            <li>A new user account will be created with the provided email</li>
            <li>A restaurant will be created and linked to the account</li>
            <li>The client will be directed to complete onboarding on first login</li>
            <li>You can complete onboarding on their behalf if needed</li>
          </ul>
        </div>

        {/* Submit */}
        <div className="flex gap-3">
          <Link href="/admin/users" className="btn btn-secondary flex-1">
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary flex-1"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4 mr-2" />
                Create Account
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
