"use client";

import { useState, useEffect } from "react";
import { AppSelect } from "@/components/ui/app-select";

interface BusinessInfoSectionProps {
  data: {
    legal_business_name: string;
    dba_name: string;
    ein: string;
    business_type: string;
    company_type: string;
    stock_exchange: string;
    stock_ticker: string;
  };
  onUpdate: (data: Partial<BusinessInfoSectionProps["data"]>) => void;
  onValidationChange: (isValid: boolean) => void;
}

const BUSINESS_TYPES = [
  { value: "corporation", label: "Corporation" },
  { value: "llc", label: "LLC" },
  { value: "partnership", label: "Partnership" },
  { value: "sole_proprietorship", label: "Sole Proprietorship" },
  { value: "nonprofit", label: "Non-profit" },
];

export default function BusinessInfoSection({
  data,
  onUpdate,
  onValidationChange,
}: BusinessInfoSectionProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});

  const formatEIN = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 2) return digits;
    return `${digits.slice(0, 2)}-${digits.slice(2, 9)}`;
  };

  const handleEINChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatEIN(e.target.value);
    onUpdate({ ein: formatted });
  };

  // Validate on data change
  useEffect(() => {
    const newErrors: Record<string, string> = {};

    if (!data.legal_business_name || data.legal_business_name.length < 2) {
      newErrors.legal_business_name = "Legal business name is required (min 2 characters)";
    }

    const einDigits = data.ein?.replace(/\D/g, "") || "";
    if (einDigits.length !== 9) {
      newErrors.ein = "EIN must be 9 digits (XX-XXXXXXX)";
    }

    if (!data.business_type) {
      newErrors.business_type = "Please select a business type";
    }

    if (data.company_type === "public") {
      if (!data.stock_exchange) {
        newErrors.stock_exchange = "Stock exchange is required for public companies";
      }
      if (!data.stock_ticker) {
        newErrors.stock_ticker = "Stock ticker is required for public companies";
      }
    }

    setErrors(newErrors);
    onValidationChange(Object.keys(newErrors).length === 0);
  }, [data, onValidationChange]);

  return (
    <div className="space-y-4">
      {/* Legal Business Name */}
      <div>
        <label htmlFor="legal_business_name" className="label">
          Legal Business Name <span className="text-error">*</span>
        </label>
        <input
          id="legal_business_name"
          type="text"
          value={data.legal_business_name || ""}
          onChange={(e) => onUpdate({ legal_business_name: e.target.value })}
          className={`input ${errors.legal_business_name ? "border-error" : ""}`}
          placeholder="Your Company, Inc."
        />
        {errors.legal_business_name && (
          <p className="text-xs text-error mt-1">{errors.legal_business_name}</p>
        )}
        <p className="text-xs text-text-muted mt-1">
          Must match your EIN registration exactly
        </p>
      </div>

      {/* DBA Name */}
      <div>
        <label htmlFor="dba_name" className="label">
          DBA / Trade Name (Optional)
        </label>
        <input
          id="dba_name"
          type="text"
          value={data.dba_name || ""}
          onChange={(e) => onUpdate({ dba_name: e.target.value })}
          className="input"
          placeholder="Your Restaurant Name"
        />
        <p className="text-xs text-text-muted mt-1">
          The name your customers know you by
        </p>
      </div>

      {/* EIN */}
      <div>
        <label htmlFor="ein" className="label">
          EIN (Tax ID) <span className="text-error">*</span>
        </label>
        <input
          id="ein"
          type="text"
          value={data.ein || ""}
          onChange={handleEINChange}
          className={`input ${errors.ein ? "border-error" : ""}`}
          placeholder="XX-XXXXXXX"
          maxLength={10}
        />
        {errors.ein && (
          <p className="text-xs text-error mt-1">{errors.ein}</p>
        )}
      </div>

      {/* Business Type */}
      <div>
        <label htmlFor="business_type" className="label">
          Business Type <span className="text-error">*</span>
        </label>
        <AppSelect
          id="business_type"
          value={data.business_type || ""}
          onValueChange={(value) => onUpdate({ business_type: value })}
          triggerClassName={errors.business_type ? "border-error" : undefined}
          options={[
            { value: "", label: "Select business type..." },
            ...BUSINESS_TYPES,
          ]}
        />
        {errors.business_type && (
          <p className="text-xs text-error mt-1">{errors.business_type}</p>
        )}
      </div>

      {/* Company Type (Private/Public) */}
      <div>
        <label className="label">Company Type <span className="text-error">*</span></label>
        <div className="flex gap-4 mt-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="company_type"
              value="private"
              checked={data.company_type !== "public"}
              onChange={() => onUpdate({ company_type: "private", stock_exchange: "", stock_ticker: "" })}
              className="w-4 h-4 text-primary"
            />
            <span className="text-sm text-text-primary">Private</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="company_type"
              value="public"
              checked={data.company_type === "public"}
              onChange={() => onUpdate({ company_type: "public" })}
              className="w-4 h-4 text-primary"
            />
            <span className="text-sm text-text-primary">Public</span>
          </label>
        </div>
      </div>

      {/* Stock Info (conditional) */}
      {data.company_type === "public" && (
        <div className="grid grid-cols-2 gap-4 p-4 bg-surface-light rounded-xl">
          <div>
            <label htmlFor="stock_exchange" className="label">
              Stock Exchange <span className="text-error">*</span>
            </label>
            <input
              id="stock_exchange"
              type="text"
              value={data.stock_exchange || ""}
              onChange={(e) => onUpdate({ stock_exchange: e.target.value })}
              className={`input ${errors.stock_exchange ? "border-error" : ""}`}
              placeholder="NYSE, NASDAQ, etc."
            />
            {errors.stock_exchange && (
              <p className="text-xs text-error mt-1">{errors.stock_exchange}</p>
            )}
          </div>
          <div>
            <label htmlFor="stock_ticker" className="label">
              Stock Ticker <span className="text-error">*</span>
            </label>
            <input
              id="stock_ticker"
              type="text"
              value={data.stock_ticker || ""}
              onChange={(e) => onUpdate({ stock_ticker: e.target.value.toUpperCase() })}
              className={`input ${errors.stock_ticker ? "border-error" : ""}`}
              placeholder="AAPL"
              maxLength={5}
            />
            {errors.stock_ticker && (
              <p className="text-xs text-error mt-1">{errors.stock_ticker}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
