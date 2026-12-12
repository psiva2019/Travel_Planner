import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveEffectiveCredentials } from "@/lib/auth";
import { fetchWithTimeout } from "@/lib/http";
import { fetchBinanceMarket, fetchMarketData } from "@/lib/market-data";
import {
  BinanceOrderRequestSchema,
  type BracketOrderResult,
  type CryptoSymbol,
} from "@/lib/schemas";

function signQuery(queryString: string, secret: string): string {
  return createHmac("sha256", secret).update(queryString).digest("hex");
}

function decimalsForStep(step: string): number {
  const trimmed = step.replace(/0+$/, "");
  const dot = trimmed.indexOf(".");
  return dot === -1 ? 0 : trimmed.length - dot - 1;
}

function roundToStep(value: number, stepStr: string): string {
  const step = Number(stepStr);
  if (!Number.isFinite(step) || step <= 0) return String(value);
  const decimals = decimalsForStep(stepStr);
  const rounded = Math.round(value / step) * step;
  return rounded.toFixed(decimals);
}

const DEFAULT_FILTERS: Record<string, { tickSize: string; stepSize: string }> = {
  "FUTURES:BTCUSDT": { tickSize: "0.1", stepSize: "0.001" },
  "FUTURES:ETHUSDT": { tickSize: "0.01", stepSize: "0.001" },
  "SPOT:BTCUSDT": { tickSize: "0.01", stepSize: "0.00001" },
  "SPOT:ETHUSDT": { tickSize: "0.01", stepSize: "0.0001" },
};

const filterCache = new Map<
  string,
  { tickSize: string; stepSize: string; expiresAt: number }
>();

async function fetchSymbolFilters(
  marketType: "FUTURES" | "SPOT",
  baseUrl: string,
  pair: string
): Promise<{ tickSize: string; stepSize: string }> {
  const key = `${marketType}:${pair}`;
  const cached = filterCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { tickSize: cached.tickSize, stepSize: cached.stepSize };
  }

  const fallback = DEFAULT_FILTERS[key] ?? {
    tickSize: "0.01",
    stepSize: "0.001",
  };

  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/exchangeInfo?symbol=${pair}`,
      { cache: "no-store" },
      5000
    );
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      symbols?: Array<{
        symbol?: string;
        filters?: Array<{
          filterType?: string;
          tickSize?: string;
          stepSize?: string;
        }>;
      }>;
    };
    const symInfo =
      json.symbols?.find((s) => s.symbol === pair) ?? json.symbols?.[0];
    const priceFilter = symInfo?.filters?.find(
      (f) => f.filterType === "PRICE_FILTER"
    );
    const lotFilter = symInfo?.filters?.find(
      (f) => f.filterType === "LOT_SIZE"
    );
    const result = {
      tickSize: priceFilter?.tickSize ?? fallback.tickSize,
      stepSize: lotFilter?.stepSize ?? fallback.stepSize,
    };
    filterCache.set(key, { ...result, expiresAt: Date.now() + 10 * 60_000 });
    return result;
  } catch {
    return fallback;
  }
}

async function fetchFuturesDualSide(
  apiKey: string,
  apiSecret: string
): Promise<boolean> {
  try {
    const p = new URLSearchParams({
      recvWindow: "5000",
      timestamp: String(Date.now()),
    });
    p.set("signature", signQuery(p.toString(), apiSecret));
    const res = await fetchWithTimeout(
      `https://fapi.binance.com/fapi/v1/positionSide/dual?${p.toString()}`,
      {
        cache: "no-store",
        headers: { "X-MBX-APIKEY": apiKey },
      },
      6000
    );
    if (!res.ok) return false;
    const json = (await res.json()) as { dualSidePosition?: boolean };
    return Boolean(json.dualSidePosition);
  } catch {
    return false;
  }
}

async function fetchFuturesPrice(
  pair: string,
  symbol: CryptoSymbol
): Promise<{ price: number; fallbackNote?: string }> {
  try {
    const res = await fetchWithTimeout(
      `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${pair}`,
      { cache: "no-store" },
      10000
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as { price?: string };
    const price = Number(data.price);
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error("Invalid Futures price payload");
    }
    return { price };
  } catch (fapiErr) {
    const reason =
      fapiErr instanceof Error ? fapiErr.message : "Futures ticker failed";
    // Fallback to live Spot/CoinGecko price for preview reference
    const market = await fetchMarketData(symbol, "auto", "1h");
    return {
      price: market.ticker.price,
      fallbackNote: `Futures price fallback (${market.sourceUsed}; fapi: ${reason}).`,
    };
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = BinanceOrderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid order parameters",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const {
    mode,
    marketType,
    symbol,
    side,
    type,
    quantity,
    price,
    stopLossPrice,
    takeProfitPrice,
    leverage,
    confirmed,
  } = parsed.data;
  const creds = await resolveEffectiveCredentials();
  const apiKey = creds.binanceApiKey;
  const apiSecret = creds.binanceApiSecret;

  if (!apiKey || !apiSecret) {
    return NextResponse.json(
      {
        error:
          "Binance API credentials (BINANCE_API_KEY and BINANCE_API_SECRET) are not configured on the server.",
      },
      { status: 400 }
    );
  }

  if (mode === "submit" && confirmed !== true) {
    return NextResponse.json(
      {
        error:
          "Explicit user confirmation (confirmed: true) is required before submitting a live Binance order.",
      },
      { status: 400 }
    );
  }

  const pair = `${symbol}USDT`;
  const isFutures = marketType === "FUTURES";
  const baseUrl = isFutures
    ? "https://fapi.binance.com/fapi/v1"
    : "https://api.binance.com/api/v3";

  let referencePrice = price ?? 0;
  let priceFallbackNote = "";
  if (mode === "preview" && !referencePrice) {
    try {
      if (isFutures) {
        const res = await fetchFuturesPrice(pair, symbol);
        referencePrice = res.price;
        if (res.fallbackNote) priceFallbackNote = res.fallbackNote;
      } else {
        const market = await fetchBinanceMarket(symbol, "1h");
        referencePrice = market.ticker.price;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown price error";
      return NextResponse.json(
        {
          error: `Unable to fetch live Binance ${marketType} reference price for order preview (${msg}).`,
        },
        { status: 502 }
      );
    }
  }

  const [dualSide, filters] = await Promise.all([
    isFutures ? fetchFuturesDualSide(apiKey, apiSecret) : Promise.resolve(false),
    fetchSymbolFilters(marketType, baseUrl, pair),
  ]);

  const formattedQty = roundToStep(quantity, filters.stepSize);
  const formattedPrice =
    price !== undefined ? roundToStep(price, filters.tickSize) : undefined;
  const formattedTp =
    takeProfitPrice !== undefined
      ? Number(roundToStep(takeProfitPrice, filters.tickSize))
      : undefined;
  const formattedSl =
    stopLossPrice !== undefined
      ? Number(roundToStep(stopLossPrice, filters.tickSize))
      : undefined;

  // Set timestamp AFTER preflight calls so recvWindow never expires
  const timestamp = Date.now();
  const params = new URLSearchParams({
    symbol: pair,
    side,
    type,
    quantity: formattedQty,
    recvWindow: "10000",
    timestamp: String(timestamp),
  });

  if (isFutures && dualSide) {
    params.set("positionSide", side === "BUY" ? "LONG" : "SHORT");
  }

  if (type === "LIMIT" && formattedPrice !== undefined) {
    params.set("timeInForce", "GTC");
    params.set("price", formattedPrice);
  }

  const signature = signQuery(params.toString(), apiSecret);
  params.set("signature", signature);

  if (mode === "preview") {
    let binanceTestPassed = false;
    let binanceTestNote = "";

    try {
      const testRes = await fetchWithTimeout(
        `${baseUrl}/order/test`,
        {
          method: "POST",
          headers: {
            "X-MBX-APIKEY": apiKey,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: params.toString(),
        },
        10000
      );

      if (testRes.ok) {
        binanceTestPassed = true;
        binanceTestNote = `Binance ${marketType} order/test validation passed.${priceFallbackNote ? ` ${priceFallbackNote}` : ""}`;
      } else {
        const errJson = (await testRes.json().catch(() => ({}))) as {
          msg?: string;
          code?: number;
        };
        binanceTestNote = `Binance ${marketType} test endpoint returned HTTP ${testRes.status}${errJson.msg ? `: ${errJson.msg}` : ""}${priceFallbackNote ? ` (${priceFallbackNote})` : ""}`;
      }
    } catch (err) {
      binanceTestNote =
        err instanceof Error
          ? `Binance ${marketType} test request failed: ${err.message}${priceFallbackNote ? ` (${priceFallbackNote})` : ""}`
          : `Binance ${marketType} test request failed.`;
    }

    const refPriceNum = formattedPrice ? Number(formattedPrice) : referencePrice;
    const qtyNum = Number(formattedQty);
    const estimatedNotionalUsd = Number((qtyNum * refPriceNum).toFixed(2));
    const effectiveLeverage = isFutures ? Math.max(1, leverage ?? 1) : undefined;
    const estimatedMarginUsd =
      effectiveLeverage && effectiveLeverage > 0
        ? Number((estimatedNotionalUsd / effectiveLeverage).toFixed(2))
        : undefined;

    return NextResponse.json({
      mode: "preview",
      marketType,
      pair,
      side,
      type,
      quantity: qtyNum,
      referencePrice: refPriceNum,
      estimatedNotionalUsd,
      stopLossPrice: formattedSl,
      takeProfitPrice: formattedTp,
      leverage: effectiveLeverage,
      estimatedMarginUsd,
      binanceTestPassed,
      binanceTestNote,
      timestamp,
    });
  }

  // Set Futures leverage before submitting live order if requested
  if (isFutures && leverage) {
    const levParams = new URLSearchParams({
      symbol: pair,
      leverage: String(leverage),
      recvWindow: "5000",
      timestamp: String(Date.now()),
    });
    levParams.set("signature", signQuery(levParams.toString(), apiSecret));
    try {
      const levRes = await fetchWithTimeout(
        `${baseUrl}/leverage`,
        {
          method: "POST",
          headers: {
            "X-MBX-APIKEY": apiKey,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: levParams.toString(),
        },
        8000
      );
      if (!levRes.ok) {
        const levErr = (await levRes.json().catch(() => ({}))) as { msg?: string };
        return NextResponse.json(
          {
            error: `Failed to set Binance Futures leverage ${leverage}x (HTTP ${levRes.status})${levErr.msg ? `: ${levErr.msg}` : ""}. No order was submitted.`,
          },
          { status: levRes.status >= 400 ? levRes.status : 502 }
        );
      }
    } catch (err) {
      return NextResponse.json(
        {
          error: `Could not set Binance Futures leverage ${leverage}x: ${err instanceof Error ? err.message : "request failed"}. No order was submitted.`,
        },
        { status: 502 }
      );
    }
  }

  // Live order submission
  try {
    const orderRes = await fetchWithTimeout(
      `${baseUrl}/order`,
      {
        method: "POST",
        headers: {
          "X-MBX-APIKEY": apiKey,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      },
      10000
    );

    const data = (await orderRes.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    if (!orderRes.ok) {
      return NextResponse.json(
        {
          error: `Binance ${marketType} order failed (HTTP ${orderRes.status})${data.msg ? `: ${String(data.msg)}` : ""}`,
        },
        { status: orderRes.status }
      );
    }

    const bracketOrders: BracketOrderResult[] = [];

    if (isFutures && (formattedTp || formattedSl)) {
      const closeSide = side === "BUY" ? "SELL" : "BUY";
      const positionSide = dualSide
        ? side === "BUY"
          ? "LONG"
          : "SHORT"
        : undefined;

      const targets: Array<{
        role: "TAKE_PROFIT" | "STOP_LOSS";
        orderType: "TAKE_PROFIT_MARKET" | "STOP_MARKET";
        triggerPrice: number;
      }> = [];
      if (formattedTp) {
        targets.push({
          role: "TAKE_PROFIT",
          orderType: "TAKE_PROFIT_MARKET",
          triggerPrice: formattedTp,
        });
      }
      if (formattedSl) {
        targets.push({
          role: "STOP_LOSS",
          orderType: "STOP_MARKET",
          triggerPrice: formattedSl,
        });
      }

      for (const t of targets) {
        const bParams = new URLSearchParams({
          algoType: "CONDITIONAL",
          symbol: pair,
          side: closeSide,
          type: t.orderType,
          quantity: formattedQty,
          timeInForce: "GTC",
          triggerPrice: roundToStep(t.triggerPrice, filters.tickSize),
          workingType: "MARK_PRICE",
          recvWindow: "10000",
          timestamp: String(Date.now()),
        });
        if (positionSide) {
          bParams.set("positionSide", positionSide);
        } else if (String(data.status) === "FILLED") {
          bParams.set("reduceOnly", "true");
        }
        bParams.set("signature", signQuery(bParams.toString(), apiSecret));

        try {
          const bRes = await fetchWithTimeout(
            `${baseUrl}/algoOrder`,
            {
              method: "POST",
              headers: {
                "X-MBX-APIKEY": apiKey,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: bParams.toString(),
            },
            10000
          );
          const bData = (await bRes.json().catch(() => ({}))) as Record<
            string,
            unknown
          >;
          if (bRes.ok) {
            bracketOrders.push({
              role: t.role,
              orderId: (bData.algoId as number | string) ?? (bData.orderId as number | string) ?? undefined,
              status: String(bData.algoStatus ?? bData.status ?? "NEW"),
              triggerPrice: t.triggerPrice,
            });
          } else {
            bracketOrders.push({
              role: t.role,
              status: "FAILED",
              triggerPrice: t.triggerPrice,
              error: `HTTP ${bRes.status}${bData.msg ? `: ${String(bData.msg)}` : ""}`,
            });
          }
        } catch (bErr) {
          bracketOrders.push({
            role: t.role,
            status: "FAILED",
            triggerPrice: t.triggerPrice,
            error: bErr instanceof Error ? bErr.message : "Bracket order failed",
          });
        }
      }
    }

    return NextResponse.json({
      mode: "submit",
      marketType,
      orderId: (data.orderId as number | string) ?? "unknown",
      pair: String(data.symbol ?? pair),
      side,
      type,
      status: String(data.status ?? "SUBMITTED"),
      executedQty: String(data.executedQty ?? "0"),
      cummulativeQuoteQty: String(data.cumQuote ?? data.cummulativeQuoteQty ?? "0"),
      transactTime: Number(data.updateTime ?? data.transactTime ?? Date.now()),
      bracketOrders: bracketOrders.length > 0 ? bracketOrders : undefined,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to submit Binance ${marketType} order: ${err.message}`
            : `Failed to submit Binance ${marketType} order.`,
      },
      { status: 502 }
    );
  }
}
