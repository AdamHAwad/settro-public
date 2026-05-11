const TRUE_ENV_VALUES = new Set(["1", "true", "yes", "on"]);

function parseBooleanEnv(
  value: string | undefined,
  fallback: boolean
): boolean {
  if (value == null) return fallback;
  return TRUE_ENV_VALUES.has(String(value).trim().toLowerCase());
}

function parseStringEnv(value: string | undefined, fallback: string): string {
  const normalized = String(value || "").trim();
  return normalized || fallback;
}

export const DEFAULT_AI_EMPLOYEE_OPENROUTER_MODEL =
  "openai/gpt-5.4-mini";
export const DEFAULT_AI_EMPLOYEE_MEMORY_MODEL =
  "google/gemini-3.1-flash-lite-preview";

export function isAiEmployeeEnabled(): boolean {
  return parseBooleanEnv(process.env.AI_EMPLOYEE_ENABLED, false);
}

export function getAiEmployeeModelConfig() {
  return {
    provider: "openrouter" as const,
    planningModel: parseStringEnv(
      process.env.AI_EMPLOYEE_OPENROUTER_MODEL,
      DEFAULT_AI_EMPLOYEE_OPENROUTER_MODEL
    ),
    memoryModel: parseStringEnv(
      process.env.AI_EMPLOYEE_MEMORY_MODEL,
      DEFAULT_AI_EMPLOYEE_MEMORY_MODEL
    ),
    hasOpenRouterKey: Boolean(
      String(process.env.OPENROUTER_API_KEY || "").trim()
    ),
  };
}
