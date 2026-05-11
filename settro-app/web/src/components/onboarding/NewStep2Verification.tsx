"use client";

import { useState, useCallback } from "react";
import { ShieldCheck, Building2, UserCheck, MapPin, ChevronDown, Check, Info } from "lucide-react";
import BusinessInfoSection from "./BusinessInfoSection";
import RepresentativeSection from "./RepresentativeSection";
import AddressSection from "./AddressSection";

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
}

interface NewStep2Props {
  data: OnboardingData;
  onUpdate: (data: Partial<OnboardingData>) => void;
  onNext: () => void;
  onBack: () => void;
}

type SectionId = "business" | "representative" | "address";

export default function NewStep2Verification({
  data,
  onUpdate,
  onNext,
  onBack,
}: NewStep2Props) {
  const [openSection, setOpenSection] = useState<SectionId>("business");
  const [businessValid, setBusinessValid] = useState(false);
  const [repValid, setRepValid] = useState(false);
  const [addressValid, setAddressValid] = useState(false);

  // Check section completion
  const isBusinessComplete = useCallback(() => {
    if (!data.legal_business_name || data.legal_business_name.length < 2) return false;
    const einDigits = data.ein?.replace(/\D/g, "") || "";
    if (einDigits.length !== 9) return false;
    if (!data.business_type) return false;
    if (data.company_type === "public") {
      if (!data.stock_exchange || !data.stock_ticker) return false;
    }
    return true;
  }, [data]);

  const isRepComplete = useCallback(() => {
    if (!data.rep_first_name?.trim() || !data.rep_last_name?.trim()) return false;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!data.rep_email || !emailRegex.test(data.rep_email)) return false;
    const phoneDigits = data.rep_phone?.replace(/\D/g, "") || "";
    if (phoneDigits.length !== 10) return false;
    if (!data.rep_job_title?.trim() || !data.rep_job_position) return false;
    return true;
  }, [data]);

  const isAddressComplete = useCallback(() => {
    if (!data.street_address?.trim()) return false;
    if (!/\d/.test(data.street_address)) return false;
    if (!data.city?.trim() || data.city.length < 2) return false;
    if (!data.state) return false;
    const zipDigits = data.zip_code?.replace(/\D/g, "") || "";
    if (zipDigits.length !== 5 && zipDigits.length !== 9) return false;
    return true;
  }, [data]);

  const toggleSection = (section: SectionId) => {
    setOpenSection(openSection === section ? section : section);
  };

  const allComplete = isBusinessComplete() && isRepComplete() && isAddressComplete();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (allComplete) {
      onNext();
    }
  };

  const sections = [
    {
      id: "business" as const,
      title: "Business Information",
      icon: Building2,
      complete: isBusinessComplete(),
      valid: businessValid,
    },
    {
      id: "representative" as const,
      title: "Authorized Representative",
      icon: UserCheck,
      complete: isRepComplete(),
      valid: repValid,
    },
    {
      id: "address" as const,
      title: "Business Address",
      icon: MapPin,
      complete: isAddressComplete(),
      valid: addressValid,
    },
  ];

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <ShieldCheck className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold text-text-primary">Business Verification</h2>
          <p className="text-sm text-text-muted">
            Required for A2P 10DLC SMS registration
          </p>
        </div>
      </div>

      {/* Accordion Sections */}
      <div className="space-y-3">
        {sections.map((section) => (
          <div
            key={section.id}
            className="border border-border rounded-xl overflow-hidden"
          >
            {/* Accordion Header */}
            <button
              type="button"
              onClick={() => toggleSection(section.id)}
              className={`w-full flex items-center justify-between p-4 text-left transition-colors ${
                openSection === section.id
                  ? "bg-surface-light"
                  : "hover:bg-surface-light/50"
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    section.complete
                      ? "bg-primary/20 text-primary"
                      : "bg-surface-light text-text-muted"
                  }`}
                >
                  {section.complete ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <section.icon className="w-4 h-4" />
                  )}
                </div>
                <span
                  className={`font-medium ${
                    section.complete ? "text-text-primary" : "text-text-secondary"
                  }`}
                >
                  {section.title}
                </span>
                {section.complete && (
                  <span className="text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                    Complete
                  </span>
                )}
              </div>
              <ChevronDown
                className={`w-5 h-5 text-text-muted transition-transform ${
                  openSection === section.id ? "rotate-180" : ""
                }`}
              />
            </button>

            {/* Accordion Content */}
            {openSection === section.id && (
              <div className="p-4 border-t border-border">
                {section.id === "business" && (
                  <BusinessInfoSection
                    data={data}
                    onUpdate={onUpdate}
                    onValidationChange={setBusinessValid}
                  />
                )}
                {section.id === "representative" && (
                  <RepresentativeSection
                    data={data}
                    onUpdate={onUpdate}
                    onValidationChange={setRepValid}
                  />
                )}
                {section.id === "address" && (
                  <AddressSection
                    data={data}
                    onUpdate={onUpdate}
                    onValidationChange={setAddressValid}
                  />
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Info Box */}
      <div className="flex gap-3 p-4 bg-primary/5 rounded-xl border border-primary/10">
        <Info className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
        <div className="text-sm text-text-secondary">
          <p className="font-medium text-text-primary mb-1">Why do we need this?</p>
          <p>
            A2P 10DLC registration requires business verification to ensure SMS messages
            are sent from legitimate businesses. This information is verified against
            public records.
          </p>
        </div>
      </div>

      {/* Progress indicator */}
      <div className="flex items-center justify-center gap-2 text-sm text-text-muted">
        <span>{sections.filter((s) => s.complete).length} of 3 sections complete</span>
      </div>

      <div className="flex gap-3">
        <button type="button" onClick={onBack} className="btn btn-secondary flex-1">
          Back
        </button>
        <button
          type="submit"
          disabled={!allComplete}
          className={`btn flex-1 ${
            allComplete ? "btn-accent" : "btn-secondary opacity-50 cursor-not-allowed"
          }`}
        >
          Continue
        </button>
      </div>
    </form>
  );
}
