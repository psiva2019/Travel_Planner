import { NextRequest, NextResponse } from "next/server";
import { fetchBinanceBalanceSizing } from "@/lib/binance-account";
import {
  BinanceMarketTypeSchema,
  CryptoSymbolSchema,
} from "@/lib/schemas";

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const marketTypeParsed = BinanceMarketTypeSchema.safeParse(
    searchParams.get("marketType") ?? "FUTURES"
  );
  const symbolParsed = CryptoSymbolSchema.safeParse(
    searchParams.get("symbol") ?? "BTC"
  );
  const allocRaw = Number(searchParams.get("allocationPct") ?? "10");
  const allocationPct =
    Number.isFinite(allocRaw) && allocRaw >= 1 && allocRaw <= 100
      ? allocRaw
      : 10;

  if (!marketTypeParsed.success || !symbolParsed.success) {
    return NextResponse.json(
      { error: "Invalid marketType or symbol" },
      { status: 400 }
    );
  }

  const sizing = await fetchBinanceBalanceSizing(
    marketTypeParsed.data,
    symbolParsed.data,
    allocationPct
  );

  if (!sizing.available) {
    return NextResponse.json({ error: sizing.note }, { status: 400 });
  }

  return NextResponse.json(sizing, {
    headers: { "Cache-Control": "no-store" },
  });
}
