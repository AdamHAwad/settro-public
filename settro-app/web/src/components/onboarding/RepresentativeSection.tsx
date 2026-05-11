"use client";

import { useState, useEffect } from "react";
import { AppSelect } from "@/components/ui/app-select";

interface RepresentativeSectionProps {
  data: {
    rep_first_name: string;
    rep_last_name: string;
    rep_email: string;
    rep_phone: string;
    rep_job_title: string;
    rep_job_position: string;
  };
  onUpdate: (data: Partial<RepresentativeSectionProps["data"]>) => void;
  onValidationChange: (isValid: boolean) => void;
}

const JOB_POSITIONS = [
  { value: "owner", label: "Owner" },
  { value: "ceo", label: "CEO" },
  { value: "director", label: "Director" },
  { value: "vp", label: "VP" },
  { value: "cfo", label: "CFO" },
  { value: "general_counsel", label: "General Counsel" },
  { value: "other", label: "Other" },
];

export default function RepresentativeSection({
  data,
  onUpdate,
  onValidationChange,
}: RepresentativeSectionProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});

  const formatPhoneNumber = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPhoneNumber(e.target.value);
    onUpdate({ rep_phone: formatted });
  };

  // Validate on data change
  useEffect(() => {
    const newErrors: Record<string, string> = {};

    if (!data.rep_first_name?.trim()) {
      newErrors.rep_first_name = "First name is required";
    }

    if (!data.rep_last_name?.trim()) {
      newErrors.rep_last_name = "Last name is required";
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!data.rep_email || !emailRegex.test(data.rep_email)) {
      newErrors.rep_email = "Valid email address is required";
    }

    const phoneDigits = data.rep_phone?.replace(/\D/g, "") || "";
    if (phoneDigits.length !== 10) {
      newErrors.rep_phone = "Valid 10-digit phone number is required";
    }

    if (!data.rep_job_title?.trim()) {
      newErrors.rep_job_title = "Job title is required";
    }

    if (!data.rep_job_position) {
      newErrors.rep_job_position = "Please select a job position";
    }

    setErrors(newErrors);
    onValidationChange(Object.keys(newErrors).length === 0);
  }, [data, onValidationChange]);

  return (
    <div className="space-y-4">
      {/* Name Row */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="rep_first_name" className="label">
            First Name <span className="text-error">*</span>
          </label>
          <input
            id="rep_first_name"
            type="text"
            value={data.rep_first_name || ""}
            onChange={(e) => onUpdate({ rep_first_name: e.target.value })}
            className={`input ${errors.rep_first_name ? "border-error" : ""}`}
            placeholder="John"
          />
          {errors.rep_first_name && (
            <p className="text-xs text-error mt-1">{errors.rep_first_name}</p>
          )}
        </div>
        <div>
          <label htmlFor="rep_last_name" className="label">
            Last Name <span className="text-error">*</span>
          </label>
          <input
            id="rep_last_name"
            type="text"
            value={data.rep_last_name || ""}
            onChange={(e) => onUpdate({ rep_last_name: e.target.value })}
            className={`input ${errors.rep_last_name ? "border-error" : ""}`}
            placeholder="Smith"
          />
          {errors.rep_last_name && (
            <p className="text-xs text-error mt-1">{errors.rep_last_name}</p>
          )}
        </div>
      </div>

      {/* Email */}
      <div>
        <label htmlFor="rep_email" className="label">
          Business Email <span className="text-error">*</span>
        </label>
        <input
          id="rep_email"
          type="email"
          value={data.rep_email || ""}
          onChange={(e) => onUpdate({ rep_email: e.target.value })}
          className={`input ${errors.rep_email ? "border-error" : ""}`}
          placeholder="john@yourrestaurant.com"
        />
        {errors.rep_email && (
          <p className="text-xs text-error mt-1">{errors.rep_email}</p>
        )}
        <p className="text-xs text-text-muted mt-1">
          Must be a business email (not gmail, yahoo, etc.)
        </p>
      </div>

      {/* Phone */}
      <div>
        <label htmlFor="rep_phone" className="label">
          Phone Number <span className="text-error">*</span>
        </label>
        <input
          id="rep_phone"
          type="tel"
          value={data.rep_phone || ""}
          onChange={handlePhoneChange}
          className={`input ${errors.rep_phone ? "border-error" : ""}`}
          placeholder="(555) 123-4567"
        />
        {errors.rep_phone && (
          <p className="text-xs text-error mt-1">{errors.rep_phone}</p>
        )}
      </div>

      {/* Job Title */}
      <div>
        <label htmlFor="rep_job_title" className="label">
          Job Title <span className="text-error">*</span>
        </label>
        <input
          id="rep_job_title"
          type="text"
          value={data.rep_job_title || ""}
          onChange={(e) => onUpdate({ rep_job_title: e.target.value })}
          className={`input ${errors.rep_job_title ? "border-error" : ""}`}
          placeholder="Restaurant Owner"
        />
        {errors.rep_job_title && (
          <p className="text-xs text-error mt-1">{errors.rep_job_title}</p>
        )}
      </div>

      {/* Job Position */}
      <div>
        <label htmlFor="rep_job_position" className="label">
          Job Position <span className="text-error">*</span>
        </label>
        <AppSelect
          id="rep_job_position"
          value={data.rep_job_position || ""}
          onValueChange={(value) => onUpdate({ rep_job_position: value })}
          triggerClassName={errors.rep_job_position ? "border-error" : undefined}
          options={[
            { value: "", label: "Select position..." },
            ...JOB_POSITIONS,
          ]}
        />
        {errors.rep_job_position && (
          <p className="text-xs text-error mt-1">{errors.rep_job_position}</p>
        )}
      </div>
    </div>
  );
}
