import { NextResponse } from "next/server";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveEffectiveCredentials } from "@/lib/auth";
import type { IntegrationStatus } from "@/lib/schemas";

export async function GET() {
  const envOnnxUrl = process.env.NEXT_PUBLIC_ONNX_MODEL_URL?.trim() || null;
  const defaultLocalModel = join(process.cwd(), "public", "models", "predictor.onnx");
  const hasDefaultModel = existsSync(defaultLocalModel);
  const onnxModelPath = envOnnxUrl ?? (hasDefaultModel ? "/models/predictor.onnx" : null);

  const creds = await resolveEffectiveCredentials();
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasGemini = Boolean(creds.geminiApiKey);
  const aiPredictProvider = hasGemini
    ? `Gemini (${creds.geminiPredictModel})`
    : hasOpenAI
      ? "OpenAI"
      : null;
  const aiAssessmentProvider = hasGemini
    ? `Gemini (${creds.geminiAssessModel})`
    : hasOpenAI
      ? "OpenAI"
      : null;

  const binanceTradingConfigured = Boolean(
    creds.binanceApiKey && creds.binanceApiSecret
  );

  const status: IntegrationStatus = {
    marketApis: {
      binancePublic: true,
      coingecko: true,
    },
    onnxModelConfigured: Boolean(onnxModelPath),
    onnxModelPath,
    aiAssessmentConfigured: Boolean(aiAssessmentProvider),
    aiPredictProvider,
    aiAssessmentProvider,
    binanceTradingConfigured,
  };

  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store" },
  });
}
