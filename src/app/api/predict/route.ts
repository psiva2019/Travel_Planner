import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveEffectiveCredentials } from "@/lib/auth";
import { fetchWithTimeout } from "@/lib/http";
import { computeTechnicalSummary } from "@/lib/indicators";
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

const GeminiPredictOutputSchema = z.object({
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

  const creds = await resolveEffectiveCredentials();
  const geminiKey = creds.geminiApiKey;
  if (!geminiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured." },
      { status: 400 }
    );
  }

  const geminiModel = creds.geminiPredictModel;
  const { symbol, horizon, source, interval, scannerContext } = parsed.data;

  try {
    const market = await fetchMarketData(symbol, source, interval);
    const tech = computeTechnicalSummary(symbol, interval, market.candles);
    const entryPrice = market.ticker.price;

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

    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      },
      10000
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return NextResponse.json(
        {
          error: `Gemini API (${geminiModel}) returned HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 180)}` : ""}`,
        },
        { status: res.status >= 400 ? res.status : 502 }
      );
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return NextResponse.json(
        { error: "Gemini API returned an empty prediction response." },
        { status: 502 }
      );
    }

    const outParsed = GeminiPredictOutputSchema.safeParse(JSON.parse(text));
    if (!outParsed.success) {
      return NextResponse.json(
        { error: "Gemini API returned invalid prediction JSON structure." },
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

    const record: PredictionRecord = {
      id: `gem_${now}_${Math.random().toString(36).slice(2, 8)}`,
      symbol,
      horizon,
      createdAt: now,
      targetAt: now + HORIZON_MS[horizon],
      entryPrice,
      predictedPrice,
      predictedChangePct,
      direction: outParsed.data.direction,
      confidence: Number(outParsed.data.confidence.toFixed(2)),
      modelType: "gemini",
      modelLabel: `Gemini Experimental (${geminiModel})`,
      outcomeStatus: "pending",
    };

    return NextResponse.json(record, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof MarketDataError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode ?? 502 }
      );
    }
    return NextResponse.json(
      { error: "Unexpected error running Gemini prediction." },
      { status: 500 }
    );
  }
}
