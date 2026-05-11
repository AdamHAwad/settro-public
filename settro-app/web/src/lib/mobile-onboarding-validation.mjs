import { normalizeUsForwardNumber } from "./onboarding-flow.js";

const ACTIVATION_ARRAY_FIELDS = new Set([
  "food_image_candidates",
  "fallback_image_candidates",
  "publish_targets",
  "publish_completed_channels",
  "publish_failed_channels",
]);

const ACTIVATION_OBJECT_FIELDS = new Set(["image_scan_summary"]);
const ACTIVATION_BOOLEAN_FIELDS = new Set([
  "video_preview_acknowledged",
  "menu_preview_acknowledged",
  "finish_setup_confirmed",
]);
const ACTIVATION_STRING_FIELDS = new Set([
  "selected_image_url",
  "selection_mode",
  "activation_studio_project_id",
  "video_status",
  "video_skip_reason",
  "publish_status",
  "publish_skip_reason",
]);

const ALLOWED_VERIFICATION_FIELDS = {
  legalBusinessName: "legal_business_name",
  dbaName: "dba_name",
  ein: "ein",
  businessType: "business_type",
  companyType: "company_type",
  stockExchange: "stock_exchange",
  stockTicker: "stock_ticker",
  repFirstName: "rep_first_name",
  repLastName: "rep_last_name",
  repEmail: "rep_email",
  repPhone: "rep_phone",
  repJobTitle: "rep_job_title",
  repJobPosition: "rep_job_position",
  streetAddress: "street_address",
  streetAddress2: "street_address_2",
  city: "city",
  state: "state",
  zipCode: "zip_code",
};

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function requireObject(value, code, message) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new MobileOnboardingValidationError(code, message);
  }

  return value;
}

export class MobileOnboardingValidationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MobileOnboardingValidationError";
    this.code = code;
  }
}

export function sanitizeActivationPatch(input) {
  const updates = requireObject(
    input,
    "invalid_activation_patch",
    "Activation updates must be an object."
  );
  const next = {};

  for (const [key, value] of Object.entries(updates)) {
    if (
      !ACTIVATION_ARRAY_FIELDS.has(key) &&
      !ACTIVATION_OBJECT_FIELDS.has(key) &&
      !ACTIVATION_BOOLEAN_FIELDS.has(key) &&
      !ACTIVATION_STRING_FIELDS.has(key)
    ) {
      throw new MobileOnboardingValidationError(
        "invalid_activation_field",
        `Unsupported activation field: ${key}.`
      );
    }

    if (ACTIVATION_ARRAY_FIELDS.has(key)) {
      if (!Array.isArray(value)) {
        throw new MobileOnboardingValidationError(
          "invalid_activation_field",
          `${key} must be an array.`
        );
      }
      next[key] = value;
      continue;
    }

    if (ACTIVATION_OBJECT_FIELDS.has(key)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new MobileOnboardingValidationError(
          "invalid_activation_field",
          `${key} must be an object.`
        );
      }
      next[key] = value;
      continue;
    }

    if (ACTIVATION_BOOLEAN_FIELDS.has(key)) {
      if (value !== true && value !== false) {
        throw new MobileOnboardingValidationError(
          "invalid_activation_field",
          `${key} must be a boolean.`
        );
      }
      next[key] = value;
      continue;
    }

    if (value !== null && typeof value !== "string") {
      throw new MobileOnboardingValidationError(
        "invalid_activation_field",
        `${key} must be a string or null.`
      );
    }
    next[key] = normalizeString(value) || null;
  }

  return next;
}

export function sanitizeOperationsPatch(input) {
  const payload = requireObject(
    input,
    "invalid_operations_patch",
    "Operations updates must be an object."
  );
  const updates = {};

  for (const key of Object.keys(payload)) {
    if (key !== "primaryForwardNumber" && key !== "orderingSiteType") {
      throw new MobileOnboardingValidationError(
        "invalid_operations_field",
        `Unsupported operations field: ${key}.`
      );
    }
  }

  if (Object.prototype.hasOwnProperty.call(payload, "primaryForwardNumber")) {
    const rawValue = normalizeString(payload.primaryForwardNumber);
    const normalized = normalizeUsForwardNumber(rawValue);
    if (!normalized) {
      throw new MobileOnboardingValidationError(
        "invalid_forward_number",
        "Enter a valid US forwarding number."
      );
    }
    updates.primary_forward_number = normalized;
  }

  if (Object.prototype.hasOwnProperty.call(payload, "orderingSiteType")) {
    const provider = normalizeString(payload.orderingSiteType).toLowerCase();
    if (provider !== "square" && provider !== "clover") {
      throw new MobileOnboardingValidationError(
        "invalid_pos_provider",
        "Ordering site type must be Square or Clover."
      );
    }
    updates.ordering_site_type = provider;
  }

  if (Object.keys(updates).length === 0) {
    throw new MobileOnboardingValidationError(
      "empty_operations_patch",
      "At least one operations field is required."
    );
  }

  return updates;
}

export function sanitizeVerificationPatch(input) {
  const payload = requireObject(
    input,
    "invalid_verification_patch",
    "Verification updates must be an object."
  );
  const updates = {};

  for (const [inputKey, databaseKey] of Object.entries(ALLOWED_VERIFICATION_FIELDS)) {
    if (!Object.prototype.hasOwnProperty.call(payload, inputKey)) {
      continue;
    }

    let normalized = normalizeString(payload[inputKey]);

    if (inputKey === "companyType" && normalized) {
      normalized = normalized.toLowerCase();
      if (normalized !== "private" && normalized !== "public") {
        throw new MobileOnboardingValidationError(
          "invalid_company_type",
          "Company type must be private or public."
        );
      }
    }

    if (inputKey === "repEmail" && normalized) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(normalized)) {
        throw new MobileOnboardingValidationError(
          "invalid_rep_email",
          "Enter a valid representative email address."
        );
      }
      normalized = normalized.toLowerCase();
    }

    if (inputKey === "repPhone" && normalized) {
      const digits = normalized.replace(/\D/g, "");
      if (digits.length !== 10) {
        throw new MobileOnboardingValidationError(
          "invalid_rep_phone",
          "Representative phone number must contain 10 digits."
        );
      }
    }

    if (inputKey === "ein" && normalized) {
      const digits = normalized.replace(/\D/g, "");
      if (digits.length !== 9) {
        throw new MobileOnboardingValidationError(
          "invalid_ein",
          "EIN must contain 9 digits."
        );
      }
    }

    if (inputKey === "zipCode" && normalized) {
      const digits = normalized.replace(/\D/g, "");
      if (digits.length !== 5 && digits.length !== 9) {
        throw new MobileOnboardingValidationError(
          "invalid_zip_code",
          "ZIP code must contain 5 or 9 digits."
        );
      }
    }

    if (inputKey === "state" && normalized) {
      normalized = normalized.toUpperCase();
    }

    updates[databaseKey] = normalized || null;
  }

  for (const key of Object.keys(payload)) {
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_VERIFICATION_FIELDS, key)) {
      throw new MobileOnboardingValidationError(
        "invalid_verification_field",
        `Unsupported verification field: ${key}.`
      );
    }
  }

  if (Object.keys(updates).length === 0) {
    throw new MobileOnboardingValidationError(
      "empty_verification_patch",
      "At least one verification field is required."
    );
  }

  return updates;
}
