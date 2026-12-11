import { NextRequest, NextResponse } from "next/server";
import { computeTechnicalSummary } from "@/lib/indicators";
import { fetchMarketData, MarketDataError } from "@/lib/market-data";
import {
  AssessmentRequestSchema,
  AssessmentResultSchema,
  type AssessmentResult,
} from "@/lib/schemas";

function buildRuleBasedAssessment(
  symbol: "BTC" | "ETH",
  sourceUsed: "binance" | "coingecko",
  price: number,
  summary: ReturnType<typeof computeTechnicalSummary>,
  missingAiNotice: string
): AssessmentResult {
  const atr = summary.atr14 ?? price * 0.015;
  const stance: AssessmentResult["stance"] =
    summary.overallBias === "bullish"
      ? "favorable"
      : summary.overallBias === "bearish"
        ? "unfavorable"
        : "cautious";

  const atrPct = (atr / price) * 100;
  const riskLevel: AssessmentResult["riskLevel"] =
    atrPct > 2.5 ? "high" : atrPct > 1.2 ? "moderate" : "low";

  const lowZone = Number((price - atr * 0.6).toFixed(2));
  const highZone = Number((price + atr * 0.25).toFixed(2));
  const invalidationPrice = Number(
    Math.max(0.01, price - atr * 1.8).toFixed(2)
  );

  const keyFactors = summary.signals
    .slice(0, 4)
    .map((s) => `${s.name}: ${s.value} — ${s.interpretation}`);

  return {
    symbol,
    sourceUsed,
    updatedAt: Date.now(),
    mode: "rule-based",
    stance,
    riskLevel,
    summary: `Quantitative technical assessment for ${symbol} (${summary.timeframe} candles from ${sourceUsed}) shows ${summary.bullishCount} bullish, ${summary.bearishCount} bearish, and ${summary.neutralCount} neutral signals.`,
    entryZone: { low: lowZone, high: highZone },
    invalidationPrice,
    keyFactors,
    warnings: [
      missingAiNotice,
      "Informational analysis only — not financial advice or a trade recommendation.",
    ],
  };
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = AssessmentRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid assessment request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { symbol, source, interval } = parsed.data;

  try {
    const market = await fetchMarketData(symbol, source, interval);
    const tech = computeTechnicalSummary(symbol, interval, market.candles);

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const openAiKey = process.env.OPENAI_API_KEY?.trim();

    if (!geminiKey && !openAiKey) {
      const result = buildRuleBasedAssessment(
        symbol,
        market.sourceUsed,
        market.ticker.price,
        tech,
        "External AI API key (GEMINI_API_KEY / OPENAI_API_KEY) is not configured. Showing transparent rule-based technical assessment."
      );
      return NextResponse.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const prompt = `You are a cautious crypto market analyst. Analyze ${symbol} using this live market snapshot from ${market.sourceUsed}:
Price: $${market.ticker.price}
24h Change: ${market.ticker.changePercent24h.toFixed(2)}%
24h High/Low: $${market.ticker.high24h} / $${market.ticker.low24h}
Technical Bias (${interval}): ${tech.overallBias} (Bullish: ${tech.bullishCount}, Bearish: ${tech.bearishCount}, Neutral: ${tech.neutralCount})
RSI(14): ${tech.rsi14?.toFixed(1) ?? "N/A"}
EMA(20): ${tech.ema20?.toFixed(2) ?? "N/A"}
SMA(50): ${tech.sma50?.toFixed(2) ?? "N/A"}
ATR(14): ${tech.atr14?.toFixed(2) ?? "N/A"}

Respond ONLY with valid JSON matching:
{"stance":"favorable"|"cautious"|"unfavorable","riskLevel":"low"|"moderate"|"high","summary":"string","entryZone":{"low":number,"high":number},"invalidationPrice":number,"keyFactors":["string"],"warnings":["string"]}
Include a warning that this is not financial advice.`;

    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        }
      );

      if (!res.ok) {
        const fallback = buildRuleBasedAssessment(
          symbol,
          market.sourceUsed,
          market.ticker.price,
          tech,
          `Gemini API returned HTTP ${res.status}. Fell back to rule-based technical assessment.`
        );
        return NextResponse.json(fallback);
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        const candidate = AssessmentResultSchema.safeParse({
          ...JSON.parse(text),
          symbol,
          sourceUsed: market.sourceUsed,
          updatedAt: Date.now(),
          mode: "ai",
          modelName: "gemini-2.0-flash",
        });
        if (candidate.success) {
          return NextResponse.json(candidate.data);
        }
      }
    }

    if (openAiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: prompt }],
        }),
      });

      if (!res.ok) {
        const fallback = buildRuleBasedAssessment(
          symbol,
          market.sourceUsed,
          market.ticker.price,
          tech,
          `OpenAI API returned HTTP ${res.status}. Fell back to rule-based technical assessment.`
        );
        return NextResponse.json(fallback);
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = json.choices?.[0]?.message?.content;
      if (text) {
        const candidate = AssessmentResultSchema.safeParse({
          ...JSON.parse(text),
          symbol,
          sourceUsed: market.sourceUsed,
          updatedAt: Date.now(),
          mode: "ai",
          modelName: "gpt-4o-mini",
        });
        if (candidate.success) {
          return NextResponse.json(candidate.data);
        }
      }
    }

    const fallback = buildRuleBasedAssessment(
      symbol,
      market.sourceUsed,
      market.ticker.price,
      tech,
      "AI response could not be parsed cleanly. Showing rule-based technical assessment."
    );
    return NextResponse.json(fallback);
  } catch (err) {
    if (err instanceof MarketDataError) {
      return NextResponse.json(
        { error: err.message, source: err.source },
        { status: err.statusCode ?? 502 }
      );
    }
    return NextResponse.json(
      { error: "Assessment failed due to an unexpected server error." },
      { status: 500 }
    );
  }
}
