import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getCurrentSession,
  getMaskedVaultSummary,
  getUserVault,
  sealVaultCookie,
  VAULT_COOKIE_NAME,
} from "@/lib/auth";
import { saveEncryptedVaultForUser } from "@/lib/user-store";

const UpdateUserKeysSchema = z.object({
  aiProvider: z.enum(["gemini", "openai-compatible"]).optional(),
  aiApiKey: z.string().max(256).optional(),
  aiBaseUrl: z.string().max(256).optional(),
  aiPredictModel: z.string().max(128).optional(),
  aiAssessModel: z.string().max(128).optional(),
  aiFallbackModels: z.string().max(512).optional(),
  geminiApiKey: z.string().max(256).optional(),
  geminiModel: z.string().max(128).optional(),
  geminiPredictModel: z.string().max(128).optional(),
  geminiAssessModel: z.string().max(128).optional(),
  binanceApiKey: z.string().max(256).optional(),
  binanceApiSecret: z.string().max(256).optional(),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in with Google to access encrypted user keys." },
      { status: 401 }
    );
  }
  const vault = await getUserVault(session);
  return NextResponse.json(
    { vaultSummary: getMaskedVaultSummary(vault) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in with Google before saving encrypted API keys." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = UpdateUserKeysSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid key payload" },
      { status: 400 }
    );
  }

  const existing = await getUserVault(session);
  const nextVault = {
    sub: session.sub,
    aiProvider: parsed.data.aiProvider ?? existing?.aiProvider,
    aiApiKey:
      parsed.data.aiApiKey !== undefined
        ? parsed.data.aiApiKey.trim() || undefined
        : existing?.aiApiKey,
    aiBaseUrl:
      parsed.data.aiBaseUrl !== undefined
        ? parsed.data.aiBaseUrl.trim() || undefined
        : existing?.aiBaseUrl,
    aiPredictModel:
      parsed.data.aiPredictModel !== undefined
        ? parsed.data.aiPredictModel.trim() || undefined
        : existing?.aiPredictModel,
    aiAssessModel:
      parsed.data.aiAssessModel !== undefined
        ? parsed.data.aiAssessModel.trim() || undefined
        : existing?.aiAssessModel,
    aiFallbackModels:
      parsed.data.aiFallbackModels !== undefined
        ? parsed.data.aiFallbackModels.trim() || undefined
        : existing?.aiFallbackModels,
    geminiApiKey:
      parsed.data.geminiApiKey !== undefined
        ? parsed.data.geminiApiKey.trim() || undefined
        : existing?.geminiApiKey,
    geminiModel:
      parsed.data.geminiModel !== undefined
        ? parsed.data.geminiModel.trim() || undefined
        : existing?.geminiModel,
    geminiPredictModel:
      parsed.data.geminiPredictModel !== undefined
        ? parsed.data.geminiPredictModel.trim() || undefined
        : existing?.geminiPredictModel,
    geminiAssessModel:
      parsed.data.geminiAssessModel !== undefined
        ? parsed.data.geminiAssessModel.trim() || undefined
        : existing?.geminiAssessModel,
    binanceApiKey:
      parsed.data.binanceApiKey !== undefined
        ? parsed.data.binanceApiKey.trim() || undefined
        : existing?.binanceApiKey,
    binanceApiSecret:
      parsed.data.binanceApiSecret !== undefined
        ? parsed.data.binanceApiSecret.trim() || undefined
        : existing?.binanceApiSecret,
    updatedAt: Date.now(),
  };

  const sealed = sealVaultCookie(nextVault);
  if (!sealed) {
    return NextResponse.json(
      {
        error:
          "Server encryption secret (APP_ENCRYPTION_SECRET) is not configured in production.",
      },
      { status: 500 }
    );
  }

  saveEncryptedVaultForUser(session.sub, nextVault);

  const res = NextResponse.json({
    saved: true,
    vaultSummary: getMaskedVaultSummary(nextVault),
  });
  res.cookies.set(VAULT_COOKIE_NAME, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
  return res;
}

export async function DELETE() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  saveEncryptedVaultForUser(session.sub, null);
  const res = NextResponse.json({ cleared: true });
  res.cookies.set(VAULT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
