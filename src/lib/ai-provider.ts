import { fetchWithTimeout } from "./http";
import { createLogger } from "./logger";

const log = createLogger("ai-provider");

export type AiProviderType = "gemini" | "openai-compatible";

export interface AiCallConfig {
  provider: AiProviderType;
  apiKey: string;
  baseUrl?: string | null;
  model: string;
  providerLabel?: string;
  /** Ordered fallback models tried when the primary model is overloaded. */
  fallbackModels?: string[];
}

export class AiProviderError extends Error {
  statusCode: number;
  /** True when the failure is worth retrying (429/5xx/overloaded). */
  transient: boolean;
  /** Server-suggested delay before retrying, in ms. */
  retryAfterMs?: number;

  constructor(
    message: string,
    statusCode = 502,
    options?: { transient?: boolean; retryAfterMs?: number }
  ) {
    super(message);
    this.name = "AiProviderError";
    this.statusCode = statusCode;
    this.transient = options?.transient ?? false;
    this.retryAfterMs = options?.retryAfterMs;
  }
}

const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const TRANSIENT_PATTERN =
  /provider_overloaded|capacity is exhausted|overloaded|rate limit|too many requests|temporarily unavailable|try again|service unavailable/i;

export function isTransientAiFailure(status: number, body: string): boolean {
  if (TRANSIENT_STATUS.has(status)) return true;
  return TRANSIENT_PATTERN.test(body);
}

function parseRetryAfterMs(res: Response): number | undefined {
  const raw = res.headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 15_000);
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(dateMs - Date.now(), 0), 15_000);
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
 * -  thinking...</think> reasoning blocks emitted by DeepSeek-R1 / reasoning models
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

  let cleaned = trimmed.replace(/ thinking[\s\S]*?<\/think>/gi, "").trim();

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

async function executeWithRetry<T>(
  run: () => Promise<T>,
  attempts = 3,
  context?: { model?: string; provider?: string }
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const attemptNo = attempt + 1;
    try {
      log.info("attempt start", {
        attempt: `${attemptNo}/${attempts}`,
        model: context?.model,
        provider: context?.provider,
      });
      const value = await run();
      log.info("attempt success", {
        attempt: `${attemptNo}/${attempts}`,
        model: context?.model,
      });
      return value;
    } catch (err) {
      lastErr = err;
      const transient = err instanceof AiProviderError && err.transient;
      const status = err instanceof AiProviderError ? err.statusCode : undefined;
      log.warn("attempt failed", {
        attempt: `${attemptNo}/${attempts}`,
        model: context?.model,
        status,
        transient,
        error: err instanceof Error ? err.message : String(err),
      });
      if (!transient || attempt === attempts - 1) throw err;
      const backoff = Math.min(8000, 1200 * 2 ** attempt);
      const jitter = Math.floor(Math.random() * 400);
      const delay =
        err instanceof AiProviderError && err.retryAfterMs !== undefined
          ? err.retryAfterMs
          : backoff + jitter;
      log.warn("retrying after backoff", {
        attempt: `${attemptNo}/${attempts}`,
        delayMs: delay,
        source:
          err instanceof AiProviderError && err.retryAfterMs !== undefined
            ? "retry-after"
            : "exponential",
      });
      await sleep(delay);
    }
  }
  throw lastErr;
}

async function callGeminiJson(
  config: AiCallConfig,
  model: string,
  prompt: string,
  timeoutMs: number
): Promise<unknown> {
  log.info("gemini request", {
    model,
    promptChars: prompt.length,
    timeoutMs,
  });
  const startedAt = Date.now();
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`,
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
    const transient = isTransientAiFailure(res.status, errBody);
    const rateHint = transient ? " (provider busy, retrying)" : "";
    log.error("gemini response error", {
      model,
      status: res.status,
      transient,
      ms: Date.now() - startedAt,
      body: errBody,
    });
    throw new AiProviderError(
      `Gemini API (${model}) returned HTTP ${res.status}${rateHint}${errBody ? `: ${errBody.slice(0, 180)}` : ""}`,
      status,
      { transient, retryAfterMs: parseRetryAfterMs(res) }
    );
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    log.error("gemini empty response", {
      model,
      ms: Date.now() - startedAt,
    });
    throw new AiProviderError("Gemini API returned an empty response.", 502);
  }

  log.info("gemini response ok", {
    model,
    status: res.status,
    ms: Date.now() - startedAt,
    responseChars: text.length,
  });
  return extractJsonFromAiText(text);
}

async function callOpenAiCompatibleJson(
  config: AiCallConfig,
  model: string,
  prompt: string,
  timeoutMs: number,
  temperature: number
): Promise<unknown> {
  const baseUrl = normalizeOpenAiBaseUrl(config.baseUrl);
  const endpoint = `${baseUrl}/chat/completions`;
  const label = config.providerLabel ?? inferOpenAiProviderLabel(baseUrl);
  const startedAt = Date.now();

  log.info("openai-compatible request", {
    provider: label,
    model,
    endpoint,
    promptChars: prompt.length,
    timeoutMs,
    temperature,
  });

  const sendRequest = async (includeResponseFormat: boolean) => {
    const body: Record<string, unknown> = {
      model,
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
      log.warn("response_format unsupported, retrying without it", {
        provider: label,
        model,
        status: res.status,
      });
      res = await sendRequest(false);
    } else {
      const transient = isTransientAiFailure(res.status, firstErr);
      throw new AiProviderError(
        `${label} (${model}) returned HTTP ${res.status}${firstErr ? `: ${firstErr.slice(0, 180)}` : ""}`,
        res.status,
        { transient, retryAfterMs: parseRetryAfterMs(res) }
      );
    }
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    const status = res.status >= 400 ? res.status : 502;
    const transient = isTransientAiFailure(res.status, errBody);
    const rateHint = transient ? " (provider busy, retrying)" : "";
    log.error("openai-compatible response error", {
      provider: label,
      model,
      status: res.status,
      transient,
      ms: Date.now() - startedAt,
      body: errBody,
    });
    throw new AiProviderError(
      `${label} (${model}) returned HTTP ${res.status}${rateHint}${errBody ? `: ${errBody.slice(0, 180)}` : ""}`,
      status,
      { transient, retryAfterMs: parseRetryAfterMs(res) }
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
    log.error("openai-compatible empty response", {
      provider: label,
      model,
      ms: Date.now() - startedAt,
    });
    throw new AiProviderError(
      `${label} (${model}) returned an empty response.`,
      502
    );
  }

  log.info("openai-compatible response ok", {
    provider: label,
    model,
    status: res.status,
    ms: Date.now() - startedAt,
    responseChars: text.length,
  });
  return extractJsonFromAiText(text);
}

export async function runAiJson(
  config: AiCallConfig,
  prompt: string,
  options?: {
    timeoutMs?: number;
    temperature?: number;
    attempts?: number;
    /** Called with the model that actually produced the response. */
    onModelUsed?: (model: string) => void;
  }
): Promise<unknown> {
  const timeoutMs = options?.timeoutMs ?? 20_000;
  const temperature = options?.temperature ?? 0.2;
  const attempts = options?.attempts ?? 3;

  const models = [
    config.model,
    ...(config.fallbackModels ?? []).filter(
      (m) => m && m.trim() && m.trim() !== config.model
    ),
  ];

  const providerLabel = config.providerLabel ?? config.provider;
  const startedAt = Date.now();
  log.info("runAiJson start", {
    provider: providerLabel,
    primaryModel: config.model,
    fallbackModels: models.length > 1 ? models.slice(1).join(",") : undefined,
    attemptsPerModel: attempts,
    timeoutMs,
    promptChars: prompt.length,
  });

  let lastErr: unknown;
  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const isFallback = i > 0;
    if (isFallback) {
      log.warn("switching to fallback model", {
        model,
        index: `${i + 1}/${models.length}`,
      });
    }
    try {
      const result = await executeWithRetry(
        () =>
          config.provider === "gemini"
            ? callGeminiJson(config, model, prompt, timeoutMs)
            : callOpenAiCompatibleJson(
                config,
                model,
                prompt,
                timeoutMs,
                temperature
              ),
        attempts,
        { model, provider: providerLabel }
      );
      options?.onModelUsed?.(model);
      log.info("runAiJson success", {
        provider: providerLabel,
        model,
        usedFallback: isFallback,
        totalMs: Date.now() - startedAt,
      });
      return result;
    } catch (err) {
      lastErr = err;
      const transient = err instanceof AiProviderError && err.transient;
      log.warn("model failed", {
        model,
        transient,
        status: err instanceof AiProviderError ? err.statusCode : undefined,
        remainingModels: models.length - i - 1,
      });
      if (!transient) {
        log.error("runAiJson aborted (non-transient error)", {
          model,
          totalMs: Date.now() - startedAt,
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    }
  }

  log.error("runAiJson exhausted all models", {
    provider: providerLabel,
    models: models.join(","),
    totalMs: Date.now() - startedAt,
    error: lastErr instanceof Error ? lastErr.message : String(lastErr),
  });
  throw lastErr;
}
