import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { fetchBinanceMarket } from "@/lib/market-data";
import { BinanceOrderRequestSchema } from "@/lib/schemas";

function signQuery(queryString: string, secret: string): string {
  return createHmac("sha256", secret).update(queryString).digest("hex");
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

  const { mode, symbol, side, type, quantity, price, confirmed } = parsed.data;
  const apiKey = process.env.BINANCE_API_KEY?.trim();
  const apiSecret = process.env.BINANCE_API_SECRET?.trim();

  if (!apiKey || !apiSecret) {
    return NextResponse.json(
      {
        error:
          "Binance Spot API credentials (BINANCE_API_KEY and BINANCE_API_SECRET) are not configured on the server.",
      },
      { status: 400 }
    );
  }

  if (mode === "submit" && confirmed !== true) {
    return NextResponse.json(
      {
        error:
          "Explicit user confirmation (confirmed: true) is required before submitting a live Binance Spot order.",
      },
      { status: 400 }
    );
  }

  const pair = `${symbol}USDT`;
  const timestamp = Date.now();

  const params = new URLSearchParams({
    symbol: pair,
    side,
    type,
    quantity: String(quantity),
    recvWindow: "5000",
    timestamp: String(timestamp),
  });

  if (type === "LIMIT" && price !== undefined) {
    params.set("timeInForce", "GTC");
    params.set("price", String(price));
  }

  const signature = signQuery(params.toString(), apiSecret);
  params.set("signature", signature);

  if (mode === "preview") {
    let referencePrice = price ?? 0;
    try {
      if (!referencePrice) {
        const market = await fetchBinanceMarket(symbol, "1h");
        referencePrice = market.ticker.price;
      }
    } catch {
      return NextResponse.json(
        {
          error:
            "Unable to fetch live Binance reference price for order preview.",
        },
        { status: 502 }
      );
    }

    let binanceTestPassed = false;
    let binanceTestNote = "";

    try {
      const testRes = await fetch("https://api.binance.com/api/v3/order/test", {
        method: "POST",
        headers: {
          "X-MBX-APIKEY": apiKey,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
        signal: AbortSignal.timeout(8000),
      });

      if (testRes.ok) {
        binanceTestPassed = true;
        binanceTestNote = "Binance /api/v3/order/test validation passed.";
      } else {
        const errJson = (await testRes.json().catch(() => ({}))) as {
          msg?: string;
          code?: number;
        };
        binanceTestNote = `Binance test endpoint returned HTTP ${testRes.status}${errJson.msg ? `: ${errJson.msg}` : ""}`;
      }
    } catch (err) {
      binanceTestNote =
        err instanceof Error
          ? `Binance test request failed: ${err.message}`
          : "Binance test request failed.";
    }

    return NextResponse.json({
      mode: "preview",
      pair,
      side,
      type,
      quantity,
      referencePrice,
      estimatedNotionalUsd: Number((quantity * referencePrice).toFixed(2)),
      binanceTestPassed,
      binanceTestNote,
      timestamp,
    });
  }

  // Live order submission
  try {
    const orderRes = await fetch("https://api.binance.com/api/v3/order", {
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
          error: `Binance order failed (HTTP ${orderRes.status})${data.msg ? `: ${String(data.msg)}` : ""}`,
        },
        { status: orderRes.status }
      );
    }

    return NextResponse.json({
      mode: "submit",
      orderId: (data.orderId as number | string) ?? "unknown",
      pair: String(data.symbol ?? pair),
      side,
      type,
      status: String(data.status ?? "SUBMITTED"),
      executedQty: String(data.executedQty ?? "0"),
      cummulativeQuoteQty: String(data.cummulativeQuoteQty ?? "0"),
      transactTime: Number(data.transactTime ?? Date.now()),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to submit Binance order: ${err.message}`
            : "Failed to submit Binance order.",
      },
      { status: 502 }
    );
  }
}
