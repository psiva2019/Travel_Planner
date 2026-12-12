import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveEffectiveCredentials } from "@/lib/auth";
import { fetchWithTimeout } from "@/lib/http";
import { BinanceMarketTypeSchema, CryptoSymbolSchema } from "@/lib/schemas";

function signParams(params: URLSearchParams, secret: string): string {
  const sig = createHmac("sha256", secret)
    .update(params.toString())
    .digest("hex");
  params.set("signature", sig);
  return params.toString();
}

async function signedGet<T>(
  urlBase: string,
  extraParams: Record<string, string>,
  apiKey: string,
  apiSecret: string
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const p = new URLSearchParams({
    ...extraParams,
    recvWindow: "10000",
    timestamp: String(Date.now()),
  });
  const qs = signParams(p, apiSecret);
  try {
    const res = await fetchWithTimeout(
      `${urlBase}?${qs}`,
      { cache: "no-store", headers: { "X-MBX-APIKEY": apiKey } },
      8000
    );
    const json = (await res.json().catch(() => null)) as T & { msg?: string };
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: json?.msg ? `${res.status}: ${json.msg}` : `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      data: null,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const mtParsed = BinanceMarketTypeSchema.safeParse(
    searchParams.get("marketType") ?? "FUTURES"
  );
  const marketType = mtParsed.success ? mtParsed.data : "FUTURES";
  const symbolParam = (searchParams.get("symbol") ?? "ALL").toUpperCase();
  const symbolsParam = searchParams.get("symbols");
  let pairs: string[];
  if (symbolParam !== "ALL" && CryptoSymbolSchema.safeParse(symbolParam).success) {
    pairs = [`${symbolParam}USDT`];
  } else if (symbolsParam) {
    const valid = symbolsParam
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter((s) => CryptoSymbolSchema.safeParse(s).success);
    pairs = valid.length > 0 ? valid.map((s) => `${s}USDT`) : ["BTCUSDT", "ETHUSDT"];
  } else {
    pairs = ["BTCUSDT", "ETHUSDT"];
  }

  const creds = await resolveEffectiveCredentials();
  if (!creds.binanceApiKey || !creds.binanceApiSecret) {
    return NextResponse.json(
      {
        error:
          "Binance API credentials are not configured (sign in & save keys in Settings, or set server env).",
      },
      { status: 400 }
    );
  }

  const apiKey = creds.binanceApiKey;
  const apiSecret = creds.binanceApiSecret;

  if (marketType === "FUTURES") {
    const base = "https://fapi.binance.com/fapi/v1";
    const baseV2 = "https://fapi.binance.com/fapi/v2";

    const [openRes, algoRes, posRes, ...tradeResults] = await Promise.all([
      signedGet<Array<Record<string, unknown>>>(
        `${base}/openOrders`,
        {},
        apiKey,
        apiSecret
      ),
      signedGet<Array<Record<string, unknown>>>(
        `${base}/openAlgoOrders`,
        {},
        apiKey,
        apiSecret
      ),
      signedGet<Array<Record<string, unknown>>>(
        `${baseV2}/positionRisk`,
        {},
        apiKey,
        apiSecret
      ),
      ...pairs.map((pair) =>
        signedGet<Array<Record<string, unknown>>>(
          `${base}/userTrades`,
          { symbol: pair, limit: "20" },
          apiKey,
          apiSecret
        )
      ),
    ]);

    const requestFailures = [
      !openRes.ok ? `openOrders: ${openRes.error ?? "request failed"}` : null,
      !algoRes.ok
        ? `openAlgoOrders: ${algoRes.error ?? "request failed"}`
        : null,
      !posRes.ok
        ? `positionRisk: ${posRes.error ?? "request failed"}`
        : null,
      ...tradeResults.flatMap((result, index) =>
        result.ok
          ? []
          : [
              `userTrades ${pairs[index]}: ${result.error ?? "request failed"}`,
            ]
      ),
    ].filter((failure): failure is string => failure !== null);

    if (!openRes.ok && !posRes.ok) {
      return NextResponse.json(
        {
          error: `Binance Futures orders and positions unavailable. ${requestFailures.join("; ")}`,
          details: {
            openOrders: { status: openRes.status, error: openRes.error },
            positionRisk: { status: posRes.status, error: posRes.error },
          },
        },
        {
          status:
            openRes.status >= 400
              ? openRes.status
              : posRes.status >= 400
                ? posRes.status
                : 502,
        }
      );
    }

    const regularOrders = (openRes.data ?? []).map((o) => ({
      orderId: String(o.orderId ?? ""),
      pair: String(o.symbol ?? ""),
      side: String(o.side ?? ""),
      positionSide: String(o.positionSide ?? "BOTH"),
      type: String(o.type ?? ""),
      price: Number(o.price ?? 0),
      origQty: Number(o.origQty ?? 0),
      executedQty: Number(o.executedQty ?? 0),
      status: String(o.status ?? "NEW"),
      time: Number(o.time ?? o.updateTime ?? Date.now()),
      isAlgo: false,
    }));

    const algoOrders = (algoRes.data ?? []).map((a) => ({
      orderId: String(a.algoId ?? a.orderId ?? ""),
      pair: String(a.symbol ?? ""),
      side: String(a.side ?? ""),
      positionSide: String(a.positionSide ?? "BOTH"),
      type: String(a.orderType ?? a.type ?? "CONDITIONAL"),
      price: Number(a.triggerPrice ?? a.price ?? 0),
      origQty: Number(a.quantity ?? 0),
      executedQty: 0,
      status: String(a.algoStatus ?? "NEW"),
      time: Number(a.createTime ?? a.updateTime ?? Date.now()),
      isAlgo: true,
    }));

    const positions = (posRes.data ?? [])
      .filter((p) => Math.abs(Number(p.positionAmt ?? 0)) > 0)
      .map((p) => {
        const amt = Number(p.positionAmt ?? 0);
        return {
          pair: String(p.symbol ?? ""),
          side: amt > 0 ? "LONG" : "SHORT",
          positionSide: String(p.positionSide ?? "BOTH"),
          quantity: Math.abs(amt),
          entryPrice: Number(p.entryPrice ?? 0),
          markPrice: Number(p.markPrice ?? 0),
          unrealizedPnl: Number(Number(p.unRealizedProfit ?? 0).toFixed(4)),
          leverage: Number(p.leverage ?? 1),
        };
      });

    const takenTrades = tradeResults
      .flatMap((r) => r.data ?? [])
      .map((t) => ({
        id: String(t.id ?? ""),
        orderId: String(t.orderId ?? ""),
        pair: String(t.symbol ?? ""),
        side: String(t.side ?? ""),
        price: Number(t.price ?? 0),
        qty: Number(t.qty ?? 0),
        quoteQty: Number(t.quoteQty ?? 0),
        realizedPnl: Number(Number(t.realizedPnl ?? 0).toFixed(4)),
        commission: Number(t.commission ?? 0),
        commissionAsset: String(t.commissionAsset ?? "USDT"),
        time: Number(t.time ?? 0),
      }))
      .sort((a, b) => b.time - a.time)
      .slice(0, 30);

    const totalUnrealizedPnl = Number(
      positions.reduce((acc, p) => acc + p.unrealizedPnl, 0).toFixed(4)
    );
    const totalRealizedPnl = Number(
      takenTrades.reduce((acc, t) => acc + t.realizedPnl, 0).toFixed(4)
    );

    return NextResponse.json(
      {
        marketType,
        openOrders: [...regularOrders, ...algoOrders].sort(
          (a, b) => b.time - a.time
        ),
        positions,
        takenTrades,
        warnings: requestFailures,
        summary: {
          totalUnrealizedPnl,
          totalRealizedPnl,
          netPnl: Number((totalUnrealizedPnl + totalRealizedPnl).toFixed(4)),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // SPOT
  const spotBase = "https://api.binance.com/api/v3";
  const [spotOpenRes, ...spotTrades] = await Promise.all([
    signedGet<Array<Record<string, unknown>>>(
      `${spotBase}/openOrders`,
      {},
      apiKey,
      apiSecret
    ),
    ...pairs.map((pair) =>
      signedGet<Array<Record<string, unknown>>>(
        `${spotBase}/myTrades`,
        { symbol: pair, limit: "20" },
        apiKey,
        apiSecret
      )
    ),
  ]);

  if (!spotOpenRes.ok) {
    return NextResponse.json(
      { error: `Binance Spot orders failed (${spotOpenRes.error})` },
      { status: spotOpenRes.status >= 400 ? spotOpenRes.status : 502 }
    );
  }

  const spotWarnings = spotTrades.flatMap((result, index) =>
    result.ok
      ? []
      : [`myTrades ${pairs[index]}: ${result.error ?? "request failed"}`]
  );

  const openOrders = (spotOpenRes.data ?? []).map((o) => ({
    orderId: String(o.orderId ?? ""),
    pair: String(o.symbol ?? ""),
    side: String(o.side ?? ""),
    positionSide: "SPOT",
    type: String(o.type ?? ""),
    price: Number(o.price ?? 0),
    origQty: Number(o.origQty ?? 0),
    executedQty: Number(o.executedQty ?? 0),
    status: String(o.status ?? "NEW"),
    time: Number(o.time ?? Date.now()),
    isAlgo: false,
  }));

  const takenTrades = spotTrades
    .flatMap((r, idx) =>
      (r.data ?? []).map((t) => ({
        id: String(t.id ?? ""),
        orderId: String(t.orderId ?? ""),
        pair: pairs[idx],
        side: t.isBuyer ? "BUY" : "SELL",
        price: Number(t.price ?? 0),
        qty: Number(t.qty ?? 0),
        quoteQty: Number(t.quoteQty ?? 0),
        realizedPnl: 0, // Spot doesn't track position PnL natively
        commission: Number(t.commission ?? 0),
        commissionAsset: String(t.commissionAsset ?? ""),
        time: Number(t.time ?? 0),
      }))
    )
    .sort((a, b) => b.time - a.time)
    .slice(0, 30);

  return NextResponse.json(
    {
      marketType,
      openOrders,
      positions: [],
      takenTrades,
      warnings: spotWarnings,
      summary: { totalUnrealizedPnl: 0, totalRealizedPnl: 0, netPnl: 0 },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

const CancelOrderSchema = z.object({
  marketType: BinanceMarketTypeSchema.default("FUTURES"),
  pair: z.string().min(4).max(20),
  orderId: z.string().min(1),
  isAlgo: z.boolean().default(false),
});

export async function DELETE(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = CancelOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid cancel order parameters" },
      { status: 400 }
    );
  }

  const creds = await resolveEffectiveCredentials();
  if (!creds.binanceApiKey || !creds.binanceApiSecret) {
    return NextResponse.json(
      { error: "Binance API credentials are not configured." },
      { status: 400 }
    );
  }

  const { marketType, pair, orderId, isAlgo } = parsed.data;
  const endpoint =
    marketType === "FUTURES"
      ? isAlgo
        ? "https://fapi.binance.com/fapi/v1/algoOrder"
        : "https://fapi.binance.com/fapi/v1/order"
      : "https://api.binance.com/api/v3/order";

  const p = new URLSearchParams({
    symbol: pair,
    recvWindow: "10000",
    timestamp: String(Date.now()),
  });
  if (isAlgo && marketType === "FUTURES") {
    p.set("algoId", orderId);
  } else {
    p.set("orderId", orderId);
  }
  const qs = signParams(p, creds.binanceApiSecret);

  try {
    const res = await fetchWithTimeout(
      `${endpoint}?${qs}`,
      {
        method: "DELETE",
        headers: { "X-MBX-APIKEY": creds.binanceApiKey },
      },
      10000
    );
    const json = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!res.ok) {
      return NextResponse.json(
        {
          error: `Cancel failed (HTTP ${res.status})${json.msg ? `: ${String(json.msg)}` : ""}`,
        },
        { status: res.status }
      );
    }

    return NextResponse.json({
      cancelled: true,
      orderId,
      pair,
      status: String(json.status ?? json.algoStatus ?? "CANCELED"),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? `Cancel failed: ${err.message}` : "Cancel failed.",
      },
      { status: 502 }
    );
  }
}
