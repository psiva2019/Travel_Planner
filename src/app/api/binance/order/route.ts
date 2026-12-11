import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { fetchBinanceMarket, fetchMarketData } from "@/lib/market-data";
import { BinanceOrderRequestSchema, type CryptoSymbol } from "@/lib/schemas";

function signQuery(queryString: string, secret: string): string {
  return createHmac("sha256", secret).update(queryString).digest("hex");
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
    const res = await fetch(
      `https://fapi.binance.com/fapi/v1/positionSide/dual?${p.toString()}`,
      {
        cache: "no-store",
        headers: { "X-MBX-APIKEY": apiKey },
        signal: AbortSignal.timeout(6000),
      }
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
    const res = await fetch(
      `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${pair}`,
      { cache: "no-store", signal: AbortSignal.timeout(10000) }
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
    leverage,
    confirmed,
  } = parsed.data;
  const apiKey = process.env.BINANCE_API_KEY?.trim();
  const apiSecret = process.env.BINANCE_API_SECRET?.trim();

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

  const dualSide = isFutures
    ? await fetchFuturesDualSide(apiKey, apiSecret)
    : false;

  // Set timestamp AFTER preflight calls so recvWindow never expires
  const timestamp = Date.now();
  const params = new URLSearchParams({
    symbol: pair,
    side,
    type,
    quantity: String(quantity),
    recvWindow: "10000",
    timestamp: String(timestamp),
  });

  if (isFutures && dualSide) {
    params.set("positionSide", side === "BUY" ? "LONG" : "SHORT");
  }

  if (type === "LIMIT" && price !== undefined) {
    params.set("timeInForce", "GTC");
    params.set("price", String(price));
  }

  const signature = signQuery(params.toString(), apiSecret);
  params.set("signature", signature);

  if (mode === "preview") {
    let binanceTestPassed = false;
    let binanceTestNote = "";

    try {
      const testRes = await fetch(`${baseUrl}/order/test`, {
        method: "POST",
        headers: {
          "X-MBX-APIKEY": apiKey,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
        signal: AbortSignal.timeout(10000),
      });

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

    const estimatedNotionalUsd = Number((quantity * referencePrice).toFixed(2));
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
      quantity,
      referencePrice,
      estimatedNotionalUsd,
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
    const levRes = await fetch(`${baseUrl}/leverage`, {
      method: "POST",
      headers: {
        "X-MBX-APIKEY": apiKey,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: levParams.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!levRes.ok) {
      const levErr = (await levRes.json().catch(() => ({}))) as { msg?: string };
      return NextResponse.json(
        {
          error: `Failed to set Binance Futures leverage ${leverage}x (HTTP ${levRes.status})${levErr.msg ? `: ${levErr.msg}` : ""}`,
        },
        { status: levRes.status }
      );
    }
  }

  // Live order submission
  try {
    const orderRes = await fetch(`${baseUrl}/order`, {
      method: "POST",
      headers: {
        "X-MBX-APIKEY": apiKey,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(10000),
    });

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
