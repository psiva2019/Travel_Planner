import { NextResponse } from "next/server";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { IntegrationStatus } from "@/lib/schemas";

export async function GET() {
  const envOnnxUrl = process.env.NEXT_PUBLIC_ONNX_MODEL_URL?.trim() || null;
  const defaultLocalModel = join(process.cwd(), "public", "models", "predictor.onnx");
  const hasDefaultModel = existsSync(defaultLocalModel);

  const onnxModelPath = envOnnxUrl ?? (hasDefaultModel ? "/models/predictor.onnx" : null);

  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";
  const aiProvider = hasGemini ? `Gemini (${geminiModel})` : hasOpenAI ? "OpenAI" : null;

  const binanceTradingConfigured = Boolean(
    process.env.BINANCE_API_KEY?.trim() && process.env.BINANCE_API_SECRET?.trim()
  );

  const status: IntegrationStatus = {
    marketApis: {
      binancePublic: true,
      coingecko: true,
    },
    onnxModelConfigured: Boolean(onnxModelPath),
    onnxModelPath,
    aiAssessmentConfigured: Boolean(aiProvider),
    aiProvider,
    binanceTradingConfigured,
  };

  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store" },
  });
}
