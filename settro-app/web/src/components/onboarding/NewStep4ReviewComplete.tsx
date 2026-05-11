"use client";

import { useState } from "react";
import {
  ClipboardCheck,
  Building2,
  UserCheck,
  MapPin,
  Phone,
  Loader2,
  AlertCircle,
  CheckCircle,
  ArrowRight,
  Instagram,
} from "lucide-react";

// Facebook icon component
function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

interface OnboardingData {
  // Business Info
  legal_business_name: string;
  dba_name: string;
  ein: string;
  business_type: string;
  company_type: string;
  stock_exchange: string;
  stock_ticker: string;
  // Representative
  rep_first_name: string;
  rep_last_name: string;
  rep_email: string;
  rep_phone: string;
  rep_job_title: string;
  rep_job_position: string;
  // Address
  street_address: string;
  street_address_2: string;
  city: string;
  state: string;
  zip_code: string;
  // Operations
  primary_forward_number: string;
  ordering_url: string;
  ordering_site_type: string;
  timezone: string;
  open_hours: Record<string, { open: string; close: string }>;
  // Website
  existing_website_url: string;
  scraped_brand_data: Record<string, unknown> | null;
  website_slug: string;
}

interface NewStep4Props {
  data: OnboardingData;
  restaurantId: string;
  restaurantName: string;
  onGoToStep: (step: number) => void;
  onBack: () => void;
  onComplete: () => Promise<void>;
  verificationStep?: number;
  operationsStep?: number;
  reviewHeading?: string;
  reviewDescription?: string;
  completeButtonLabel?: string;
  showSocialConnectSection?: boolean;
}

export default function NewStep4ReviewComplete({
  data,
  restaurantId,
  restaurantName,
  onGoToStep,
  onBack,
  onComplete,
  verificationStep = 2,
  operationsStep = 1,
  reviewHeading = "Review & Complete",
  reviewDescription = "Verify everything is correct before we finish setup",
  completeButtonLabel = "Complete Setup",
  showSocialConnectSection = true,
}: NewStep4Props) {
  const [confirmed, setConfirmed] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [generatedSlug, setGeneratedSlug] = useState(data.website_slug || "");
  const [connectingFacebook, setConnectingFacebook] = useState(false);
  const [connectingInstagram, setConnectingInstagram] = useState(false);
  const [facebookConnected, setFacebookConnected] = useState(false);
  const [instagramConnected, setInstagramConnected] = useState(false);

  const formatBusinessType = (type: string) => {
    const types: Record<string, string> = {
      corporation: "Corporation",
      llc: "LLC",
      partnership: "Partnership",
      sole_proprietorship: "Sole Proprietorship",
      nonprofit: "Non-profit",
    };
    return types[type] || type;
  };

  const formatJobPosition = (pos: string) => {
    const positions: Record<string, string> = {
      owner: "Owner",
      ceo: "CEO",
      director: "Director",
      vp: "VP",
      cfo: "CFO",
      general_counsel: "General Counsel",
      other: "Other",
    };
    return positions[pos] || pos;
  };

  const formatPosProvider = (posType: string) => {
    if (posType === "square") return "Square";
    if (posType === "clover") return "Clover";
    return "Not connected";
  };

  const handleConnectFacebook = async () => {
    setConnectingFacebook(true);
    try {
      const response = await fetch("/api/social/facebook/connect", { method: "POST" });
      const data = await response.json();
      if (data.url) {
        // Store a flag to show confetti after redirect
        sessionStorage.setItem("settro_onboarding_complete", "true");
        window.location.href = data.url;
      } else if (data.error) {
        console.error("Error initiating Facebook connection:", data.error);
      }
    } catch (error) {
      console.error("Error connecting Facebook:", error);
    } finally {
      setConnectingFacebook(false);
    }
  };

  const handleConnectInstagram = async () => {
    setConnectingInstagram(true);
    try {
      const response = await fetch("/api/social/instagram/connect", { method: "POST" });
      const data = await response.json();
      if (data.url) {
        // Store a flag to show confetti after redirect
        sessionStorage.setItem("settro_onboarding_complete", "true");
        window.location.href = data.url;
      } else if (data.error) {
        console.error("Error initiating Instagram connection:", data.error);
      }
    } catch (error) {
      console.error("Error connecting Instagram:", error);
    } finally {
      setConnectingInstagram(false);
    }
  };

  const handleGoToDashboard = () => {
    // Store a flag to show confetti on dashboard
    sessionStorage.setItem("settro_onboarding_complete", "true");
    window.location.href = "/dashboard";
  };

  const handleGenerate = async () => {
    if (!confirmed) {
      setError("Please confirm that the information is accurate");
      return;
    }

    setGenerating(true);
    setError(null);

    try {
      const response = await fetch("/api/onboarding/generate-website", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to generate website");
      }

      // Get the generated slug
      if (result.slug) {
        setGeneratedSlug(result.slug);
      }

      // Call parent completion handler
      await onComplete();

      setCompleted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate website");
      setGenerating(false);
    }
  };

  // Show completion UI
  if (completed) {
    const displayName = data.dba_name || data.legal_business_name || restaurantName;

    return (
      <div className="space-y-6 text-center">
        <div className="flex flex-col items-center gap-4 py-8">
          <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
            <CheckCircle className="w-10 h-10 text-primary" />
          </div>
          <div>
            <h2 className="text-2xl font-display font-semibold text-text-primary mb-2">
              Welcome to Settro!
            </h2>
            <p className="text-text-muted">
              {displayName} is all set up and ready to go
            </p>
          </div>
        </div>

        {/* Connect Social Media */}
        {showSocialConnectSection && (
          <div className="p-4 bg-surface-light rounded-xl text-left">
            <h3 className="font-medium text-text-primary mb-2">Connect Social Media</h3>
            <p className="text-sm text-text-muted mb-4">
              Link your accounts to enable automated replies to DMs and reach more customers
            </p>
            <div className="space-y-3">
              {/* Facebook Button */}
              <button
                type="button"
                onClick={handleConnectFacebook}
                disabled={connectingFacebook || facebookConnected}
                className={`w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border transition-colors ${
                  facebookConnected
                    ? "bg-success/10 border-success/20 text-success"
                    : "bg-[#1877F2]/10 border-[#1877F2]/20 text-[#1877F2] hover:bg-[#1877F2]/20"
                }`}
              >
                {connectingFacebook ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : facebookConnected ? (
                  <CheckCircle className="w-5 h-5" />
                ) : (
                  <FacebookIcon className="w-5 h-5" />
                )}
                <span className="font-medium">
                  {facebookConnected ? "Facebook Connected" : "Connect Facebook Page"}
                </span>
              </button>

              {/* Instagram Button */}
              <button
                type="button"
                onClick={handleConnectInstagram}
                disabled={connectingInstagram || instagramConnected}
                className={`w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border transition-colors ${
                  instagramConnected
                    ? "bg-success/10 border-success/20 text-success"
                    : "bg-gradient-to-r from-[#833AB4]/10 via-[#FD1D1D]/10 to-[#F77737]/10 border-[#E4405F]/20 text-[#E4405F] hover:from-[#833AB4]/20 hover:via-[#FD1D1D]/20 hover:to-[#F77737]/20"
                }`}
              >
                {connectingInstagram ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : instagramConnected ? (
                  <CheckCircle className="w-5 h-5" />
                ) : (
                  <Instagram className="w-5 h-5" />
                )}
                <span className="font-medium">
                  {instagramConnected ? "Instagram Connected" : "Connect Instagram Business"}
                </span>
              </button>
            </div>
            <p className="text-xs text-text-muted mt-3 text-center">
              You can also connect these later from Settings
            </p>
          </div>
        )}

        {/* What's Next */}
        <div className="p-4 bg-surface-light rounded-xl text-left">
          <h3 className="font-medium text-text-primary mb-3">What&apos;s Next?</h3>
          <ul className="space-y-3 text-sm text-text-secondary">
            <li className="flex items-start gap-2">
              <CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
              <span>
                <strong className="text-text-primary">A2P Registration</strong> - We&apos;re submitting
                your business info for SMS verification. This takes 1-3 business days.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
              <span>
                <strong className="text-text-primary">Phone Number</strong> - Once approved,
                you&apos;ll receive your dedicated Settro phone number via email.
              </span>
            </li>
          </ul>
        </div>

        <button
          type="button"
          onClick={handleGoToDashboard}
          className="btn btn-accent w-full inline-flex items-center justify-center gap-2"
        >
          Go to Dashboard
          <ArrowRight className="w-4 h-4" />
        </button>

        <p className="text-xs text-text-muted">
          Questions? Email us at{" "}
          <a href="mailto:support@settro.net" className="text-primary hover:underline">
            support@settro.net
          </a>
        </p>
      </div>
    );
  }

  // Review UI
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <ClipboardCheck className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold text-text-primary">{reviewHeading}</h2>
          <p className="text-sm text-text-muted">
            {reviewDescription}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Business Information */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              <h3 className="font-medium text-text-primary">Business Information</h3>
            </div>
            <button
              type="button"
              onClick={() => onGoToStep(verificationStep)}
              className="text-xs text-primary hover:underline"
            >
              Edit
            </button>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-text-muted">Legal Name</dt>
              <dd className="text-text-primary">{data.legal_business_name}</dd>
            </div>
            {data.dba_name && (
              <div>
                <dt className="text-text-muted">DBA Name</dt>
                <dd className="text-text-primary">{data.dba_name}</dd>
              </div>
            )}
            <div>
              <dt className="text-text-muted">EIN</dt>
              <dd className="text-text-primary">{data.ein}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Business Type</dt>
              <dd className="text-text-primary">{formatBusinessType(data.business_type)}</dd>
            </div>
          </dl>
        </div>

        {/* Representative */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-primary" />
              <h3 className="font-medium text-text-primary">Authorized Representative</h3>
            </div>
            <button
              type="button"
              onClick={() => onGoToStep(verificationStep)}
              className="text-xs text-primary hover:underline"
            >
              Edit
            </button>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-text-muted">Name</dt>
              <dd className="text-text-primary">
                {data.rep_first_name} {data.rep_last_name}
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">Email</dt>
              <dd className="text-text-primary">{data.rep_email}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Phone</dt>
              <dd className="text-text-primary">{data.rep_phone}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Position</dt>
              <dd className="text-text-primary">
                {data.rep_job_title} ({formatJobPosition(data.rep_job_position)})
              </dd>
            </div>
          </dl>
        </div>

        {/* Address */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary" />
              <h3 className="font-medium text-text-primary">Business Address</h3>
            </div>
            <button
              type="button"
              onClick={() => onGoToStep(verificationStep)}
              className="text-xs text-primary hover:underline"
            >
              Edit
            </button>
          </div>
          <p className="text-sm text-text-primary">
            {data.street_address}
            {data.street_address_2 && `, ${data.street_address_2}`}
            <br />
            {data.city}, {data.state} {data.zip_code}
          </p>
        </div>

        {/* Operations */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-primary" />
              <h3 className="font-medium text-text-primary">Operations</h3>
            </div>
            <button
              type="button"
              onClick={() => onGoToStep(operationsStep)}
              className="text-xs text-primary hover:underline"
            >
              Edit
            </button>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-text-muted">Forward To</dt>
              <dd className="text-text-primary">{data.primary_forward_number}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Timezone</dt>
              <dd className="text-text-primary">{data.timezone}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-text-muted">POS Provider</dt>
              <dd className="text-text-primary">{formatPosProvider(data.ordering_site_type)}</dd>
            </div>
          </dl>
        </div>

        {/* Confirmation Checkbox */}
        <div className="p-4 bg-surface-light rounded-xl">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => {
                setConfirmed(e.target.checked);
                if (e.target.checked) setError(null);
              }}
              className="w-5 h-5 mt-0.5 text-primary rounded"
            />
            <span className="text-sm text-text-secondary">
              I confirm that all the information provided is accurate and I am authorized
              to register this business for A2P SMS messaging. I understand this information
              will be used to verify my business.
            </span>
          </label>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 bg-error/10 border border-error/20 rounded-xl">
            <AlertCircle className="w-4 h-4 text-error flex-shrink-0" />
            <span className="text-sm text-error">{error}</span>
          </div>
        )}
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={generating}
          className="btn btn-secondary flex-1"
        >
          Back
        </button>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="btn btn-accent flex-1"
        >
          {generating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Completing Setup...
            </>
          ) : (
            completeButtonLabel
          )}
        </button>
      </div>
    </div>
  );
}
