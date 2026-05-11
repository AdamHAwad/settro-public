function normalizeModelName(value) {
  return String(value || "").trim().toLowerCase();
}

export function isGpt54MiniModel(model) {
  const normalized = normalizeModelName(model);
  return normalized === "gpt-5.4-mini" || normalized === "openai/gpt-5.4-mini";
}

export function applyOpenRouterModelParameters(payload) {
  const nextPayload = {
    ...payload,
  };

  if (isGpt54MiniModel(nextPayload.model)) {
    delete nextPayload.temperature;
    nextPayload.reasoning = {
      effort: "low",
    };
  }

  return nextPayload;
}
