import { NextResponse } from "next/server";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveAiCallConfig, resolveEffectiveCredentials } from "@/lib/auth";
import type { IntegrationStatus } from "@/lib/schemas";

export async function GET() {
  const envOnnxUrl = process.env.NEXT_PUBLIC_ONNX_MODEL_URL?.trim() || null;
  const defaultLocalModel = join(process.cwd(), "public", "models", "predictor.onnx");
  const hasDefaultModel = existsSync(defaultLocalModel);
  const onnxModelPath = envOnnxUrl ?? (hasDefaultModel ? "/models/predictor.onnx" : null);

  const creds = await resolveEffectiveCredentials();
  const predictConfig = resolveAiCallConfig(creds, "predict");
  const assessConfig = resolveAiCallConfig(creds, "assess");

  const aiPredictProvider = predictConfig
    ? `${predictConfig.providerLabel ?? "AI"} (${predictConfig.model})`
    : null;
  const aiAssessmentProvider = assessConfig
    ? `${assessConfig.providerLabel ?? "AI"} (${assessConfig.model})`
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
