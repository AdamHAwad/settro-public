import { applyOpenRouterModelParameters } from "../openrouter-gpt54.js";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

interface OpenRouterMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface OpenRouterOptions {
  model: string;
  messages: OpenRouterMessage[];
  temperature?: number;
  maxTokens?: number;
}

function getAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BASE_URL ||
    "http://localhost:3001"
  );
}

export async function completeOpenRouterText({
  model,
  messages,
  temperature = 0.2,
  maxTokens = 900,
}: OpenRouterOptions): Promise<string> {
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured");
  }

  const response = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": getAppBaseUrl(),
      "X-Title": "Settro AI Employee",
    },
    body: JSON.stringify(applyOpenRouterModelParameters({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
    })),
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`OpenRouter error ${response.status}: ${details}`);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;

  if (typeof content === "string" && content.trim()) {
    return content.trim();
  }

  throw new Error("OpenRouter returned an empty response");
}

export async function completeOpenRouterJson<T>(
  input: OpenRouterOptions
): Promise<T> {
  const content = await completeOpenRouterText({
    ...input,
    temperature: input.temperature ?? 0.1,
  });

  let jsonString = content.trim();
  if (jsonString.startsWith("```json")) {
    jsonString = jsonString.slice(7);
  } else if (jsonString.startsWith("```")) {
    jsonString = jsonString.slice(3);
  }

  if (jsonString.endsWith("```")) {
    jsonString = jsonString.slice(0, -3);
  }

  return JSON.parse(jsonString.trim()) as T;
}
