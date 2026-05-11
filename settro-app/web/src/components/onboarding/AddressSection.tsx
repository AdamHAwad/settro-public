"use client";

import { useState, useEffect } from "react";
import { AppSelect } from "@/components/ui/app-select";

interface AddressSectionProps {
  data: {
    street_address: string;
    street_address_2: string;
    city: string;
    state: string;
    zip_code: string;
  };
  onUpdate: (data: Partial<AddressSectionProps["data"]>) => void;
  onValidationChange: (isValid: boolean) => void;
}

const US_STATES = [
  { value: "AL", label: "Alabama" },
  { value: "AK", label: "Alaska" },
  { value: "AZ", label: "Arizona" },
  { value: "AR", label: "Arkansas" },
  { value: "CA", label: "California" },
  { value: "CO", label: "Colorado" },
  { value: "CT", label: "Connecticut" },
  { value: "DE", label: "Delaware" },
  { value: "FL", label: "Florida" },
  { value: "GA", label: "Georgia" },
  { value: "HI", label: "Hawaii" },
  { value: "ID", label: "Idaho" },
  { value: "IL", label: "Illinois" },
  { value: "IN", label: "Indiana" },
  { value: "IA", label: "Iowa" },
  { value: "KS", label: "Kansas" },
  { value: "KY", label: "Kentucky" },
  { value: "LA", label: "Louisiana" },
  { value: "ME", label: "Maine" },
  { value: "MD", label: "Maryland" },
  { value: "MA", label: "Massachusetts" },
  { value: "MI", label: "Michigan" },
  { value: "MN", label: "Minnesota" },
  { value: "MS", label: "Mississippi" },
  { value: "MO", label: "Missouri" },
  { value: "MT", label: "Montana" },
  { value: "NE", label: "Nebraska" },
  { value: "NV", label: "Nevada" },
  { value: "NH", label: "New Hampshire" },
  { value: "NJ", label: "New Jersey" },
  { value: "NM", label: "New Mexico" },
  { value: "NY", label: "New York" },
  { value: "NC", label: "North Carolina" },
  { value: "ND", label: "North Dakota" },
  { value: "OH", label: "Ohio" },
  { value: "OK", label: "Oklahoma" },
  { value: "OR", label: "Oregon" },
  { value: "PA", label: "Pennsylvania" },
  { value: "RI", label: "Rhode Island" },
  { value: "SC", label: "South Carolina" },
  { value: "SD", label: "South Dakota" },
  { value: "TN", label: "Tennessee" },
  { value: "TX", label: "Texas" },
  { value: "UT", label: "Utah" },
  { value: "VT", label: "Vermont" },
  { value: "VA", label: "Virginia" },
  { value: "WA", label: "Washington" },
  { value: "WV", label: "West Virginia" },
  { value: "WI", label: "Wisconsin" },
  { value: "WY", label: "Wyoming" },
  { value: "DC", label: "District of Columbia" },
];

export default function AddressSection({
  data,
  onUpdate,
  onValidationChange,
}: AddressSectionProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});

  const formatZipCode = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 5) return digits;
    return `${digits.slice(0, 5)}-${digits.slice(5, 9)}`;
  };

  const handleZipChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatZipCode(e.target.value);
    onUpdate({ zip_code: formatted });
  };

  // Validate on data change
  useEffect(() => {
    const newErrors: Record<string, string> = {};

    if (!data.street_address?.trim()) {
      newErrors.street_address = "Street address is required";
    } else if (!/\d/.test(data.street_address)) {
      newErrors.street_address = "Street address must include a street number";
    }

    if (!data.city?.trim() || data.city.length < 2) {
      newErrors.city = "City is required";
    }

    if (!data.state) {
      newErrors.state = "State is required";
    }

    const zipDigits = data.zip_code?.replace(/\D/g, "") || "";
    if (zipDigits.length !== 5 && zipDigits.length !== 9) {
      newErrors.zip_code = "Valid ZIP code is required (5 or 9 digits)";
    }

    setErrors(newErrors);
    onValidationChange(Object.keys(newErrors).length === 0);
  }, [data, onValidationChange]);

  return (
    <div className="space-y-4">
      {/* Street Address */}
      <div>
        <label htmlFor="street_address" className="label">
          Street Address <span className="text-error">*</span>
        </label>
        <input
          id="street_address"
          type="text"
          value={data.street_address || ""}
          onChange={(e) => onUpdate({ street_address: e.target.value })}
          className={`input ${errors.street_address ? "border-error" : ""}`}
          placeholder="123 Main Street"
        />
        {errors.street_address && (
          <p className="text-xs text-error mt-1">{errors.street_address}</p>
        )}
      </div>

      {/* Street Address 2 */}
      <div>
        <label htmlFor="street_address_2" className="label">
          Apt, Suite, Unit (Optional)
        </label>
        <input
          id="street_address_2"
          type="text"
          value={data.street_address_2 || ""}
          onChange={(e) => onUpdate({ street_address_2: e.target.value })}
          className="input"
          placeholder="Suite 100"
        />
      </div>

      {/* City, State, ZIP */}
      <div className="grid grid-cols-6 gap-4">
        <div className="col-span-2">
          <label htmlFor="city" className="label">
            City <span className="text-error">*</span>
          </label>
          <input
            id="city"
            type="text"
            value={data.city || ""}
            onChange={(e) => onUpdate({ city: e.target.value })}
            className={`input ${errors.city ? "border-error" : ""}`}
            placeholder="New York"
          />
          {errors.city && (
            <p className="text-xs text-error mt-1">{errors.city}</p>
          )}
        </div>

        <div className="col-span-2">
          <label htmlFor="state" className="label">
            State <span className="text-error">*</span>
          </label>
          <AppSelect
            id="state"
            value={data.state || ""}
            onValueChange={(value) => onUpdate({ state: value })}
            triggerClassName={errors.state ? "border-error" : undefined}
            options={[
              { value: "", label: "--" },
              ...US_STATES.map((state) => ({
                value: state.value,
                label: state.value,
              })),
            ]}
          />
          {errors.state && (
            <p className="text-xs text-error mt-1">{errors.state}</p>
          )}
        </div>

        <div className="col-span-2">
          <label htmlFor="zip_code" className="label">
            ZIP Code <span className="text-error">*</span>
          </label>
          <input
            id="zip_code"
            type="text"
            value={data.zip_code || ""}
            onChange={handleZipChange}
            className={`input ${errors.zip_code ? "border-error" : ""}`}
            placeholder="10001"
            maxLength={10}
          />
          {errors.zip_code && (
            <p className="text-xs text-error mt-1">{errors.zip_code}</p>
          )}
        </div>
      </div>
    </div>
  );
}
