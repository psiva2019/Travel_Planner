import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AiProviderError, runAiJson } from "@/lib/ai-provider";
import { resolveAiCallConfig, resolveEffectiveCredentials } from "@/lib/auth";
import { computeTechnicalSummary } from "@/lib/indicators";
import { createLogger } from "@/lib/logger";
import { fetchMarketData, MarketDataError } from "@/lib/market-data";
import {
  ChartIntervalSchema,
  CryptoSymbolSchema,
  DirectionSchema,
  HORIZON_MS,
  HorizonSchema,
  MarketSourceSchema,
  ScannerContextSchema,
  type PredictionRecord,
} from "@/lib/schemas";

const PredictRequestSchema = z.object({
  symbol: CryptoSymbolSchema,
  horizon: HorizonSchema,
  source: MarketSourceSchema.default("auto"),
  interval: ChartIntervalSchema.default("1h"),
  scannerContext: ScannerContextSchema.optional(),
});

const log = createLogger("api/predict");

const AiPredictOutputSchema = z.object({
  predictedChangePct: z.number().min(-25).max(25),
  direction: DirectionSchema,
  confidence: z.number().min(0.1).max(0.95),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = PredictRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid prediction request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const requestStartedAt = Date.now();
  const { symbol, horizon, source, interval, scannerContext } = parsed.data;
  log.info("predict request", {
    symbol,
    horizon,
    source,
    interval,
    hasScannerContext: Boolean(scannerContext),
  });

  const creds = await resolveEffectiveCredentials();
  const aiConfig = resolveAiCallConfig(creds, "predict");
  log.info("ai config resolved", {
    configured: Boolean(aiConfig),
    provider: aiConfig?.providerLabel,
    model: aiConfig?.model,
    fallbacks: aiConfig?.fallbackModels?.join(","),
    credentialSource: creds.source,
  });
  if (!aiConfig) {
    log.warn("predict aborted", { reason: "no AI model configured" });
    return NextResponse.json(
      {
        error:
          "AI API key is not configured. Configure AI_API_KEY (or GEMINI_API_KEY) in Settings or server env.",
      },
      { status: 400 }
    );
  }

  try {
    const market = await log.time(
      "fetch market data",
      () => fetchMarketData(symbol, source, interval),
      { symbol, source, interval }
    );
    const tech = computeTechnicalSummary(symbol, interval, market.candles);
    const entryPrice = market.ticker.price;
    log.info("market data ready", {
      sourceUsed: market.sourceUsed,
      candles: market.candles.length,
      price: entryPrice,
      bias: tech.overallBias,
      rsi14: tech.rsi14 !== null ? Number(tech.rsi14.toFixed(1)) : null,
    });

    const scannerBlock = scannerContext
      ? `\nBinance Volume Scanner Context:\n- Top Pick: ${scannerContext.bestSymbol} (Score ${scannerContext.bestScore}/100, ${scannerContext.bestBias})\n- Top High-Volume Leaders: ${scannerContext.topSummary}`
      : "";

    const prompt = `You are generating an experimental crypto short-term forecast for ${symbol} over horizon ${horizon}.
Live data (${market.sourceUsed}):
Price: $${entryPrice}
24h Change: ${market.ticker.changePercent24h.toFixed(2)}%
RSI(14): ${tech.rsi14?.toFixed(1) ?? "N/A"}
MACD Histogram: ${tech.macd?.histogram.toFixed(2) ?? "N/A"}
EMA(20): ${tech.ema20?.toFixed(2) ?? "N/A"}
ATR(14): ${tech.atr14?.toFixed(2) ?? "N/A"}
Technical Bias: ${tech.overallBias}${scannerBlock}

Respond ONLY with JSON:
{"predictedChangePct": number (-25 to 25), "direction": "bullish"|"bearish"|"neutral", "confidence": number (0.1 to 0.95)}`;

    log.info("ai prompt built", { promptChars: prompt.length });
    let modelUsed = aiConfig.model;
    const aiStartedAt = Date.now();
    const rawAi = await runAiJson(aiConfig, prompt, {
      timeoutMs: 25_000,
      onModelUsed: (model) => {
        modelUsed = model;
      },
    });
    log.info("ai response received", {
      model: modelUsed,
      ms: Date.now() - aiStartedAt,
    });
    const outParsed = AiPredictOutputSchema.safeParse(rawAi);
    if (!outParsed.success) {
      log.warn("ai output rejected", {
        reason: "schema validation failed",
        issues: outParsed.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      });
      return NextResponse.json(
        {
          error: `${aiConfig.providerLabel ?? aiConfig.provider} (${aiConfig.model}) returned invalid prediction JSON structure.`,
        },
        { status: 502 }
      );
    }

    const now = Date.now();
    const predictedChangePct = Number(
      outParsed.data.predictedChangePct.toFixed(2)
    );
    const predictedPrice = Number(
      (entryPrice * (1 + predictedChangePct / 100)).toFixed(2)
    );

    const isGemini = aiConfig.provider === "gemini";
    const providerLabel = aiConfig.providerLabel ?? "AI";
    const record: PredictionRecord = {
      id: `${isGemini ? "gem" : "ai"}_${now}_${Math.random().toString(36).slice(2, 8)}`,
      symbol,
      horizon,
      createdAt: now,
      targetAt: now + HORIZON_MS[horizon],
      entryPrice,
      predictedPrice,
      predictedChangePct,
      direction: outParsed.data.direction,
      confidence: Number(outParsed.data.confidence.toFixed(2)),
      modelType: isGemini ? "gemini" : "openai-compatible",
      modelLabel: isGemini
        ? `Gemini Experimental (${modelUsed})`
        : `${providerLabel} (${modelUsed})`,
      outcomeStatus: "pending",
    };

    log.info("predict complete", {
      model: modelUsed,
      direction: record.direction,
      predictedChangePct: record.predictedChangePct,
      confidence: record.confidence,
      totalMs: Date.now() - requestStartedAt,
    });

    return NextResponse.json(record, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    log.error("predict failed", {
      totalMs: Date.now() - requestStartedAt,
      status: err instanceof AiProviderError ? err.statusCode : undefined,
      error: err instanceof Error ? err.message : String(err),
    });
    if (err instanceof AiProviderError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof MarketDataError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode ?? 502 }
      );
    }
    return NextResponse.json(
      { error: "Unexpected error running AI prediction." },
      { status: 500 }
    );
  }
}
