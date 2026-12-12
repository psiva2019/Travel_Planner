import { NextRequest, NextResponse } from "next/server";
import { fetchWithTimeout } from "@/lib/http";
import { CryptoSymbolSchema, getCoinMeta } from "@/lib/schemas";

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("symbol") ?? "";
  // Allow user to type "SUI" or "SUIUSDT"
  const normalized = raw.trim().toUpperCase().replace(/USDT$/, "");
  const parsed = CryptoSymbolSchema.safeParse(normalized);

  if (!parsed.success) {
    return NextResponse.json(
      {
        valid: false,
        error:
          parsed.error.issues[0]?.message ??
          "Enter a valid symbol (2–12 letters/numbers, e.g. SUI, PEPE).",
      },
      { status: 400 }
    );
  }

  const symbol = parsed.data;
  const pair = `${symbol}USDT`;
  const coinMeta = getCoinMeta(symbol);

  const [spotRes, futuresRes, coinGeckoRes] = await Promise.allSettled([
    fetchWithTimeout(
      `https://api.binance.com/api/v3/ticker/price?symbol=${pair}`,
      { cache: "no-store" },
      5000
    ),
    fetchWithTimeout(
      `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${pair}`,
      { cache: "no-store" },
      5000
    ),
    fetchWithTimeout(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${coinMeta.coingeckoId}`,
      { cache: "no-store", headers: { Accept: "application/json" } },
      8000
    ),
  ]);

  let spotPrice: number | null = null;
  let futuresPrice: number | null = null;
  let coinGeckoPrice: number | null = null;

  if (spotRes.status === "fulfilled" && spotRes.value.ok) {
    const json = (await spotRes.value.json().catch(() => null)) as {
      price?: string;
    } | null;
    const p = Number(json?.price ?? 0);
    if (Number.isFinite(p) && p > 0) spotPrice = p;
  }

  if (futuresRes.status === "fulfilled" && futuresRes.value.ok) {
    const json = (await futuresRes.value.json().catch(() => null)) as {
      price?: string;
    } | null;
    const p = Number(json?.price ?? 0);
    if (Number.isFinite(p) && p > 0) futuresPrice = p;
  }

  if (coinGeckoRes.status === "fulfilled" && coinGeckoRes.value.ok) {
    const json = (await coinGeckoRes.value.json().catch(() => null)) as
      | Array<{ current_price?: number }>
      | null;
    const p = Number(json?.[0]?.current_price ?? 0);
    if (Number.isFinite(p) && p > 0) coinGeckoPrice = p;
  }

  const spotAvailable = spotPrice !== null;
  const futuresAvailable = futuresPrice !== null;
  const coinGeckoAvailable = coinGeckoPrice !== null;

  if (!spotAvailable && !futuresAvailable && !coinGeckoAvailable) {
    return NextResponse.json(
      {
        valid: false,
        error: `${pair} was not found on Binance or CoinGecko.`,
      },
      { status: 404 }
    );
  }

  return NextResponse.json(
    {
      valid: true,
      symbol,
      pair,
      spotAvailable,
      futuresAvailable,
      coinGeckoAvailable,
      price: futuresPrice ?? spotPrice ?? coinGeckoPrice,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
