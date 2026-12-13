import {
  HORIZON_MS,
  type Candle,
  type ChartInterval,
  type CryptoSymbol,
  type Direction,
  type Horizon,
  type PredictionRecord,
  type TechnicalSignal,
  type TechnicalSummary,
  type TradePlan,
} from "./schemas";

/**
 * Computes Simple Moving Average for the latest `period` values.
 */
export function calculateSMA(values: number[], period: number): number | null {
  if (period <= 0 || values.length < period) return null;
  const slice = values.slice(values.length - period);
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return sum / period;
}

/**
 * Computes Exponential Moving Average series; returns the full series aligned with `values`
 * starting from the initial SMA seed at index `period - 1`.
 */
export function calculateEMASeries(values: number[], period: number): number[] {
  if (period <= 0 || values.length < period) return [];
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((acc, v) => acc + v, 0) / period;
  const series: number[] = [ema];
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    series.push(ema);
  }
  return series;
}

export function calculateEMA(values: number[], period: number): number | null {
  const series = calculateEMASeries(values, period);
  return series.length > 0 ? series[series.length - 1] : null;
}

/**
 * Computes Wilder's RSI(14) on closing prices.
 */
export function calculateRSI(closes: number[], period = 14): number | null {
  if (period <= 0 || closes.length <= period) return null;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/**
 * Computes MACD (12, 26, 9) using EMA series.
 */
export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): { line: number; signal: number; histogram: number } | null {
  if (closes.length < slowPeriod + signalPeriod) return null;

  const fastSeries = calculateEMASeries(closes, fastPeriod);
  const slowSeries = calculateEMASeries(closes, slowPeriod);
  const offset = slowPeriod - fastPeriod;

  const macdLineSeries: number[] = [];
  for (let i = 0; i < slowSeries.length; i++) {
    macdLineSeries.push(fastSeries[i + offset] - slowSeries[i]);
  }

  const signalSeries = calculateEMASeries(macdLineSeries, signalPeriod);
  if (signalSeries.length === 0) return null;

  const line = macdLineSeries[macdLineSeries.length - 1];
  const signal = signalSeries[signalSeries.length - 1];
  return {
    line,
    signal,
    histogram: line - signal,
  };
}

/**
 * Computes Bollinger Bands (20, 2).
 */
export function calculateBollingerBands(
  closes: number[],
  period = 20,
  stdDevMult = 2
): { upper: number; middle: number; lower: number; bandwidthPct: number } | null {
  if (closes.length < period) return null;
  const slice = closes.slice(closes.length - period);
  const middle = slice.reduce((acc, v) => acc + v, 0) / period;
  const variance =
    slice.reduce((acc, v) => acc + (v - middle) ** 2, 0) / period;
  const stdDev = Math.sqrt(variance);
  const upper = middle + stdDevMult * stdDev;
  const lower = middle - stdDevMult * stdDev;
  const bandwidthPct = middle > 0 ? ((upper - lower) / middle) * 100 : 0;
  return { upper, middle, lower, bandwidthPct };
}

/**
 * Computes Average True Range (ATR 14).
 */
export function calculateATR(candles: Candle[], period = 14): number | null {
  if (candles.length <= period) return null;

  const trueRanges: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prevClose),
      Math.abs(curr.low - prevClose)
    );
    trueRanges.push(tr);
  }

  if (trueRanges.length < period) return null;
  let atr =
    trueRanges.slice(0, period).reduce((acc, v) => acc + v, 0) / period;
  for (let i = period; i < trueRanges.length; i++) {
    atr = (atr * (period - 1) + trueRanges[i]) / period;
  }
  return atr;
}

function priceDecimals(price: number): number {
  if (price >= 100) return 2;
  if (price >= 1) return 4;
  if (price >= 0.01) return 5;
  return 8;
}

function roundPrice(val: number, refPrice: number): number {
  const dec = priceDecimals(refPrice);
  const minVal = 10 ** -dec;
  return Number(Math.max(minVal, val).toFixed(dec));
}

function formatPrice(val: number): string {
  const dec = priceDecimals(val);
  return val >= 1000
    ? `$${val.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
    : `$${val.toFixed(dec)}`;
}

/**
 * Computes a complete technical indicator summary from OHLCV candles.
 */
export function computeTechnicalSummary(
  symbol: CryptoSymbol,
  timeframe: ChartInterval,
  candles: Candle[],
  now = Date.now()
): TechnicalSummary {
  const closes = candles.map((c) => c.close);
  const lastPrice = closes[closes.length - 1] ?? 0;

  const rsi14 = calculateRSI(closes, 14);
  const macd = calculateMACD(closes, 12, 26, 9);
  const ema20 = calculateEMA(closes, 20);
  const sma50 = calculateSMA(closes, 50);
  const bollinger = calculateBollingerBands(closes, 20, 2);
  const atr14 = calculateATR(candles, 14);

  const signals: TechnicalSignal[] = [];

  if (rsi14 !== null) {
    let bias: Direction = "neutral";
    let interpretation = "Momentum is balanced in neutral territory";
    if (rsi14 >= 70) {
      bias = "bearish";
      interpretation = "Overbought zone (>= 70); pullback risk elevated";
    } else if (rsi14 <= 30) {
      bias = "bullish";
      interpretation = "Oversold zone (<= 30); mean-reversion bounce possible";
    } else if (rsi14 > 55) {
      bias = "bullish";
      interpretation = "Positive momentum above midline";
    } else if (rsi14 < 45) {
      bias = "bearish";
      interpretation = "Weak momentum below midline";
    }
    signals.push({
      name: "RSI (14)",
      value: rsi14.toFixed(1),
      interpretation,
      bias,
    });
  }

  if (macd !== null) {
    const bias: Direction =
      macd.histogram > 0 ? "bullish" : macd.histogram < 0 ? "bearish" : "neutral";
    signals.push({
      name: "MACD (12, 26, 9)",
      value: `${macd.line >= 0 ? "+" : ""}${macd.line.toFixed(2)}`,
      interpretation:
        bias === "bullish"
          ? "MACD above signal line (positive histogram)"
          : bias === "bearish"
            ? "MACD below signal line (negative histogram)"
            : "MACD converged with signal line",
      bias,
    });
  }

  if (ema20 !== null && lastPrice > 0) {
    const diffPct = ((lastPrice - ema20) / ema20) * 100;
    const bias: Direction =
      diffPct > 0.2 ? "bullish" : diffPct < -0.2 ? "bearish" : "neutral";
    signals.push({
      name: "EMA (20)",
      value: formatPrice(ema20),
      interpretation:
        bias === "bullish"
          ? `Price is ${diffPct.toFixed(2)}% above short-term EMA`
          : bias === "bearish"
            ? `Price is ${Math.abs(diffPct).toFixed(2)}% below short-term EMA`
            : "Price is hugging EMA (20)",
      bias,
    });
  }

  if (sma50 !== null && lastPrice > 0) {
    const diffPct = ((lastPrice - sma50) / sma50) * 100;
    const bias: Direction =
      diffPct > 0.3 ? "bullish" : diffPct < -0.3 ? "bearish" : "neutral";
    signals.push({
      name: "SMA (50)",
      value: formatPrice(sma50),
      interpretation:
        bias === "bullish"
          ? `Trading ${diffPct.toFixed(2)}% above 50-period trend`
          : bias === "bearish"
            ? `Trading ${Math.abs(diffPct).toFixed(2)}% below 50-period trend`
            : "Price near 50-period baseline",
      bias,
    });
  }

  if (bollinger !== null && lastPrice > 0) {
    let bias: Direction = "neutral";
    let interpretation = `Inside bands (${bollinger.bandwidthPct.toFixed(2)}% width)`;
    if (lastPrice >= bollinger.upper) {
      bias = "bearish";
      interpretation = "At/above upper band; stretched short-term";
    } else if (lastPrice <= bollinger.lower) {
      bias = "bullish";
      interpretation = "At/below lower band; stretched to downside";
    }
    signals.push({
      name: "Bollinger (20, 2)",
      value: `${formatPrice(bollinger.lower)} – ${formatPrice(bollinger.upper)}`,
      interpretation,
      bias,
    });
  }

  if (atr14 !== null && lastPrice > 0) {
    const atrPct = (atr14 / lastPrice) * 100;
    signals.push({
      name: "ATR (14)",
      value: `${formatPrice(atr14)} (${atrPct.toFixed(2)}%)`,
      interpretation:
        atrPct > 2.5
          ? "Elevated per-candle volatility"
          : "Moderate per-candle volatility",
      bias: "neutral",
    });
  }

  const bullishCount = signals.filter((s) => s.bias === "bullish").length;
  const bearishCount = signals.filter((s) => s.bias === "bearish").length;
  const neutralCount = signals.filter((s) => s.bias === "neutral").length;

  let overallBias: Direction = "neutral";
  if (bullishCount > bearishCount) overallBias = "bullish";
  else if (bearishCount > bullishCount) overallBias = "bearish";

  return {
    symbol,
    timeframe,
    updatedAt: now,
    rsi14,
    macd,
    ema20,
    sma50,
    bollinger,
    atr14,
    overallBias,
    bullishCount,
    bearishCount,
    neutralCount,
    signals,
  };
}

/**
 * Experimental quantitative baseline computed from real OHLCV candles when no ONNX model is loaded.
 * Explicitly non-predictive and NOT financial advice.
 */
export function computeExperimentalBaselinePrediction(
  symbol: CryptoSymbol,
  horizon: Horizon,
  candles: Candle[],
  now = Date.now()
): PredictionRecord {
  const closes = candles.map((c) => c.close);
  const entryPrice = closes[closes.length - 1] ?? 1;
  const rsi = calculateRSI(closes, 14) ?? 50;
  const ema20 = calculateEMA(closes, 20) ?? entryPrice;
  const macd = calculateMACD(closes, 12, 26, 9);
  const atr = calculateATR(candles, 14) ?? entryPrice * 0.012;

  // Normalized momentum score in [-1, 1]
  const emaRatio = (entryPrice - ema20) / Math.max(ema20, 1e-8);
  const rsiScore = (rsi - 50) / 50; // -1..1
  const macdScore = macd
    ? Math.tanh(macd.histogram / Math.max(atr * 0.5, 1e-8))
    : 0;

  // Dampen overbought/oversold extremes slightly
  const rawScore = 0.45 * Math.tanh(emaRatio * 20) + 0.35 * macdScore + 0.2 * rsiScore;
  const clampedScore = Math.max(-1, Math.min(1, rawScore));

  const horizonScale: Record<Horizon, number> = {
    "1h": 0.4,
    "4h": 0.85,
    "24h": 1.6,
    "7d": 3.0,
  };

  const atrPct = (atr / entryPrice) * 100;
  const expectedMovePct = Number(
    (clampedScore * Math.min(atrPct * 0.65, 2.5) * horizonScale[horizon]).toFixed(2)
  );

  const predictedPrice = roundPrice(
    entryPrice * (1 + expectedMovePct / 100),
    entryPrice
  );

  let direction: Direction = "neutral";
  if (expectedMovePct > 0.15) direction = "bullish";
  else if (expectedMovePct < -0.15) direction = "bearish";

  // Conservative experimental confidence capped at 0.68
  const confidence = Number(
    Math.min(0.68, Math.max(0.32, 0.42 + Math.abs(clampedScore) * 0.26)).toFixed(2)
  );

  return {
    id: `pred_${now}_${Math.random().toString(36).slice(2, 8)}`,
    symbol,
    horizon,
    createdAt: now,
    targetAt: now + HORIZON_MS[horizon],
    entryPrice,
    predictedPrice,
    predictedChangePct: expectedMovePct,
    direction,
    confidence,
    modelType: "statistical-baseline",
    modelLabel: "Experimental Technical Baseline (No ONNX model loaded)",
    outcomeStatus: "pending",
  };
}

/**
 * Finds local pivot swing lows and highs across the candle window.
 */
function findSwingPivots(candles: Candle[]): {
  swingLows: number[];
  swingHighs: number[];
} {
  const swingLows: number[] = [];
  const swingHighs: number[] = [];
  for (let i = 2; i < candles.length - 2; i++) {
    const low = candles[i].low;
    const high = candles[i].high;
    if (
      low <= candles[i - 1].low &&
      low <= candles[i - 2].low &&
      low <= candles[i + 1].low &&
      low <= candles[i + 2].low
    ) {
      swingLows.push(low);
    }
    if (
      high >= candles[i - 1].high &&
      high >= candles[i - 2].high &&
      high >= candles[i + 1].high &&
      high >= candles[i + 2].high
    ) {
      swingHighs.push(high);
    }
  }
  return { swingLows, swingHighs };
}

/**
 * Computes timeframe-aware Support, Resistance, Limit Entry Price, and wider Stop Loss (SL)
 * and Take Profit (TP) from multi-swing OHLCV structure, Bollinger Bands, EMA/SMA, and ATR(14).
 */
export function computeSupportResistanceAndLevels(
  candles: Candle[],
  currentPrice: number,
  side: "BUY" | "SELL",
  tech: TechnicalSummary,
  interval: ChartInterval = "1h"
): TradePlan {
  const lookback = candles.slice(-96);
  const lows = lookback.map((c) => c.low);
  const highs = lookback.map((c) => c.high);
  const atr = tech.atr14 ?? currentPrice * 0.015;

  const { swingLows, swingHighs } = findSwingPivots(lookback);
  const windowLow = lows.length > 0 ? Math.min(...lows) : currentPrice - atr * 2.5;
  const windowHigh = highs.length > 0 ? Math.max(...highs) : currentPrice + atr * 2.5;

  // Timeframe multipliers so wider SL/TP avoid premature wick stop-outs
  const tfSlMult: Record<ChartInterval, number> = {
    "15m": 2.0,
    "1h": 2.4,
    "4h": 2.8,
    "1d": 3.2,
  };
  const slAtr = atr * tfSlMult[interval];

  // Structural support candidates below currentPrice
  const supportCandidates = [
    ...swingLows.filter((v) => v < currentPrice),
    windowLow < currentPrice ? windowLow : undefined,
    tech.bollinger?.lower && tech.bollinger.lower < currentPrice
      ? tech.bollinger.lower
      : undefined,
    tech.sma50 && tech.sma50 < currentPrice ? tech.sma50 : undefined,
    tech.ema20 && tech.ema20 < currentPrice ? tech.ema20 : undefined,
  ].filter((v): v is number => v !== undefined && Number.isFinite(v) && v > 0);

  // Pick meaningful structural support (not too close to current price)
  const meaningfulSupports = supportCandidates.filter(
    (v) => currentPrice - v >= atr * 0.45 && currentPrice - v <= atr * 5.0
  );
  const rawSupport =
    meaningfulSupports.length > 0
      ? Math.max(...meaningfulSupports)
      : currentPrice - atr * 1.1;

  // Structural resistance candidates above currentPrice
  const resistanceCandidates = [
    ...swingHighs.filter((v) => v > currentPrice),
    windowHigh > currentPrice ? windowHigh : undefined,
    tech.bollinger?.upper && tech.bollinger.upper > currentPrice
      ? tech.bollinger.upper
      : undefined,
    tech.sma50 && tech.sma50 > currentPrice ? tech.sma50 : undefined,
    tech.ema20 && tech.ema20 > currentPrice ? tech.ema20 : undefined,
  ].filter((v): v is number => v !== undefined && Number.isFinite(v));

  const meaningfulResistances = resistanceCandidates.filter(
    (v) => v - currentPrice >= atr * 0.45 && v - currentPrice <= atr * 5.0
  );
  const rawResistance =
    meaningfulResistances.length > 0
      ? Math.min(...meaningfulResistances)
      : currentPrice + atr * 1.1;

  const support = roundPrice(rawSupport, currentPrice);
  const resistance = roundPrice(
    Math.max(support + 10 ** -priceDecimals(currentPrice), rawResistance),
    currentPrice
  );

  if (side === "BUY") {
    // Limit Long directly at structural Support (strictly <= currentPrice)
    const limitEntryPrice = roundPrice(Math.min(currentPrice, support), currentPrice);
    const minRisk = Math.max(slAtr, limitEntryPrice * 0.008);
    const stopLossPrice = roundPrice(
      Math.min(support - atr * 1.2, limitEntryPrice - minRisk),
      currentPrice
    );
    const actualRisk = Math.max(1e-8, limitEntryPrice - stopLossPrice);
    const takeProfitPrice = roundPrice(
      Math.max(windowHigh, resistance + atr * 1.5, limitEntryPrice + actualRisk * 3.0),
      currentPrice
    );
    const riskRewardRatio = Number(
      ((takeProfitPrice - limitEntryPrice) / actualRisk).toFixed(2)
    );
    return {
      side: "BUY",
      orderType: "LIMIT",
      support,
      resistance,
      limitEntryPrice,
      stopLossPrice,
      takeProfitPrice,
      riskRewardRatio,
    };
  }

  // Limit Short directly at structural Resistance (strictly >= currentPrice)
  const limitEntryPrice = roundPrice(Math.max(currentPrice, resistance), currentPrice);
  const minRisk = Math.max(slAtr, limitEntryPrice * 0.008);
  const stopLossPrice = roundPrice(
    Math.max(resistance + atr * 1.2, limitEntryPrice + minRisk),
    currentPrice
  );
  const actualRisk = Math.max(1e-8, stopLossPrice - limitEntryPrice);
  const takeProfitPrice = roundPrice(
    Math.min(windowLow, support - atr * 1.5, limitEntryPrice - actualRisk * 3.0),
    currentPrice
  );
  const riskRewardRatio = Number(
    ((limitEntryPrice - takeProfitPrice) / actualRisk).toFixed(2)
  );

  return {
    side: "SELL",
    orderType: "LIMIT",
    support,
    resistance,
    limitEntryPrice,
    stopLossPrice,
    takeProfitPrice,
    riskRewardRatio,
  };
}
