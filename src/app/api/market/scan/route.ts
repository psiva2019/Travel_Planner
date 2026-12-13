import { NextRequest, NextResponse } from "next/server";
import { fetchWithTimeout } from "@/lib/http";
import { computeTechnicalSummary } from "@/lib/indicators";
import {
  ChartIntervalSchema,
  CryptoSymbolSchema,
  type Candle,
  type ChartInterval,
  type CryptoSymbol,
  type ScannedCoin,
} from "@/lib/schemas";

const LIQUID_BASKET: CryptoSymbol[] = [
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
  const extraSymbols = extraRaw
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(
      (s) =>
        CryptoSymbolSchema.safeParse(s).success &&
        !LIQUID_BASKET.includes(s as CryptoSymbol)
    );

  const basketPairsJson = JSON.stringify(LIQUID_BASKET.map((s) => `${s}USDT`));
  const startedAt = Date.now();

  try {
    console.info(
      `[market/scan] Starting scan interval=${interval} limit=${limit} extra=${extraSymbols.join(",") || "none"}`
    );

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
          console.warn(`[market/scan] Spot ticker skipped ${sym}USDT (HTTP ${res.status})`);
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
    const addTickers = (
      arr: Array<Record<string, string>>,
      isFutures: boolean
    ) => {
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
        // Keep higher-volume or Futures entry if not already present
        if (!existing || (isFutures && quoteVolume24h > existing.quoteVolume24h)) {
          candidateMap.set(pair, {
            pair,
            symbol: symbol as CryptoSymbol,
            price,
            changePercent24h: Number.isFinite(changePercent24h) ? changePercent24h : 0,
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
      console.error(`[market/scan] Spot basket ticker fetch failed: ${reason}`);
    }

    let futuresIncluded = false;
    if (futuresRes.status === "fulfilled" && futuresRes.value.ok) {
      const arr = (await futuresRes.value.json()) as Array<Record<string, string>>;
      addTickers(arr, true);
      futuresIncluded = true;
      console.info(`[market/scan] Merged ${arr.length} USD-M Futures tickers`);
    } else {
      const reason =
        futuresRes.status === "rejected"
          ? futuresRes.reason?.message
          : `HTTP ${futuresRes.value.status}`;
      console.warn(
        `[market/scan] Futures 24h ticker unavailable (${reason}); using Spot basket only.`
      );
    }

    for (const r of extraResults) {
      if (r.status === "fulfilled" && r.value) {
        addTickers([r.value], false);
      }
    }

    const allCandidates = Array.from(candidateMap.values());
    if (allCandidates.length === 0) {
      console.error("[market/scan] Binance returned 0 valid tickers");
      return NextResponse.json(
        { error: "Binance 24h ticker scan returned no valid symbols." },
        { status: 502 }
      );
    }

    console.info(
      `[market/scan] Fetched ${allCandidates.length} unique tickers (futures=${futuresIncluded}) in ${Date.now() - startedAt}ms`
    );

    const byVolume = [...allCandidates].sort(
      (a, b) => b.quoteVolume24h - a.quoteVolume24h
    );
    const byMover = [...allCandidates]
      .filter((t) => t.quoteVolume24h >= 10_000_000)
      .sort(
        (a, b) =>
          Math.abs(b.changePercent24h) - Math.abs(a.changePercent24h)
      );

    const selectedMap = new Map<string, RawCandidate>();
    const maxCandidates = Math.min(limit + 5, 16);
    for (const item of byVolume.slice(0, Math.ceil(limit * 0.7))) {
      selectedMap.set(item.pair, item);
    }
    for (const item of byMover) {
      if (selectedMap.size >= maxCandidates) break;
      if (!selectedMap.has(item.pair)) {
        selectedMap.set(item.pair, item);
      }
    }
    for (const item of byVolume) {
      if (selectedMap.size >= maxCandidates) break;
      if (!selectedMap.has(item.pair)) {
        selectedMap.set(item.pair, item);
      }
    }

    const topByVolume = Array.from(selectedMap.values());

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
    const bestCoin = rankedByScore[0] ?? null;

    return NextResponse.json(
      {
        scannedAt: Date.now(),
        interval,
        source: futuresIncluded ? "binance-spot+futures" : "binance-spot",
        futuresIncluded,
        coins: rankedByScore,
        bestCoin,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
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
