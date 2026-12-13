import { NextRequest, NextResponse } from "next/server";
import { AiProviderError, runAiJson } from "@/lib/ai-provider";
import { resolveAiCallConfig, resolveEffectiveCredentials } from "@/lib/auth";
import { scanHighVolumeCoins } from "@/lib/coin-scanner";
import { createLogger } from "@/lib/logger";
import {
  analyzeNewsSentiment,
  fetchCryptoNews,
  type MarketNewsResult,
  type NewsHeadline,
} from "@/lib/market-news";
import {
  AiScanAnalysisSchema,
  ChartIntervalSchema,
  type AiScanAnalysis,
  type ChartInterval,
  type CryptoSymbol,
  type ScannedCoin,
} from "@/lib/schemas";

const log = createLogger("market/scan");

function formatVol(val: number): string {
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  return `$${val.toLocaleString()}`;
}

/**
 * Fetches news for the top scanned coins plus a general BTC feed, then merges
 * and de-duplicates so the AI sees coin-specific catalysts.
 */
async function fetchScanNews(coins: ScannedCoin[]): Promise<MarketNewsResult> {
  const symbols: CryptoSymbol[] = Array.from(
    new Set<CryptoSymbol>(["BTC", ...coins.slice(0, 3).map((c) => c.symbol)])
  );

  const done = log.step("fetch news", { symbols: symbols.join(",") });

  const results = await Promise.allSettled(
    symbols.map((sym) => fetchCryptoNews(sym, 8))
  );

  const seen = new Set<string>();
  const articles: NewsHeadline[] = [];
  let anyAvailable = false;
  const errors: string[] = [];

  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    if (r.value.available) anyAvailable = true;
    else if (r.value.error) errors.push(r.value.error);
    for (const a of r.value.articles) {
      const key = a.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      articles.push(a);
    }
  }

  articles.sort((a, b) => b.publishedAt - a.publishedAt);

  const finalArticles = articles.slice(0, 20);
  done({
    available: anyAvailable && finalArticles.length > 0,
    headlines: finalArticles.length,
    errors: errors.length || undefined,
  });

  return {
    articles: finalArticles,
    available: anyAvailable && finalArticles.length > 0,
    error: anyAvailable ? undefined : errors[0] ?? "No headlines available",
  };
}

function buildScanPrompt(params: {
  interval: ChartInterval;
  coins: ScannedCoin[];
  news: MarketNewsResult;
  newsSentiment: ReturnType<typeof analyzeNewsSentiment>;
}): string {
  const { interval, coins, news, newsSentiment } = params;

  const coinBlock = coins
    .slice(0, 8)
    .map(
      (c, i) =>
        `${i + 1}. ${c.symbol}/USDT — price $${c.price}, 24h ${c.changePercent24h >= 0 ? "+" : ""}${c.changePercent24h.toFixed(2)}%, vol ${formatVol(c.quoteVolume24h)}, RSI(14) ${c.rsi14 ?? "N/A"}, bias ${c.overallBias}, deterministic score ${c.score}/100 (${c.suggestedAction})`
    )
    .join("\n");

  const newsBlock = news.available
    ? news.articles
        .slice(0, 12)
        .map((a, i) => `${i + 1}. [${a.source}] ${a.title}`)
        .join("\n")
    : `Unavailable (${news.error ?? "no headlines"})`;

  return `You are a crypto market scanner analyst. Combine LIVE NEWS and TECHNICAL data to select the best trade setups.

1. TECHNICAL SCAN (${interval} candles, Binance spot+futures, ranked by volume + technical alignment):
${coinBlock}

2. LIVE CRYPTO NEWS HEADLINES (sentiment: ${newsSentiment.label.toUpperCase()}, score ${newsSentiment.score}; ${newsSentiment.bullishCount} bullish / ${newsSentiment.bearishCount} bearish / ${newsSentiment.neutralCount} neutral):
${newsBlock}

TASK:
- Identify which coins from the technical scan are supported or contradicted by the news.
- Prefer coins that have BOTH technical alignment AND a news catalyst.
- Only pick symbols that appear in the technical scan list above.
- Be cautious: if news is negative or absent, lower confidence.

Respond ONLY with valid JSON matching:
{"marketSummary":"string","newsSentiment":"bullish"|"bearish"|"neutral","picks":[{"symbol":"BTC","action":"LONG"|"SHORT"|"WATCH","confidence":number (0 to 1),"rationale":"string","newsCatalyst":"string","technicalSetup":"string","riskNote":"string"}],"avoid":["string"],"warnings":["string"]}
Include a warning that this is not financial advice.`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const limitRaw = Number(searchParams.get("limit") ?? "10");
  const limit = Math.min(
    15,
    Math.max(5, Number.isFinite(limitRaw) ? limitRaw : 10)
  );

  const intervalParsed = ChartIntervalSchema.safeParse(
    searchParams.get("interval") ?? "1h"
  );
  const interval: ChartInterval = intervalParsed.success
    ? intervalParsed.data
    : "1h";

  const extraRaw = searchParams.get("symbols") ?? "";
  const extraSymbols = extraRaw.split(",").map((s) => s.trim());

  const wantAi = searchParams.get("ai") !== "false";

  const requestStartedAt = Date.now();
  log.info("scan request", {
    limit,
    interval,
    extraSymbols: extraSymbols.join(",") || undefined,
    ai: wantAi,
  });

  try {
    const scan = await log.time(
      "technical scan",
      () => scanHighVolumeCoins({ limit, interval, extraSymbols }),
      { limit, interval }
    );
    log.info("technical scan result", {
      coins: scan.coins.length,
      best: scan.bestCoin?.symbol,
      bestScore: scan.bestCoin?.score,
      source: scan.source,
    });

    const news = await fetchScanNews(scan.coins);
    const newsSentiment = analyzeNewsSentiment(news.articles);
    const newsStatus = news.available
      ? `${news.articles.length} headlines (${newsSentiment.label})`
      : `Unavailable (${news.error ?? "no headlines"})`;
    log.info("news sentiment", {
      label: newsSentiment.label,
      score: newsSentiment.score,
      bullish: newsSentiment.bullishCount,
      bearish: newsSentiment.bearishCount,
      neutral: newsSentiment.neutralCount,
    });

    let ai: AiScanAnalysis | null = null;
    let aiProvider: string | null = null;
    let aiModelUsed: string | null = null;
    let aiError: string | null = null;

    if (wantAi) {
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
        aiError =
          "AI model not configured. Showing deterministic technical scan only.";
        log.warn("ai skipped", { reason: "no model configured" });
      } else {
        const providerLabel = aiConfig.providerLabel ?? "AI";
        aiProvider = `${providerLabel} (${aiConfig.model})`;
        const aiStartedAt = Date.now();
        try {
          const raw = await runAiJson(
            aiConfig,
            buildScanPrompt({
              interval,
              coins: scan.coins,
              news,
              newsSentiment,
            }),
            {
              timeoutMs: 20_000,
              attempts: 2,
              onModelUsed: (model) => {
                aiModelUsed = model;
                aiProvider = `${providerLabel} (${model})`;
              },
            }
          );
          log.info("ai response received", {
            model: aiModelUsed ?? aiConfig.model,
            ms: Date.now() - aiStartedAt,
          });
          const parsed = AiScanAnalysisSchema.safeParse(raw);
          if (parsed.success) {
            const validSymbols = new Set(scan.coins.map((c) => c.symbol));
            const picks = parsed.data.picks.filter((p) =>
              validSymbols.has(p.symbol)
            );
            if (picks.length > 0) {
              ai = { ...parsed.data, picks };
              log.info("ai analysis accepted", {
                picks: picks.map((p) => `${p.symbol}:${p.action}`).join(","),
                droppedPicks: parsed.data.picks.length - picks.length,
                sentiment: parsed.data.newsSentiment,
              });
            } else {
              aiError =
                "AI returned no picks matching the scanned symbols. Showing technical scan only.";
              log.warn("ai analysis rejected", {
                reason: "no picks matched scanned symbols",
                returned: parsed.data.picks.map((p) => p.symbol).join(","),
              });
            }
          } else {
            aiError =
              "AI returned an invalid scan analysis structure. Showing technical scan only.";
            log.warn("ai analysis rejected", {
              reason: "schema validation failed",
              issues: parsed.error.issues
                .slice(0, 3)
                .map((i) => `${i.path.join(".")}: ${i.message}`)
                .join("; "),
            });
          }
        } catch (err) {
          aiError =
            err instanceof AiProviderError
              ? err.message
              : "AI scan analysis failed. Showing technical scan only.";
          log.error("ai analysis failed", {
            ms: Date.now() - aiStartedAt,
            status: err instanceof AiProviderError ? err.statusCode : undefined,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    log.info("scan request complete", {
      totalMs: Date.now() - requestStartedAt,
      coins: scan.coins.length,
      ai: Boolean(ai),
      aiModel: aiModelUsed ?? undefined,
      aiError: aiError ?? undefined,
    });

    return NextResponse.json(
      {
        ...scan,
        ai,
        aiProvider,
        aiModelUsed,
        aiError,
        newsStatus,
        newsHeadlines: news.articles,
        newsSentiment,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    log.error("scan request failed", {
      totalMs: Date.now() - requestStartedAt,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Coin scanner failed: ${err.message}`
            : "Coin scanner failed.",
      },
      { status: 502 }
    );
  }
}
