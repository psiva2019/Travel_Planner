import { describe, expect, it, vi } from "vitest";
import type { EffectiveCredentials } from "@/lib/auth";

const { mockResolveCreds } = vi.hoisted(() => ({
  mockResolveCreds: vi.fn<() => Promise<Partial<EffectiveCredentials>>>(),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    resolveEffectiveCredentials: mockResolveCreds,
  };
});

import { GET } from "@/app/api/status/route";
import { IntegrationStatusSchema } from "@/lib/schemas";

describe("GET /api/status", () => {
  it("reports the configured Gemini model separately for Predict and Assess", async () => {
    mockResolveCreds.mockResolvedValueOnce({
      geminiApiKey: "test-key",
      geminiPredictModel: "gemini-3.5-flash-lite",
      geminiAssessModel: "gemini-3.8-flash",
      binanceApiKey: null,
      binanceApiSecret: null,
    });

    const response = await GET();
    const status = IntegrationStatusSchema.parse(await response.json());

    expect(status.aiPredictProvider).toBe("Gemini (gemini-3.5-flash-lite)");
    expect(status.aiAssessmentProvider).toBe("Gemini (gemini-3.8-flash)");
  });

  it("reports configured OpenAI-compatible (Numes/DeepSeek) models separately for Predict and Assess", async () => {
    mockResolveCreds.mockResolvedValueOnce({
      aiProvider: "openai-compatible",
      aiApiKey: "numes-key",
      aiBaseUrl: "https://api.numes.ai/v1",
      aiPredictModel: "deepseek-chat",
      aiAssessModel: "amazon/ergo-1.0:free",
      aiProviderLabel: "Numes",
      geminiApiKey: null,
      binanceApiKey: null,
      binanceApiSecret: null,
    });

    const response = await GET();
    const status = IntegrationStatusSchema.parse(await response.json());

    expect(status.aiPredictProvider).toBe("Numes (deepseek-chat)");
    expect(status.aiAssessmentProvider).toBe("Numes (amazon/ergo-1.0:free)");
    expect(status.aiAssessmentConfigured).toBe(true);
  });
});
