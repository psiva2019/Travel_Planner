import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AiProviderError,
  extractJsonFromAiText,
  inferOpenAiProviderLabel,
  normalizeOpenAiBaseUrl,
  runAiJson,
} from "@/lib/ai-provider";
import { resolveAiCallConfig } from "@/lib/auth";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ai-provider helpers", () => {
  it("normalizes OpenAI-compatible base URLs", () => {
    expect(normalizeOpenAiBaseUrl()).toBe("https://api.openai.com/v1");
    expect(normalizeOpenAiBaseUrl("https://api.deepseek.com/v1/")).toBe(
      "https://api.deepseek.com/v1"
    );
    expect(
      normalizeOpenAiBaseUrl("https://openrouter.ai/api/v1/chat/completions")
    ).toBe("https://openrouter.ai/api/v1");
  });

  it("infers readable provider labels from base URLs", () => {
    expect(inferOpenAiProviderLabel("https://api.numes.ai/v1")).toBe("Numes");
    expect(inferOpenAiProviderLabel("https://api.deepseek.com/v1")).toBe("DeepSeek");
    expect(inferOpenAiProviderLabel("https://openrouter.ai/api/v1")).toBe("OpenRouter");
    expect(inferOpenAiProviderLabel("http://localhost:11434/v1")).toBe("Local AI");
  });

  it("extracts JSON from plain text, markdown fences, and <think> reasoning blocks", () => {
    expect(extractJsonFromAiText('{"direction":"bullish"}')).toEqual({
      direction: "bullish",
    });

    const fenced = "```json\n{\"predictedChangePct\": 2.4, \"direction\": \"bullish\", \"confidence\": 0.72}\n```";
    expect(extractJsonFromAiText(fenced)).toEqual({
      predictedChangePct: 2.4,
      direction: "bullish",
      confidence: 0.72,
    });

    const withThink =
      "<think>Let me analyze RSI and MACD carefully...</think>\nHere is the result:\n{\"stance\":\"cautious\",\"riskLevel\":\"moderate\"}\nDone.";
    expect(extractJsonFromAiText(withThink)).toEqual({
      stance: "cautious",
      riskLevel: "moderate",
    });

    expect(() => extractJsonFromAiText("not json at all")).toThrow(
      AiProviderError
    );
  });

  it("calls OpenAI-compatible chat/completions and retries without response_format if unsupported", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("response_format json_object is unsupported for this model", {
          status: 400,
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          choices: [
            {
              message: {
                content:
                  "<think>reasoning</think>```json\n{\"predictedChangePct\":1.5,\"direction\":\"bullish\",\"confidence\":0.65}\n```",
              },
            },
          ],
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const parsed = await runAiJson(
      {
        provider: "openai-compatible",
        apiKey: "numes-key-123",
        baseUrl: "https://api.numes.example/v1",
        model: "deepseek-chat",
        providerLabel: "Numes",
      },
      "Predict BTC",
      { timeoutMs: 5000 }
    );

    expect(parsed).toEqual({
      predictedChangePct: 1.5,
      direction: "bullish",
      confidence: 0.65,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.numes.example/v1/chat/completions"
    );
    const firstBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    const secondBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(firstBody.response_format).toEqual({ type: "json_object" });
    expect(secondBody.response_format).toBeUndefined();
  });

  it("calls Gemini generateContent endpoint when provider is gemini", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: '{"predictedChangePct":-1.2,"direction":"bearish","confidence":0.6}' }],
            },
          },
        ],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const parsed = await runAiJson(
      {
        provider: "gemini",
        apiKey: "gem-key",
        model: "gemini-3.5-flash-lite",
        providerLabel: "Gemini",
      },
      "Predict ETH"
    );

    expect(parsed).toEqual({
      predictedChangePct: -1.2,
      direction: "bearish",
      confidence: 0.6,
    });
    expect(fetchMock.mock.calls[0][0]).toContain(
      "generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );
  });

  it("resolves AiCallConfig for both openai-compatible and legacy gemini creds", () => {
    const oaiCfg = resolveAiCallConfig(
      {
        aiProvider: "openai-compatible",
        aiApiKey: "k1",
        aiBaseUrl: "https://api.numes.ai/v1",
        aiPredictModel: "deepseek-chat",
        aiAssessModel: "qwen/qwen3-235b-a22b:free",
        aiProviderLabel: "Numes",
      },
      "predict"
    );
    expect(oaiCfg).toEqual({
      provider: "openai-compatible",
      apiKey: "k1",
      baseUrl: "https://api.numes.ai/v1",
      model: "deepseek-chat",
      providerLabel: "Numes",
    });

    const legacyGeminiCfg = resolveAiCallConfig(
      {
        geminiApiKey: "g-key",
        geminiPredictModel: "gemini-3.5-flash-lite",
        geminiAssessModel: "gemini-3.8-flash",
      },
      "assess"
    );
    expect(legacyGeminiCfg).toEqual({
      provider: "gemini",
      apiKey: "g-key",
      model: "gemini-3.8-flash",
      providerLabel: "Gemini",
    });
  });
});
