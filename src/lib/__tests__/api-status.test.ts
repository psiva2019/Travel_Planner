import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  resolveEffectiveCredentials: vi.fn(async () => ({
    geminiApiKey: "test-key",
    geminiPredictModel: "gemini-3.5-flash-lite",
    geminiAssessModel: "gemini-3.8-flash",
    binanceApiKey: null,
    binanceApiSecret: null,
  })),
}));

import { GET } from "@/app/api/status/route";
import { IntegrationStatusSchema } from "@/lib/schemas";

describe("GET /api/status", () => {
  it("reports the configured model separately for Predict and Assess", async () => {
    const response = await GET();
    const status = IntegrationStatusSchema.parse(await response.json());

    expect(status.aiPredictProvider).toBe("Gemini (gemini-3.5-flash-lite)");
    expect(status.aiAssessmentProvider).toBe("Gemini (gemini-3.8-flash)");
  });
});
