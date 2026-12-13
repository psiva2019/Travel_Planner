import { z } from "zod";

export const CryptoSymbolSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,12}$/, "Symbol must be 2–12 alphanumeric characters");
export type CryptoSymbol = z.infer<typeof CryptoSymbolSchema>;

export const ALL_SUPPORTED_SYMBOLS: CryptoSymbol[] = [
  "BTC",
  "ETH",
  "SOL",
  "BNB",
  "XRP",
  "ADA",
  "DOGE",
  "AVAX",
  "LINK",
  "TON",
  "RIVER",
];

export const COIN_CATALOG: Record<
  string,
  { name: string; coingeckoId: string; binancePair: string; newsTag: string }
> = {
  BTC: { name: "Bitcoin", coingeckoId: "bitcoin", binancePair: "BTCUSDT", newsTag: "bitcoin" },
  ETH: { name: "Ethereum", coingeckoId: "ethereum", binancePair: "ETHUSDT", newsTag: "ethereum" },
  SOL: { name: "Solana", coingeckoId: "solana", binancePair: "SOLUSDT", newsTag: "solana" },
  BNB: { name: "BNB", coingeckoId: "binancecoin", binancePair: "BNBUSDT", newsTag: "bnb" },
  XRP: { name: "XRP", coingeckoId: "ripple", binancePair: "XRPUSDT", newsTag: "xrp" },
  ADA: { name: "Cardano", coingeckoId: "cardano", binancePair: "ADAUSDT", newsTag: "cardano" },
  DOGE: { name: "Dogecoin", coingeckoId: "dogecoin", binancePair: "DOGEUSDT", newsTag: "dogecoin" },
  AVAX: { name: "Avalanche", coingeckoId: "avalanche-2", binancePair: "AVAXUSDT", newsTag: "avalanche" },
  LINK: { name: "Chainlink", coingeckoId: "chainlink", binancePair: "LINKUSDT", newsTag: "chainlink" },
  TON: { name: "Toncoin", coingeckoId: "the-open-network", binancePair: "TONUSDT", newsTag: "toncoin" },
  RIVER: { name: "River", coingeckoId: "river", binancePair: "RIVERUSDT", newsTag: "river" },
};

export function getCoinMeta(symbol: string) {
  const upper = symbol.trim().toUpperCase();
  return (
    COIN_CATALOG[upper] ?? {
      name: upper,
      coingeckoId: upper.toLowerCase(),
      binancePair: `${upper}USDT`,
      newsTag: upper.toLowerCase(),
    }
  );
}

export const HorizonSchema = z.enum(["1h", "4h", "24h", "7d"]);
export type Horizon = z.infer<typeof HorizonSchema>;

export const RefreshIntervalSchema = z.enum(["15s", "30s", "60s", "5m", "manual"]);
export type RefreshInterval = z.infer<typeof RefreshIntervalSchema>;

export const NewsRefreshIntervalSchema = z.enum(["1m", "5m", "15m", "30m", "manual"]);
export type NewsRefreshInterval = z.infer<typeof NewsRefreshIntervalSchema>;

export const MarketSourceSchema = z.enum(["auto", "binance", "coingecko"]);
export type MarketSource = z.infer<typeof MarketSourceSchema>;

export const ChartIntervalSchema = z.enum(["15m", "1h", "4h", "1d"]);
export type ChartInterval = z.infer<typeof ChartIntervalSchema>;

export const TabSchema = z.enum([
  "market",
  "scan",
  "predict",
  "technical",
  "assess",
  "orders",
  "history",
  "settings",
]);
export type TabId = z.infer<typeof TabSchema>;

export const DirectionSchema = z.enum(["bullish", "bearish", "neutral"]);
export type Direction = z.infer<typeof DirectionSchema>;

export const ScannedCoinSchema = z.object({
  symbol: CryptoSymbolSchema,
  pair: z.string(),
  price: z.number().positive(),
  changePercent24h: z.number(),
  quoteVolume24h: z.number().nonnegative(),
  high24h: z.number().positive(),
  low24h: z.number().positive(),
  rsi14: z.number().nullable(),
  overallBias: DirectionSchema,
  score: z.number().min(0).max(100),
  suggestedAction: z.enum(["LONG", "SHORT", "WATCH"]),
  reason: z.string(),
});
export type ScannedCoin = z.infer<typeof ScannedCoinSchema>;

export const ScannerContextSchema = z.object({
  scannedAt: z.number().int().positive(),
  bestSymbol: CryptoSymbolSchema,
  bestScore: z.number().min(0).max(100),
  bestBias: DirectionSchema,
  bestVolume24h: z.number().nonnegative(),
  topSummary: z.string(),
});
export type ScannerContext = z.infer<typeof ScannerContextSchema>;

export const AiScanPickSchema = z.object({
  symbol: CryptoSymbolSchema,
  action: z.enum(["LONG", "SHORT", "WATCH"]),
  confidence: z.number().min(0).max(1),
  rationale: z.string(),
  newsCatalyst: z.string().optional(),
  technicalSetup: z.string().optional(),
  riskNote: z.string().optional(),
});
export type AiScanPick = z.infer<typeof AiScanPickSchema>;

export const AiScanAnalysisSchema = z.object({
  marketSummary: z.string(),
  newsSentiment: DirectionSchema,
  picks: z.array(AiScanPickSchema).min(1).max(5),
  avoid: z.array(z.string()).optional(),
  warnings: z.array(z.string()).optional(),
});
export type AiScanAnalysis = z.infer<typeof AiScanAnalysisSchema>;

export const AiScanResponseSchema = z.object({
  scannedAt: z.number().int().positive(),
  interval: ChartIntervalSchema,
  source: z.string(),
  futuresIncluded: z.boolean(),
  coins: z.array(ScannedCoinSchema),
  bestCoin: ScannedCoinSchema.nullable(),
  ai: AiScanAnalysisSchema.nullable(),
  aiProvider: z.string().nullable(),
  aiModelUsed: z.string().nullable(),
  aiError: z.string().nullable(),
  newsStatus: z.string(),
  newsHeadlines: z.array(
    z.object({
      title: z.string(),
      source: z.string(),
      publishedAt: z.number(),
      url: z.string(),
    })
  ),
  newsSentiment: z.object({
    label: DirectionSchema,
    score: z.number(),
    bullishCount: z.number().int().nonnegative(),
    bearishCount: z.number().int().nonnegative(),
    neutralCount: z.number().int().nonnegative(),
  }),
});
export type AiScanResponse = z.infer<typeof AiScanResponseSchema>;

export const CandleSchema = z.object({
  time: z.number().int().positive(), // Unix seconds
  open: z.number().positive(),
  high: z.number().positive(),
  low: z.number().positive(),
  close: z.number().positive(),
  volume: z.number().nonnegative(),
});
export type Candle = z.infer<typeof CandleSchema>;

export const MarketTickerSchema = z.object({
  symbol: CryptoSymbolSchema,
  pair: z.string(),
  price: z.number().positive(),
  change24h: z.number(),
  changePercent24h: z.number(),
  high24h: z.number().positive(),
  low24h: z.number().positive(),
  volume24h: z.number().nonnegative(),
  quoteVolume24h: z.number().nonnegative(),
  updatedAt: z.number().int().positive(), // epoch ms
  source: z.enum(["binance", "coingecko"]),
});
export type MarketTicker = z.infer<typeof MarketTickerSchema>;

export const MarketDataResponseSchema = z.object({
  ticker: MarketTickerSchema,
  candles: z.array(CandleSchema),
  sourceUsed: z.enum(["binance", "coingecko"]),
  fallbackUsed: z.boolean(),
  fallbackReason: z.string().optional(),
});
export type MarketDataResponse = z.infer<typeof MarketDataResponseSchema>;

export const PredictionRecordSchema = z.object({
  id: z.string(),
  symbol: CryptoSymbolSchema,
  horizon: HorizonSchema,
  createdAt: z.number().int().positive(),
  targetAt: z.number().int().positive(),
  entryPrice: z.number().positive(),
  predictedPrice: z.number().positive(),
  predictedChangePct: z.number(),
  direction: DirectionSchema,
  confidence: z.number().min(0).max(1),
  modelType: z.enum(["onnx", "statistical-baseline", "gemini", "openai-compatible"]),
  modelLabel: z.string(),
  actualPrice: z.number().positive().optional(),
  actualChangePct: z.number().optional(),
  actualDirection: DirectionSchema.optional(),
  outcomeStatus: z.enum(["pending", "hit", "miss"]),
  resolvedAt: z.number().int().positive().optional(),
});
export type PredictionRecord = z.infer<typeof PredictionRecordSchema>;

export const TechnicalSignalSchema = z.object({
  name: z.string(),
  value: z.string(),
  interpretation: z.string(),
  bias: DirectionSchema,
});
export type TechnicalSignal = z.infer<typeof TechnicalSignalSchema>;

export const TechnicalSummarySchema = z.object({
  symbol: CryptoSymbolSchema,
  timeframe: ChartIntervalSchema,
  updatedAt: z.number().int().positive(),
  rsi14: z.number().nullable(),
  macd: z
    .object({
      line: z.number(),
      signal: z.number(),
      histogram: z.number(),
    })
    .nullable(),
  ema20: z.number().nullable(),
  sma50: z.number().nullable(),
  bollinger: z
    .object({
      upper: z.number(),
      middle: z.number(),
      lower: z.number(),
      bandwidthPct: z.number(),
    })
    .nullable(),
  atr14: z.number().nullable(),
  overallBias: DirectionSchema,
  bullishCount: z.number().int().nonnegative(),
  bearishCount: z.number().int().nonnegative(),
  neutralCount: z.number().int().nonnegative(),
  signals: z.array(TechnicalSignalSchema),
});
export type TechnicalSummary = z.infer<typeof TechnicalSummarySchema>;

export const BinanceMarketTypeSchema = z.enum(["SPOT", "FUTURES"]);
export type BinanceMarketType = z.infer<typeof BinanceMarketTypeSchema>;

export const AssessmentRequestSchema = z.object({
  symbol: CryptoSymbolSchema,
  source: MarketSourceSchema,
  interval: ChartIntervalSchema.default("1h"),
  horizon: HorizonSchema.default("4h"),
  marketType: BinanceMarketTypeSchema.default("FUTURES"),
  allocationPct: z.number().min(1).max(100).default(10),
  leverage: z.number().int().min(1).max(125).default(5),
  latestPrediction: z
    .object({
      horizon: HorizonSchema,
      direction: DirectionSchema,
      predictedPrice: z.number().positive(),
      predictedChangePct: z.number(),
      confidence: z.number().min(0).max(1),
      modelLabel: z.string(),
    })
    .optional(),
  scannerContext: ScannerContextSchema.optional(),
});
export type AssessmentRequest = z.infer<typeof AssessmentRequestSchema>;

export const BinanceOrderSideSchema = z.enum(["BUY", "SELL"]);
export const BinanceOrderTypeSchema = z.enum(["MARKET", "LIMIT"]);

export const TradePlanSchema = z.object({
  side: BinanceOrderSideSchema,
  orderType: z.literal("LIMIT"),
  support: z.number().positive(),
  resistance: z.number().positive(),
  limitEntryPrice: z.number().positive(),
  stopLossPrice: z.number().positive(),
  takeProfitPrice: z.number().positive(),
  riskRewardRatio: z.number().positive(),
});
export type TradePlan = z.infer<typeof TradePlanSchema>;

export const AssessmentResultSchema = z.object({
  symbol: CryptoSymbolSchema,
  sourceUsed: z.enum(["binance", "coingecko"]),
  updatedAt: z.number().int().positive(),
  mode: z.enum(["ai", "rule-based"]),
  modelName: z.string().optional(),
  stance: z.enum(["favorable", "cautious", "unfavorable"]),
  riskLevel: z.enum(["low", "moderate", "high"]),
  marketState: z.string().optional(),
  chartMetrics: z
    .object({
      rangePosition24hPct: z.number(),
      candleMomentumPct: z.number(),
      volatilityAtrPct: z.number().nullable(),
      rsi14: z.number().nullable(),
      overallBias: DirectionSchema,
    })
    .optional(),
  newsHeadlines: z
    .array(
      z.object({
        title: z.string(),
        source: z.string(),
        publishedAt: z.number(),
        url: z.string(),
      })
    )
    .optional(),
  newsSentiment: z
    .object({
      label: DirectionSchema,
      score: z.number(),
      bullishCount: z.number().int().nonnegative(),
      bearishCount: z.number().int().nonnegative(),
      neutralCount: z.number().int().nonnegative(),
    })
    .optional(),
  predictionDetails: z
    .object({
      horizon: HorizonSchema,
      direction: DirectionSchema,
      predictedPrice: z.number().positive(),
      predictedChangePct: z.number(),
      confidence: z.number().min(0).max(1),
      modelLabel: z.string(),
    })
    .optional(),
  accountSizing: z
    .object({
      available: z.boolean(),
      marketType: BinanceMarketTypeSchema,
      availableUsdt: z.number(),
      allocationPct: z.number(),
      allocatedUsdt: z.number(),
      suggestedQty: z.number(),
      note: z.string(),
    })
    .optional(),
  tradePlan: TradePlanSchema.optional(),
  newsStatus: z.string().optional(),
  summary: z.string(),
  entryZone: z.object({
    low: z.number().positive(),
    high: z.number().positive(),
  }),
  invalidationPrice: z.number().positive(),
  keyFactors: z.array(z.string()),
  warnings: z.array(z.string()),
});
export type AssessmentResult = z.infer<typeof AssessmentResultSchema>;

export const BinanceOrderRequestSchema = z
  .object({
    mode: z.enum(["preview", "submit"]),
    marketType: BinanceMarketTypeSchema.default("FUTURES"),
    symbol: CryptoSymbolSchema,
    side: BinanceOrderSideSchema,
    type: BinanceOrderTypeSchema,
    quantity: z.number().positive("Quantity must be greater than 0"),
    price: z.number().positive("Limit price must be greater than 0").optional(),
    stopLossPrice: z.number().positive("Stop loss must be greater than 0").optional(),
    takeProfitPrice: z.number().positive("Take profit must be greater than 0").optional(),
    leverage: z.number().int().min(1).max(125).optional(),
    confirmed: z.boolean().optional(),
  })
  .refine((data) => data.type !== "LIMIT" || data.price !== undefined, {
    message: "Limit price is required for LIMIT orders",
    path: ["price"],
  });
export type BinanceOrderRequest = z.infer<typeof BinanceOrderRequestSchema>;

export const BinanceOrderPreviewResponseSchema = z.object({
  mode: z.literal("preview"),
  marketType: BinanceMarketTypeSchema,
  pair: z.string(),
  side: BinanceOrderSideSchema,
  type: BinanceOrderTypeSchema,
  quantity: z.number().positive(),
  referencePrice: z.number().positive(),
  estimatedNotionalUsd: z.number().positive(),
  stopLossPrice: z.number().positive().optional(),
  takeProfitPrice: z.number().positive().optional(),
  leverage: z.number().int().min(1).max(125).optional(),
  estimatedMarginUsd: z.number().positive().optional(),
  binanceTestPassed: z.boolean(),
  binanceTestNote: z.string(),
  timestamp: z.number().int().positive(),
});
export type BinanceOrderPreviewResponse = z.infer<typeof BinanceOrderPreviewResponseSchema>;

export const BracketOrderResultSchema = z.object({
  role: z.enum(["TAKE_PROFIT", "STOP_LOSS"]),
  orderId: z.union([z.number(), z.string()]).optional(),
  status: z.string(),
  triggerPrice: z.number().positive(),
  error: z.string().optional(),
});
export type BracketOrderResult = z.infer<typeof BracketOrderResultSchema>;

export const BinanceOrderSubmitResponseSchema = z.object({
  mode: z.literal("submit"),
  marketType: BinanceMarketTypeSchema,
  orderId: z.union([z.number(), z.string()]),
  pair: z.string(),
  side: BinanceOrderSideSchema,
  type: BinanceOrderTypeSchema,
  status: z.string(),
  executedQty: z.string(),
  cummulativeQuoteQty: z.string(),
  transactTime: z.number().int().positive(),
  bracketOrders: z.array(BracketOrderResultSchema).optional(),
});
export type BinanceOrderSubmitResponse = z.infer<typeof BinanceOrderSubmitResponseSchema>;

export const UserSettingsSchema = z.object({
  preferredSymbol: CryptoSymbolSchema.default("BTC"),
  enabledSymbols: z.array(CryptoSymbolSchema).min(1).default(["BTC", "ETH"]),
  preferredHorizon: HorizonSchema.default("4h"),
  refreshInterval: RefreshIntervalSchema.default("30s"),
  newsRefreshInterval: NewsRefreshIntervalSchema.default("5m"),
  marketSource: MarketSourceSchema.default("auto"),
  orderAllocationPct: z.number().min(1).max(100).default(10),
  futuresLeverage: z.number().int().min(1).max(125).default(5),
});
export type UserSettings = z.infer<typeof UserSettingsSchema>;

export const IntegrationStatusSchema = z.object({
  marketApis: z.object({
    binancePublic: z.boolean(),
    coingecko: z.boolean(),
  }),
  onnxModelConfigured: z.boolean(),
  onnxModelPath: z.string().nullable(),
  aiAssessmentConfigured: z.boolean(),
  aiPredictProvider: z.string().nullable(),
  aiAssessmentProvider: z.string().nullable(),
  binanceTradingConfigured: z.boolean(),
});
export type IntegrationStatus = z.infer<typeof IntegrationStatusSchema>;

export const HORIZON_MS: Record<Horizon, number> = {
  "1h": 60 * 60 * 1000,
  "4h": 4 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

export const REFRESH_INTERVAL_MS: Record<RefreshInterval, number | null> = {
  "15s": 15_000,
  "30s": 30_000,
  "60s": 60_000,
  "5m": 300_000,
  manual: null,
};

export const NEWS_REFRESH_INTERVAL_MS: Record<NewsRefreshInterval, number | null> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  manual: null,
};
