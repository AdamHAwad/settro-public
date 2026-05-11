/**
 * POS (Point of Sale) Types Configuration
 *
 * This module provides the list of available POS types and filtering logic
 * based on the NEXT_PUBLIC_ENABLED_POS_PROVIDERS environment variable.
 */

export interface PosType {
  value: string;
  label: string;
}

export type SupportedPosProvider = "square" | "clover";

export const SUPPORTED_POS_PROVIDERS: SupportedPosProvider[] = ["square", "clover"];

export const POS_PROVIDER_LABELS: Record<SupportedPosProvider, string> = {
  square: "Square",
  clover: "Clover",
};

export const POS_PROVIDER_CONFIG_KEYS: Record<SupportedPosProvider, string[]> = {
  square: [
    "square_location_id",
    "square_merchant_id",
    "square_access_token",
    "square_refresh_token",
    "square_token_expires_at",
  ],
  clover: [
    "clover_market",
    "clover_environment",
    "clover_merchant_id",
    "clover_access_token",
    "clover_refresh_token",
    "clover_token_expires_at",
    "clover_refresh_token_expires_at",
    "clover_api_access_key",
    "clover_ecom_read_payments_ok",
    "clover_ecom_read_payments_status",
    "clover_ecom_read_payments_checked_at",
    "clover_order_type_id_pickup",
    "clover_order_type_id_delivery",
  ],
};

/**
 * All available POS types in the system
 */
export const ALL_POS_TYPES: PosType[] = [
  { value: "square", label: "Square" },
  { value: "clover", label: "Clover" },
];

export function isSupportedPosProvider(value: unknown): value is SupportedPosProvider {
  return value === "square" || value === "clover";
}

export function getProviderLabel(value: SupportedPosProvider): string {
  return POS_PROVIDER_LABELS[value];
}

export function getOtherPosProvider(
  provider: SupportedPosProvider
): SupportedPosProvider {
  return provider === "square" ? "clover" : "square";
}

export function removeProviderConfigKeys(
  config: Record<string, unknown> | null | undefined,
  provider: SupportedPosProvider
): Record<string, unknown> {
  const source = config && typeof config === "object" ? { ...config } : {};

  for (const key of POS_PROVIDER_CONFIG_KEYS[provider]) {
    delete source[key];
  }

  return source;
}

/**
 * Get the list of enabled POS types based on the NEXT_PUBLIC_ENABLED_POS_PROVIDERS env var.
 *
 * @returns Array of enabled POS types. Returns all types if env var is not set.
 *
 * @example
 * // With NEXT_PUBLIC_ENABLED_POS_PROVIDERS="square"
 * getEnabledPosTypes() // Returns [{ value: "square", label: "Square" }]
 *
 * @example
 * // With NEXT_PUBLIC_ENABLED_POS_PROVIDERS not set
 * getEnabledPosTypes() // Returns all POS types
 */
export function getEnabledPosTypes(): PosType[] {
  const enabledProviders = process.env.NEXT_PUBLIC_ENABLED_POS_PROVIDERS;

  if (!enabledProviders) {
    return ALL_POS_TYPES;
  }

  const enabledList = enabledProviders.split(",").map((p) => p.trim().toLowerCase());
  return ALL_POS_TYPES.filter((pos) => enabledList.includes(pos.value));
}
