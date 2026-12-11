import {
  type Candle,
  type ChartInterval,
  type CryptoSymbol,
  type MarketDataResponse,
  type MarketSource,
  type MarketTicker,
} from "./schemas";

const BINANCE_PAIRS: Record<CryptoSymbol, string> = {
  BTC: "BTCUSDT",
  ETH: "ETHUSDT",
};

const COINGECKO_IDS: Record<CryptoSymbol, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
};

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

export async function fetchBinanceMarket(
  symbol: CryptoSymbol,
  interval: ChartInterval
): Promise<{ ticker: MarketTicker; candles: Candle[] }> {
  const pair = BINANCE_PAIRS[symbol];
  const tickerUrl = `https://api.binance.com/api/v3/ticker/24hr?symbol=${pair}`;
  const klinesUrl = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${interval}&limit=120`;

  const [tickerRes, klinesRes] = await Promise.all([
    fetch(tickerUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    }),
    fetch(klinesUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    }),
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

export async function fetchCoinGeckoMarket(
  symbol: CryptoSymbol,
  interval: ChartInterval
): Promise<{ ticker: MarketTicker; candles: Candle[] }> {
  const id = COINGECKO_IDS[symbol];
  const days = COINGECKO_DAYS[interval];
  const marketUrl = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${id}&price_change_percentage=24h`;
  const ohlcUrl = `https://api.coingecko.com/api/v3/coins/${id}/ohlc?vs_currency=usd&days=${days}`;

  const [marketRes, ohlcRes] = await Promise.all([
    fetch(marketUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    }),
    fetch(ohlcUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    }),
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
 * In "auto" mode, tries Binance Public first and falls back to CoinGecko if Binance is unavailable.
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
      fallbackUsed: false,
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
      fallbackUsed: false,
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
