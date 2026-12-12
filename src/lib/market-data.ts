import { fetchWithTimeout } from "./http";
import {
  getCoinMeta,
  type Candle,
  type ChartInterval,
  type CryptoSymbol,
  type MarketDataResponse,
  type MarketSource,
  type MarketTicker,
} from "./schemas";

const COINGECKO_DAYS: Record<ChartInterval, string> = {
  "15m": "1",
  "1h": "7",
  "4h": "14",
  "1d": "90",
};

export class MarketDataError extends Error {
  constructor(
    message: string,
    public readonly source: "binance" | "coingecko" | "all",
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "MarketDataError";
  }
}

type BinanceMarketResult = {
  ticker: MarketTicker;
  candles: Candle[];
  fallbackUsed?: boolean;
  fallbackReason?: string;
};

async function fetchBinanceMarketFromEndpoints(
  symbol: CryptoSymbol,
  interval: ChartInterval,
  baseUrl: string
): Promise<{ ticker: MarketTicker; candles: Candle[] }> {
  const pair = getCoinMeta(symbol).binancePair;
  const tickerUrl = `${baseUrl}/ticker/24hr?symbol=${pair}`;
  const klinesUrl = `${baseUrl}/klines?symbol=${pair}&interval=${interval}&limit=120`;

  const [tickerRes, klinesRes] = await Promise.all([
    fetchWithTimeout(
      tickerUrl,
      { cache: "no-store", headers: { Accept: "application/json" } },
      8000
    ),
    fetchWithTimeout(
      klinesUrl,
      { cache: "no-store", headers: { Accept: "application/json" } },
      8000
    ),
  ]);

  if (!tickerRes.ok) {
    throw new MarketDataError(
      `Binance ticker request failed with HTTP ${tickerRes.status}`,
      "binance",
      tickerRes.status
    );
  }
  if (!klinesRes.ok) {
    throw new MarketDataError(
      `Binance klines request failed with HTTP ${klinesRes.status}`,
      "binance",
      klinesRes.status
    );
  }

  const rawTicker = (await tickerRes.json()) as Record<string, string>;
  const rawKlines = (await klinesRes.json()) as Array<Array<string | number>>;

  const price = Number(rawTicker.lastPrice);
  const change24h = Number(rawTicker.priceChange);
  const changePercent24h = Number(rawTicker.priceChangePercent);
  const high24h = Number(rawTicker.highPrice);
  const low24h = Number(rawTicker.lowPrice);
  const volume24h = Number(rawTicker.volume);
  const quoteVolume24h = Number(rawTicker.quoteVolume);

  if (!Number.isFinite(price) || price <= 0) {
    throw new MarketDataError("Invalid Binance ticker payload", "binance");
  }

  const candles: Candle[] = rawKlines
    .map((k) => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    }))
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        c.time > 0 &&
        Number.isFinite(c.open) &&
        Number.isFinite(c.high) &&
        Number.isFinite(c.low) &&
        Number.isFinite(c.close) &&
        c.close > 0
    );

  if (candles.length === 0) {
    throw new MarketDataError("Binance returned no valid candles", "binance");
  }

  return {
    ticker: {
      symbol,
      pair,
      price,
      change24h,
      changePercent24h,
      high24h,
      low24h,
      volume24h,
      quoteVolume24h,
      updatedAt: Date.now(),
      source: "binance",
    },
    candles,
  };
}

export async function fetchBinanceMarket(
  symbol: CryptoSymbol,
  interval: ChartInterval
): Promise<BinanceMarketResult> {
  try {
    return await fetchBinanceMarketFromEndpoints(
      symbol,
      interval,
      "https://api.binance.com/api/v3"
    );
  } catch (spotErr) {
    const spotReason =
      spotErr instanceof Error ? spotErr.message : "Binance Spot unavailable";

    try {
      const futures = await fetchBinanceMarketFromEndpoints(
        symbol,
        interval,
        "https://fapi.binance.com/fapi/v1"
      );
      return {
        ...futures,
        fallbackUsed: true,
        fallbackReason: `Binance Spot unavailable (${spotReason}); used Binance Futures.`,
      };
    } catch (futuresErr) {
      const futuresReason =
        futuresErr instanceof Error
          ? futuresErr.message
          : "Binance Futures unavailable";
      const statusCode =
        futuresErr instanceof MarketDataError
          ? futuresErr.statusCode
          : spotErr instanceof MarketDataError
            ? spotErr.statusCode
            : undefined;
      throw new MarketDataError(
        `Binance Spot and Futures unavailable. Spot: ${spotReason}. Futures: ${futuresReason}`,
        "binance",
        statusCode
      );
    }
  }
}

export async function fetchCoinGeckoMarket(
  symbol: CryptoSymbol,
  interval: ChartInterval
): Promise<{ ticker: MarketTicker; candles: Candle[] }> {
  const id = getCoinMeta(symbol).coingeckoId;
  const days = COINGECKO_DAYS[interval];
  const marketUrl = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${id}&price_change_percentage=24h`;
  const ohlcUrl = `https://api.coingecko.com/api/v3/coins/${id}/ohlc?vs_currency=usd&days=${days}`;

  const [marketRes, ohlcRes] = await Promise.all([
    fetchWithTimeout(
      marketUrl,
      { cache: "no-store", headers: { Accept: "application/json" } },
      8000
    ),
    fetchWithTimeout(
      ohlcUrl,
      { cache: "no-store", headers: { Accept: "application/json" } },
      8000
    ),
  ]);

  if (!marketRes.ok) {
    throw new MarketDataError(
      `CoinGecko market request failed with HTTP ${marketRes.status}`,
      "coingecko",
      marketRes.status
    );
  }
  if (!ohlcRes.ok) {
    throw new MarketDataError(
      `CoinGecko OHLC request failed with HTTP ${ohlcRes.status}`,
      "coingecko",
      ohlcRes.status
    );
  }

  const marketArr = (await marketRes.json()) as Array<Record<string, unknown>>;
  const rawOhlc = (await ohlcRes.json()) as Array<[number, number, number, number, number]>;
  const item = marketArr[0];
  if (!item) {
    throw new MarketDataError("CoinGecko returned empty market array", "coingecko");
  }

  const price = Number(item.current_price);
  const change24h = Number(item.price_change_24h ?? 0);
  const changePercent24h = Number(item.price_change_percentage_24h ?? 0);
  const high24h = Number(item.high_24h ?? price);
  const low24h = Number(item.low_24h ?? price);
  const quoteVolume24h = Number(item.total_volume ?? 0);
  const volume24h = price > 0 ? quoteVolume24h / price : 0;

  if (!Number.isFinite(price) || price <= 0) {
    throw new MarketDataError("Invalid CoinGecko price payload", "coingecko");
  }

  const candles: Candle[] = rawOhlc
    .map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: 0,
    }))
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        c.time > 0 &&
        Number.isFinite(c.close) &&
        c.close > 0
    );

  if (candles.length === 0) {
    throw new MarketDataError("CoinGecko returned no valid OHLC candles", "coingecko");
  }

  return {
    ticker: {
      symbol,
      pair: `${symbol}/USD`,
      price,
      change24h,
      changePercent24h,
      high24h,
      low24h,
      volume24h,
      quoteVolume24h,
      updatedAt: Date.now(),
      source: "coingecko",
    },
    candles,
  };
}

/**
 * Fetches live market data from the requested source.
 * Binance tries Spot first, then Futures; "auto" falls back to CoinGecko if both fail.
 * Never fabricates or returns mock data on failure.
 */
export async function fetchMarketData(
  symbol: CryptoSymbol,
  source: MarketSource = "auto",
  interval: ChartInterval = "1h"
): Promise<MarketDataResponse> {
  if (source === "binance") {
    const data = await fetchBinanceMarket(symbol, interval);
    return {
      ...data,
      sourceUsed: "binance",
      fallbackUsed: data.fallbackUsed ?? false,
    };
  }

  if (source === "coingecko") {
    const data = await fetchCoinGeckoMarket(symbol, interval);
    return {
      ...data,
      sourceUsed: "coingecko",
      fallbackUsed: false,
    };
  }

  // "auto": try Binance first, fallback to CoinGecko
  try {
    const data = await fetchBinanceMarket(symbol, interval);
    return {
      ...data,
      sourceUsed: "binance",
      fallbackUsed: data.fallbackUsed ?? false,
    };
  } catch (binanceErr) {
    const binanceReason =
      binanceErr instanceof Error ? binanceErr.message : "Binance unavailable";
    try {
      const data = await fetchCoinGeckoMarket(symbol, interval);
      return {
        ...data,
        sourceUsed: "coingecko",
        fallbackUsed: true,
        fallbackReason: binanceReason,
      };
    } catch (cgErr) {
      const cgReason =
        cgErr instanceof Error ? cgErr.message : "CoinGecko unavailable";
      throw new MarketDataError(
        `All live market sources failed. Binance: ${binanceReason}. CoinGecko: ${cgReason}`,
        "all",
        502
      );
    }
  }
}
