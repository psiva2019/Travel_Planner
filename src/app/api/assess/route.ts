import { NextRequest, NextResponse } from "next/server";
import { resolveEffectiveCredentials } from "@/lib/auth";
import { fetchWithTimeout } from "@/lib/http";
import {
  fetchBinanceBalanceSizing,
  type BinanceBalanceSizing,
} from "@/lib/binance-account";
import {
  computeExperimentalBaselinePrediction,
  computeSupportResistanceAndLevels,
  computeTechnicalSummary,
} from "@/lib/indicators";
import { fetchMarketData, MarketDataError } from "@/lib/market-data";
import {
  analyzeNewsSentiment,
  fetchCryptoNews,
  type MarketNewsResult,
  type NewsSentiment,
} from "@/lib/market-news";
import {
  AssessmentRequestSchema,
  AssessmentResultSchema,
  type AssessmentResult,
  type Candle,
  type CryptoSymbol,
  type MarketTicker,
  type TechnicalSummary,
} from "@/lib/schemas";

function deriveMarketContext(
  ticker: MarketTicker,
  candles: Candle[],
  tech: TechnicalSummary
) {
  const rangeSpan = Math.max(ticker.high24h - ticker.low24h, 1e-8);
  const rangePosition24hPct = Number(
    (((ticker.price - ticker.low24h) / rangeSpan) * 100).toFixed(1)
  );

  const recent = candles.slice(-5);
  const prior = candles.slice(-10, -5);
  const recentAvg =
    recent.reduce((acc, c) => acc + c.close, 0) / Math.max(recent.length, 1);
  const priorAvg =
    prior.length > 0
      ? prior.reduce((acc, c) => acc + c.close, 0) / prior.length
      : recentAvg;
  const candleMomentumPct = Number(
    (((recentAvg - priorAvg) / Math.max(priorAvg, 1e-8)) * 100).toFixed(2)
  );

  const volatilityAtrPct =
    tech.atr14 !== null && ticker.price > 0
      ? Number(((tech.atr14 / ticker.price) * 100).toFixed(2))
      : null;

  let marketState = "Range-Bound / Neutral";
  if (tech.rsi14 !== null && tech.rsi14 >= 70) {
    marketState = "Overbought / Extended Upside";
  } else if (tech.rsi14 !== null && tech.rsi14 <= 30) {
    marketState = "Oversold / Extended Downside";
  } else if (volatilityAtrPct !== null && volatilityAtrPct > 2.5) {
    marketState = `High Volatility (${tech.overallBias})`;
  } else if (tech.overallBias === "bullish" && candleMomentumPct > 0.25) {
    marketState = "Uptrend / Bullish Momentum";
  } else if (tech.overallBias === "bearish" && candleMomentumPct < -0.25) {
    marketState = "Downtrend / Bearish Momentum";
  }

  return {
    marketState,
    chartMetrics: {
      rangePosition24hPct,
      candleMomentumPct,
      volatilityAtrPct,
      rsi14: tech.rsi14 !== null ? Number(tech.rsi14.toFixed(1)) : null,
      overallBias: tech.overallBias,
    },
  };
}

function buildRuleBasedAssessment(
  symbol: CryptoSymbol,
  sourceUsed: "binance" | "coingecko",
  price: number,
  summary: TechnicalSummary,
  context: ReturnType<typeof deriveMarketContext>,
  news: MarketNewsResult,
  newsSentiment: NewsSentiment,
  predictionDetails: NonNullable<AssessmentResult["predictionDetails"]>,
  accountSizing: BinanceBalanceSizing,
  tradePlan: NonNullable<AssessmentResult["tradePlan"]>,
  missingAiNotice: string
): AssessmentResult {
  const stance: AssessmentResult["stance"] =
    summary.overallBias === "bullish" && newsSentiment.label !== "bearish"
      ? "favorable"
      : summary.overallBias === "bearish" && newsSentiment.label !== "bullish"
        ? "unfavorable"
        : "cautious";

  const atr = summary.atr14 ?? price * 0.015;

  const atrPct = (atr / price) * 100;
  const riskLevel: AssessmentResult["riskLevel"] =
    atrPct > 2.5 ? "high" : atrPct > 1.2 ? "moderate" : "low";

  const lowZone = Number((price - atr * 0.6).toFixed(2));
  const highZone = Number((price + atr * 0.25).toFixed(2));
  const invalidationPrice = Number(
    Math.max(0.01, price - atr * 1.8).toFixed(2)
  );

  const keyFactors = [
    ...summary.signals
      .slice(0, 3)
      .map((s) => `${s.name}: ${s.value} — ${s.interpretation}`),
    `News Sentiment: ${newsSentiment.label.toUpperCase()} (${newsSentiment.bullishCount} bull / ${newsSentiment.bearishCount} bear / ${newsSentiment.neutralCount} neutral)`,
    `Prediction (${predictionDetails.horizon}): ${predictionDetails.direction.toUpperCase()} $${predictionDetails.predictedPrice.toLocaleString()} (${predictionDetails.predictedChangePct >= 0 ? "+" : ""}${predictionDetails.predictedChangePct}%)`,
    `Limit ${tradePlan.side} @ $${tradePlan.limitEntryPrice.toLocaleString()} (Support $${tradePlan.support.toLocaleString()} / Resistance $${tradePlan.resistance.toLocaleString()}) · TP $${tradePlan.takeProfitPrice.toLocaleString()} · SL $${tradePlan.stopLossPrice.toLocaleString()} (${tradePlan.riskRewardRatio}R)`,
    `Account Sizing: ${accountSizing.note}`,
  ];

  return {
    symbol,
    sourceUsed,
    updatedAt: Date.now(),
    mode: "rule-based",
    stance,
    riskLevel,
    marketState: context.marketState,
    chartMetrics: context.chartMetrics,
    newsHeadlines: news.articles,
    newsSentiment,
    predictionDetails,
    tradePlan,
    accountSizing: {
      available: accountSizing.available,
      marketType: accountSizing.marketType,
      availableUsdt: accountSizing.availableUsdt,
      allocationPct: accountSizing.allocationPct,
      allocatedUsdt: accountSizing.allocatedUsdt,
      suggestedQty: accountSizing.suggestedQty,
      note: accountSizing.note,
    },
    newsStatus: news.available
      ? `Loaded ${news.articles.length} live headlines`
      : news.error ?? "News feed unavailable",
    summary: `Quantitative assessment for ${symbol} (${summary.timeframe} candles from ${sourceUsed}) in state "${context.marketState}": ${summary.bullishCount} bullish, ${summary.bearishCount} bearish technical signals, ${newsSentiment.label} news sentiment, ${predictionDetails.direction} ${predictionDetails.horizon} forecast. ${accountSizing.note}`,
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

  const {
    symbol,
    source,
    interval,
    horizon,
    marketType,
    allocationPct,
    leverage,
    latestPrediction,
    scannerContext,
  } = parsed.data;

  try {
    const [market, news, accountSizing] = await Promise.all([
      fetchMarketData(symbol, source, interval),
      fetchCryptoNews(symbol, 5),
      fetchBinanceBalanceSizing(marketType, symbol, allocationPct, leverage),
    ]);
    const tech = computeTechnicalSummary(symbol, interval, market.candles);
    const context = deriveMarketContext(market.ticker, market.candles, tech);
    const newsSentiment = analyzeNewsSentiment(news.articles);
    const baselinePred = computeExperimentalBaselinePrediction(
      symbol,
      horizon,
      market.candles
    );
    const predictionDetails = latestPrediction ?? {
      horizon: baselinePred.horizon,
      direction: baselinePred.direction,
      predictedPrice: baselinePred.predictedPrice,
      predictedChangePct: baselinePred.predictedChangePct,
      confidence: baselinePred.confidence,
      modelLabel: baselinePred.modelLabel,
    };
    const newsStatus = news.available
      ? `Loaded ${news.articles.length} live headlines`
      : news.error ?? "News feed unavailable";

    const techScore =
      tech.overallBias === "bullish" ? 1 : tech.overallBias === "bearish" ? -1 : 0;
    const newsScore =
      newsSentiment.label === "bullish"
        ? 1
        : newsSentiment.label === "bearish"
          ? -1
          : 0;
    const predScore =
      predictionDetails.direction === "bullish"
        ? 1
        : predictionDetails.direction === "bearish"
          ? -1
          : 0;
    const combinedBias = techScore + newsScore + predScore;
    const preliminarySide: "BUY" | "SELL" =
      combinedBias < 0 ||
      (combinedBias === 0 && context.chartMetrics.candleMomentumPct < 0)
        ? "SELL"
        : "BUY";
    const tradePlan = computeSupportResistanceAndLevels(
      market.candles,
      market.ticker.price,
      preliminarySide,
      tech,
      interval
    );

    const creds = await resolveEffectiveCredentials();
    const geminiKey = creds.geminiApiKey;
    const geminiModel = creds.geminiAssessModel;
    const openAiKey = process.env.OPENAI_API_KEY?.trim();

    if (!geminiKey && !openAiKey) {
      const result = buildRuleBasedAssessment(
        symbol,
        market.sourceUsed,
        market.ticker.price,
        tech,
        context,
        news,
        newsSentiment,
        predictionDetails,
        accountSizing,
        tradePlan,
        "External AI API key (GEMINI_API_KEY / OPENAI_API_KEY) is not configured. Showing transparent rule-based technical assessment."
      );
      return NextResponse.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const newsBlock = news.available
      ? news.articles.map((a, i) => `${i + 1}. [${a.source}] ${a.title}`).join("\n")
      : `Unavailable (${news.error ?? "no headlines"})`;

    const prompt = `You are a cautious crypto market analyst. Assess ${symbol} entry conditions using ALL four inputs below:

1. CURRENT MARKET STATE (${market.sourceUsed}):
- Price: $${market.ticker.price}
- 24h Change: ${market.ticker.changePercent24h.toFixed(2)}%
- 24h High/Low: $${market.ticker.high24h} / $${market.ticker.low24h}
- 24h Range Position: ${context.chartMetrics.rangePosition24hPct}%
- Market State: ${context.marketState}

2. CHART METRICS & TECHNICALS (${interval} candles):
- Overall Bias: ${tech.overallBias} (Bullish: ${tech.bullishCount}, Bearish: ${tech.bearishCount}, Neutral: ${tech.neutralCount})
- Recent Candle Momentum: ${context.chartMetrics.candleMomentumPct}%
- RSI(14): ${tech.rsi14?.toFixed(1) ?? "N/A"}
- MACD Histogram: ${tech.macd?.histogram.toFixed(2) ?? "N/A"}
- EMA(20): ${tech.ema20?.toFixed(2) ?? "N/A"} | SMA(50): ${tech.sma50?.toFixed(2) ?? "N/A"}
- Bollinger Width: ${tech.bollinger?.bandwidthPct.toFixed(2) ?? "N/A"}%
- ATR(14): ${tech.atr14?.toFixed(2) ?? "N/A"} (${context.chartMetrics.volatilityAtrPct ?? "N/A"}%)

3. RECENT MARKET NEWS & SENTIMENT (${newsSentiment.label.toUpperCase()}, score ${newsSentiment.score}):
- Counts: ${newsSentiment.bullishCount} bullish / ${newsSentiment.bearishCount} bearish / ${newsSentiment.neutralCount} neutral
${newsBlock}

4. EXPERIMENTAL PREDICTION DETAILS (${predictionDetails.modelLabel}):
- Horizon: ${predictionDetails.horizon}
- Direction: ${predictionDetails.direction}
- Target Price: $${predictionDetails.predictedPrice} (${predictionDetails.predictedChangePct >= 0 ? "+" : ""}${predictionDetails.predictedChangePct}%)
- Model Score: ${Math.round(predictionDetails.confidence * 100)}%

5. USER BINANCE ACCOUNT & POSITION SIZING (${accountSizing.marketType}):
- ${accountSizing.note}
- Tailor entry guidance to this exact available balance and ${accountSizing.allocationPct}% allocation (${accountSizing.suggestedQty} ${symbol} / $${accountSizing.allocatedUsdt} USDT). If balance is $0 or below Binance minimum notional, explicitly advise not entering until funded.

6. CHART SUPPORT / RESISTANCE & LIMIT BRACKET LEVELS:
- Suggested Direction: ${tradePlan.side} (LIMIT entry only, not market)
- Support: $${tradePlan.support} | Resistance: $${tradePlan.resistance}
- Limit Entry: $${tradePlan.limitEntryPrice} | Stop Loss: $${tradePlan.stopLossPrice} | Take Profit: $${tradePlan.takeProfitPrice} (${tradePlan.riskRewardRatio}:1 R:R)${
      scannerContext
        ? `\n\n7. BINANCE HIGH-VOLUME SCANNER KNOWLEDGE:\n- Current Top Pick: ${scannerContext.bestSymbol} (Score ${scannerContext.bestScore}/100, ${scannerContext.bestBias})\n- High-Volume Leaders: ${scannerContext.topSummary}`
        : ""
    }

Respond ONLY with valid JSON matching:
{"stance":"favorable"|"cautious"|"unfavorable","riskLevel":"low"|"moderate"|"high","summary":"string","entryZone":{"low":number,"high":number},"invalidationPrice":number,"keyFactors":["string"],"warnings":["string"]}
Include a warning that this is not financial advice.`;

    if (geminiKey) {
      let res: Response | null = null;
      try {
        res = await fetchWithTimeout(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: "application/json" },
            }),
          },
          6500
        );
      } catch {
        res = null;
      }

      if (!res || !res.ok) {
        const statusLabel = res ? `HTTP ${res.status}` : "No response";
        const fallback = buildRuleBasedAssessment(
          symbol,
          market.sourceUsed,
          market.ticker.price,
          tech,
          context,
          news,
          newsSentiment,
          predictionDetails,
          accountSizing,
          tradePlan,
          `Configured Gemini assessment model (${geminiModel}) returned ${statusLabel}. Showing rule-based technical assessment instead.`
        );
        return NextResponse.json(fallback);
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        try {
          const candidate = AssessmentResultSchema.safeParse({
            ...JSON.parse(text),
            symbol,
            sourceUsed: market.sourceUsed,
            updatedAt: Date.now(),
            mode: "ai",
            modelName: geminiModel,
            marketState: context.marketState,
            chartMetrics: context.chartMetrics,
            newsHeadlines: news.articles,
            newsSentiment,
            predictionDetails,
            tradePlan,
            accountSizing: {
              available: accountSizing.available,
              marketType: accountSizing.marketType,
              availableUsdt: accountSizing.availableUsdt,
              allocationPct: accountSizing.allocationPct,
              allocatedUsdt: accountSizing.allocatedUsdt,
              suggestedQty: accountSizing.suggestedQty,
              note: accountSizing.note,
            },
            newsStatus,
          });
          if (candidate.success) {
            const alignedSide: "BUY" | "SELL" =
              candidate.data.stance === "unfavorable"
                ? "SELL"
                : candidate.data.stance === "favorable"
                  ? "BUY"
                  : tradePlan.side;
            const finalPlan =
              alignedSide !== tradePlan.side
                ? computeSupportResistanceAndLevels(
                    market.candles,
                    market.ticker.price,
                    alignedSide,
                    tech,
                    interval
                  )
                : tradePlan;
            return NextResponse.json({
              ...candidate.data,
              tradePlan: finalPlan,
            });
          }
        } catch {
          // Malformed AI JSON falls through to rule-based fallback
        }
      }
    }

    if (openAiKey) {
      const res = await fetchWithTimeout(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openAiKey}`,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            response_format: { type: "json_object" },
            messages: [{ role: "user", content: prompt }],
          }),
        },
        8000
      );

      if (!res.ok) {
        const fallback = buildRuleBasedAssessment(
          symbol,
          market.sourceUsed,
          market.ticker.price,
          tech,
          context,
          news,
          newsSentiment,
          predictionDetails,
          accountSizing,
          tradePlan,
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
          marketState: context.marketState,
          chartMetrics: context.chartMetrics,
          newsHeadlines: news.articles,
          newsSentiment,
          predictionDetails,
          tradePlan,
          accountSizing: {
            available: accountSizing.available,
            marketType: accountSizing.marketType,
            availableUsdt: accountSizing.availableUsdt,
            allocationPct: accountSizing.allocationPct,
            allocatedUsdt: accountSizing.allocatedUsdt,
            suggestedQty: accountSizing.suggestedQty,
            note: accountSizing.note,
          },
          newsStatus,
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
      context,
      news,
      newsSentiment,
      predictionDetails,
      accountSizing,
      tradePlan,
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
