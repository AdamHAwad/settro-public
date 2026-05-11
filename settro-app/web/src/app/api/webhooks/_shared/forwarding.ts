const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const WARNED_KEYS = new Set<string>();

function parseBool(value: string | undefined, fallback = false): boolean {
  if (value == null) return fallback;
  return TRUE_VALUES.has(String(value).trim().toLowerCase());
}

function warnOnce(key: string, message: string): void {
  if (WARNED_KEYS.has(key)) return;
  WARNED_KEYS.add(key);
  console.warn(message);
}

export function shouldForwardSocialWebhook(
  channel: "facebook" | "instagram",
  forwardUrl: string | undefined
): boolean {
  if (!forwardUrl) return false;

  const forwardingEnabled = parseBool(
    process.env.SOCIAL_WEBHOOK_FORWARD_ENABLED,
    false
  );
  if (!forwardingEnabled) {
    warnOnce(
      `${channel}-disabled`,
      `[${channel}] SOCIAL_WEBHOOK_FORWARD_* URL is configured but forwarding is disabled. Set SOCIAL_WEBHOOK_FORWARD_ENABLED=true to enable.`
    );
    return false;
  }

  const runtimeEnvironment = String(
    process.env.RAILWAY_ENVIRONMENT_NAME || process.env.NODE_ENV || ""
  ).toLowerCase();
  const isProduction =
    runtimeEnvironment === "production" || runtimeEnvironment === "prod";

  if (
    isProduction &&
    !parseBool(process.env.SOCIAL_WEBHOOK_FORWARD_ALLOW_IN_PRODUCTION, false)
  ) {
    warnOnce(
      `${channel}-prod-disabled`,
      `[${channel}] Blocking social webhook forwarding in production. Set SOCIAL_WEBHOOK_FORWARD_ALLOW_IN_PRODUCTION=true only if you intentionally need cross-environment forwarding.`
    );
    return false;
  }

  return true;
}
