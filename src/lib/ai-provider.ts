import { fetchWithTimeout } from "./http";

export type AiProviderType = "gemini" | "openai-compatible";

export interface AiCallConfig {
  provider: AiProviderType;
  apiKey: string;
  baseUrl?: string | null;
  model: string;
  providerLabel?: string;
}

export class AiProviderError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "AiProviderError";
    this.statusCode = statusCode;
  }
}

export function normalizeOpenAiBaseUrl(baseUrl?: string | null): string {
  const trimmed = baseUrl?.trim();
  if (!trimmed) return "https://api.openai.com/v1";
  let cleaned = trimmed.replace(/\/+$/, "");
  if (cleaned.endsWith("/chat/completions")) {
    cleaned = cleaned.slice(0, -"/chat/completions".length);
  }
  return cleaned || "https://api.openai.com/v1";
}

export function inferOpenAiProviderLabel(baseUrl?: string | null): string {
  const normalized = normalizeOpenAiBaseUrl(baseUrl).toLowerCase();
  if (normalized.includes("numes")) return "Numes";
  if (normalized.includes("deepseek")) return "DeepSeek";
  if (normalized.includes("openrouter")) return "OpenRouter";
  if (normalized.includes("groq")) return "Groq";
  if (normalized.includes("together")) return "Together";
  if (normalized.includes("fireworks")) return "Fireworks";
  if (normalized.includes("localhost") || normalized.includes("127.0.0.1")) {
    return "Local AI";
  }
  if (normalized.includes("api.openai.com")) return "OpenAI";
  try {
    const host = new URL(normalized).hostname;
    return host || "OpenAI-Compatible";
  } catch {
    return "OpenAI-Compatible";
  }
}

/**
 * Extracts and parses a JSON object from model output, handling:
 * - <think>...</think> reasoning blocks emitted by DeepSeek-R1 / reasoning models
 * - ```json ... ``` markdown code fences
 * - Leading/trailing prose around a JSON object
 */
export function extractJsonFromAiText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AiProviderError("AI provider returned an empty response.", 502);
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    // Continue to cleanup passes
  }

  let cleaned = trimmed
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();

  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    // Continue to brace-slice fallback
  }

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const slice = cleaned.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(slice);
    } catch {
      // Fall through to error
    }
  }

  throw new AiProviderError("AI provider returned invalid JSON structure.", 502);
}

async function callGeminiJson(
  config: AiCallConfig,
  prompt: string,
  timeoutMs: number
): Promise<unknown> {
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    },
    timeoutMs
  );

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    const status = res.status >= 400 ? res.status : 502;
    const rateHint =
      res.status === 429 ? " (rate limit reached, retry shortly)" : "";
    throw new AiProviderError(
      `Gemini API (${config.model}) returned HTTP ${res.status}${rateHint}${errBody ? `: ${errBody.slice(0, 180)}` : ""}`,
      status
    );
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new AiProviderError(
      "Gemini API returned an empty response.",
      502
    );
  }

  return extractJsonFromAiText(text);
}

async function callOpenAiCompatibleJson(
  config: AiCallConfig,
  prompt: string,
  timeoutMs: number,
  temperature: number
): Promise<unknown> {
  const baseUrl = normalizeOpenAiBaseUrl(config.baseUrl);
  const endpoint = `${baseUrl}/chat/completions`;
  const label = config.providerLabel ?? inferOpenAiProviderLabel(baseUrl);

  const sendRequest = async (includeResponseFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: config.model,
      temperature,
      messages: [
        {
          role: "system",
          content:
            "You are a precise crypto market analysis assistant. Respond ONLY with a valid JSON object matching the user's schema, with no markdown or extra commentary.",
        },
        { role: "user", content: prompt },
      ],
    };
    if (includeResponseFormat) {
      body.response_format = { type: "json_object" };
    }

    return fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
      },
      timeoutMs
    );
  };

  let res = await sendRequest(true);
  // Some open-source / custom endpoints reject response_format: { type: "json_object" }
  if (res.status === 400 || res.status === 422) {
    const firstErr = await res.text().catch(() => "");
    if (/response_format|json_object|unsupported/i.test(firstErr)) {
      res = await sendRequest(false);
    } else {
      throw new AiProviderError(
        `${label} (${config.model}) returned HTTP ${res.status}${firstErr ? `: ${firstErr.slice(0, 180)}` : ""}`,
        res.status
      );
    }
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    const status = res.status >= 400 ? res.status : 502;
    const rateHint =
      res.status === 429 ? " (rate limit reached, retry shortly)" : "";
    throw new AiProviderError(
      `${label} (${config.model}) returned HTTP ${res.status}${rateHint}${errBody ? `: ${errBody.slice(0, 180)}` : ""}`,
      status
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }>;
      };
    }>;
  };
  const rawContent = json.choices?.[0]?.message?.content;
  const text = Array.isArray(rawContent)
    ? rawContent
        .map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
    : rawContent;

  if (!text) {
    throw new AiProviderError(
      `${label} (${config.model}) returned an empty response.`,
      502
    );
  }

  return extractJsonFromAiText(text);
}

export async function runAiJson(
  config: AiCallConfig,
  prompt: string,
  options?: { timeoutMs?: number; temperature?: number }
): Promise<unknown> {
  const timeoutMs = options?.timeoutMs ?? 20_000;
  const temperature = options?.temperature ?? 0.2;

  if (config.provider === "gemini") {
    return callGeminiJson(config, prompt, timeoutMs);
  }
  return callOpenAiCompatibleJson(config, prompt, timeoutMs, temperature);
}
