import { fetchWithTimeout } from "./http";
import { computeTechnicalSummary } from "./indicators";
import { createLogger } from "./logger";
import {
  CryptoSymbolSchema,
  type Candle,
  type ChartInterval,
  type CryptoSymbol,
  type ScannedCoin,
} from "./schemas";

const log = createLogger("coin-scanner");

export const LIQUID_BASKET: CryptoSymbol[] = [
  "BTC",
  "ETH",
  "SOL",
  "BNB",
  "XRP",
  "DOGE",
  "ADA",
  "AVAX",
  "LINK",
  "TON",
  "SUI",
  "TRX",
  "DOT",
  "NEAR",
  "LTC",
  "UNI",
  "ARB",
  "OP",
  "APT",
  "PEPE",
];

export interface ScanOptions {
  limit: number;
  interval: ChartInterval;
  extraSymbols?: string[];
}

export interface ScanResult {
  scannedAt: number;
  interval: ChartInterval;
  source: string;
  futuresIncluded: boolean;
  coins: ScannedCoin[];
  bestCoin: ScannedCoin | null;
}

function scoreCoinSetup(params: {
  volumeRank: number;
  totalRanked: number;
  changePct: number;
  rsi14: number | null;
  overallBias: "bullish" | "bearish" | "neutral";
  bullishCount: number;
  bearishCount: number;
  atrPct: number | null;
}): {
  score: number;
  suggestedAction: "LONG" | "SHORT" | "WATCH";
  reason: string;
} {
  const {
    volumeRank,
    totalRanked,
    changePct,
    rsi14,
    overallBias,
    bullishCount,
    bearishCount,
    atrPct,
  } = params;

  const liquidityScore = Math.round(
    35 * (1 - volumeRank / Math.max(totalRanked, 1))
  );
  const signalSpread = Math.abs(bullishCount - bearishCount);
  const alignmentScore = Math.min(
    35,
    signalSpread * 8 + (overallBias !== "neutral" ? 10 : 0)
  );

  let rsiScore = 10;
  if (rsi14 !== null) {
    if (overallBias === "bullish" && rsi14 >= 42 && rsi14 <= 66) rsiScore = 20;
    else if (overallBias === "bearish" && rsi14 >= 34 && rsi14 <= 58)
      rsiScore = 20;
    else if (rsi14 >= 75 || rsi14 <= 25) rsiScore = 5;
    else rsiScore = 13;
  }

  const volScore =
    atrPct !== null && atrPct >= 0.4 && atrPct <= 3.5 ? 10 : 5;

  const score = Math.min(
    100,
    Math.max(10, liquidityScore + alignmentScore + rsiScore + volScore)
  );

  let suggestedAction: "LONG" | "SHORT" | "WATCH" = "WATCH";
  if (overallBias === "bullish" && score >= 55) suggestedAction = "LONG";
  else if (overallBias === "bearish" && score >= 55) suggestedAction = "SHORT";

  const reason = `${overallBias.toUpperCase()} (${bullishCount}B/${bearishCount}S), RSI ${rsi14 !== null ? rsi14.toFixed(1) : "N/A"}, 24h ${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%`;

  return { score, suggestedAction, reason };
}

/**
 * Deterministic high-volume scanner: ranks Binance Spot + USD-M Futures USDT
 * pairs by 24h quote volume and technical alignment. No AI involved.
 */
export async function scanHighVolumeCoins(
  opts: ScanOptions
): Promise<ScanResult> {
  const { limit, interval } = opts;
  const extraSymbols = (opts.extraSymbols ?? [])
    .map((s) => s.trim().toUpperCase())
    .filter(
      (s) =>
        CryptoSymbolSchema.safeParse(s).success &&
        !LIQUID_BASKET.includes(s as CryptoSymbol)
    );

  const basketPairsJson = JSON.stringify(LIQUID_BASKET.map((s) => `${s}USDT`));
  const startedAt = Date.now();

  log.info("scan start", {
    interval,
    limit,
    extraSymbols: extraSymbols.join(",") || "none",
    basketSize: LIQUID_BASKET.length,
  });

  const [basketRes, futuresRes, ...extraResults] = await Promise.allSettled([
    fetchWithTimeout(
      `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(basketPairsJson)}`,
      { cache: "no-store", headers: { Accept: "application/json" } },
      8000
    ),
    fetchWithTimeout(
      "https://fapi.binance.com/fapi/v1/ticker/24hr",
      { cache: "no-store", headers: { Accept: "application/json" } },
      3500
    ),
    ...extraSymbols.map(async (sym) => {
      const res = await fetchWithTimeout(
        `https://api.binance.com/api/v3/ticker/24hr?symbol=${sym}USDT`,
        { cache: "no-store", headers: { Accept: "application/json" } },
        5000
      );
      if (!res.ok) {
        log.warn("spot ticker skipped", {
          pair: `${sym}USDT`,
          status: res.status,
        });
        return null;
      }
      return (await res.json()) as Record<string, string>;
    }),
  ]);

  type RawCandidate = {
    pair: string;
    symbol: CryptoSymbol;
    price: number;
    changePercent24h: number;
    quoteVolume24h: number;
    high24h: number;
    low24h: number;
    isFutures: boolean;
  };

  const candidateMap = new Map<string, RawCandidate>();
  const addTickers = (arr: Array<Record<string, string>>, isFutures: boolean) => {
    for (const t of arr) {
      const pair = String(t.symbol ?? "").toUpperCase();
      if (!/^[A-Z0-9]{2,14}USDT$/.test(pair)) continue;
      const symbol = pair.replace(/USDT$/, "");
      if (!CryptoSymbolSchema.safeParse(symbol).success) continue;
      const price = Number(t.lastPrice);
      const changePercent24h = Number(t.priceChangePercent);
      const quoteVolume24h = Number(t.quoteVolume);
      const high24h = Number(t.highPrice);
      const low24h = Number(t.lowPrice);
      if (
        !Number.isFinite(price) ||
        price <= 0 ||
        !Number.isFinite(quoteVolume24h) ||
        quoteVolume24h <= 0
      ) {
        continue;
      }
      const existing = candidateMap.get(pair);
      if (!existing || (isFutures && quoteVolume24h > existing.quoteVolume24h)) {
        candidateMap.set(pair, {
          pair,
          symbol: symbol as CryptoSymbol,
          price,
          changePercent24h: Number.isFinite(changePercent24h)
            ? changePercent24h
            : 0,
          quoteVolume24h,
          high24h: Number.isFinite(high24h) ? high24h : price,
          low24h: Number.isFinite(low24h) ? low24h : price,
          isFutures,
        });
      }
    }
  };

  if (basketRes.status === "fulfilled" && basketRes.value.ok) {
    const arr = (await basketRes.value.json()) as Array<Record<string, string>>;
    addTickers(arr, false);
  } else {
    const reason =
      basketRes.status === "rejected"
        ? basketRes.reason?.message
        : `HTTP ${basketRes.value.status}`;
    log.error("spot basket ticker fetch failed", { reason });
  }

  let futuresIncluded = false;
  if (futuresRes.status === "fulfilled" && futuresRes.value.ok) {
    const arr = (await futuresRes.value.json()) as Array<Record<string, string>>;
    addTickers(arr, true);
    futuresIncluded = true;
    log.info("futures tickers merged", { count: arr.length });
  } else {
    const reason =
      futuresRes.status === "rejected"
        ? futuresRes.reason?.message
        : `HTTP ${futuresRes.value.status}`;
    log.warn("futures ticker unavailable, using spot only", { reason });
  }

  for (const r of extraResults) {
    if (r.status === "fulfilled" && r.value) {
      addTickers([r.value], false);
    }
  }

  const allCandidates = Array.from(candidateMap.values());
  if (allCandidates.length === 0) {
    throw new Error("Binance 24h ticker scan returned no valid symbols.");
  }

  log.info("tickers fetched", {
    unique: allCandidates.length,
    futuresIncluded,
    ms: Date.now() - startedAt,
  });

  const byVolume = [...allCandidates].sort(
    (a, b) => b.quoteVolume24h - a.quoteVolume24h
  );
  const byMover = [...allCandidates]
    .filter((t) => t.quoteVolume24h >= 10_000_000)
    .sort((a, b) => Math.abs(b.changePercent24h) - Math.abs(a.changePercent24h));

  const selectedMap = new Map<string, RawCandidate>();
  const maxCandidates = Math.min(limit + 5, 16);
  for (const item of byVolume.slice(0, Math.ceil(limit * 0.7))) {
    selectedMap.set(item.pair, item);
  }
  for (const item of byMover) {
    if (selectedMap.size >= maxCandidates) break;
    if (!selectedMap.has(item.pair)) selectedMap.set(item.pair, item);
  }
  for (const item of byVolume) {
    if (selectedMap.size >= maxCandidates) break;
    if (!selectedMap.has(item.pair)) selectedMap.set(item.pair, item);
  }

  const topByVolume = Array.from(selectedMap.values());
  log.info("candidates selected", {
    selected: topByVolume.length,
    byVolume: byVolume.length,
    movers: byMover.length,
  });

  const klineStartedAt = Date.now();
  const klineResults = await Promise.allSettled(
    topByVolume.map(async (item) => {
      const base = item.isFutures
        ? "https://fapi.binance.com/fapi/v1/klines"
        : "https://api.binance.com/api/v3/klines";
      const res = await fetchWithTimeout(
        `${base}?symbol=${item.pair}&interval=${interval}&limit=60`,
        { cache: "no-store" },
        6000
      );
      if (!res.ok) return [] as Candle[];
      const raw = (await res.json()) as Array<Array<string | number>>;
      return raw.map((k) => ({
        time: Math.floor(Number(k[0]) / 1000),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }));
    })
  );

  const klinesOk = klineResults.filter(
    (r) => r.status === "fulfilled" && r.value.length > 0
  ).length;
  log.info("klines fetched", {
    requested: topByVolume.length,
    withCandles: klinesOk,
    ms: Date.now() - klineStartedAt,
  });

  const coins: ScannedCoin[] = topByVolume.map((item, idx) => {
    const kRes = klineResults[idx];
    const candles = kRes.status === "fulfilled" ? kRes.value : [];
    const tech = computeTechnicalSummary(item.symbol, interval, candles);
    const atrPct =
      tech.atr14 !== null && item.price > 0
        ? (tech.atr14 / item.price) * 100
        : null;

    const scored = scoreCoinSetup({
      volumeRank: idx,
      totalRanked: topByVolume.length,
      changePct: item.changePercent24h,
      rsi14: tech.rsi14,
      overallBias: tech.overallBias,
      bullishCount: tech.bullishCount,
      bearishCount: tech.bearishCount,
      atrPct,
    });

    return {
      symbol: item.symbol,
      pair: item.pair,
      price: item.price,
      changePercent24h: item.changePercent24h,
      quoteVolume24h: item.quoteVolume24h,
      high24h: item.high24h,
      low24h: item.low24h,
      rsi14: tech.rsi14 !== null ? Number(tech.rsi14.toFixed(1)) : null,
      overallBias: tech.overallBias,
      score: scored.score,
      suggestedAction: scored.suggestedAction,
      reason: scored.reason,
    };
  });

  const rankedByScore = [...coins]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  log.info("scan complete", {
    ranked: rankedByScore.length,
    best: rankedByScore[0]?.symbol,
    bestScore: rankedByScore[0]?.score,
    totalMs: Date.now() - startedAt,
  });

  return {
    scannedAt: Date.now(),
    interval,
    source: futuresIncluded ? "binance-spot+futures" : "binance-spot",
    futuresIncluded,
    coins: rankedByScore,
    bestCoin: rankedByScore[0] ?? null,
  };
}
