import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getMaskedVaultSummary,
  sealSessionCookie,
  sealVaultCookie,
  SESSION_COOKIE_NAME,
  VAULT_COOKIE_NAME,
  type GoogleSession,
} from "@/lib/auth";
import { registerLocalUser, verifyLocalUserLogin } from "@/lib/user-store";

const RegisterSchema = z.object({
  action: z.literal("register"),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  aiProvider: z.enum(["gemini", "openai-compatible"]).optional(),
  aiApiKey: z.string().max(256).optional(),
  aiBaseUrl: z.string().max(256).optional(),
  aiPredictModel: z.string().max(128).optional(),
  aiAssessModel: z.string().max(128).optional(),
  aiFallbackModels: z.string().max(512).optional(),
  geminiApiKey: z.string().max(256).optional(),
  geminiModel: z.string().max(128).optional(),
  binanceApiKey: z.string().max(256).optional(),
  binanceApiSecret: z.string().max(256).optional(),
});

const LoginSchema = z.object({
  action: z.literal("login"),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const AuthBodySchema = z.discriminatedUnion("action", [
  RegisterSchema,
  LoginSchema,
]);

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = AuthBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid auth request" },
      { status: 400 }
    );
  }

  try {
    const authResult =
      parsed.data.action === "register"
        ? registerLocalUser({
            name: parsed.data.name,
            email: parsed.data.email,
            password: parsed.data.password,
            initialKeys: {
              aiProvider: parsed.data.aiProvider,
              aiApiKey: parsed.data.aiApiKey,
              aiBaseUrl: parsed.data.aiBaseUrl,
              aiPredictModel: parsed.data.aiPredictModel,
              aiAssessModel: parsed.data.aiAssessModel,
              aiFallbackModels: parsed.data.aiFallbackModels,
              geminiApiKey: parsed.data.geminiApiKey,
              geminiModel: parsed.data.geminiModel,
              binanceApiKey: parsed.data.binanceApiKey,
              binanceApiSecret: parsed.data.binanceApiSecret,
            },
          })
        : verifyLocalUserLogin(parsed.data.email, parsed.data.password);

    const session: GoogleSession = {
      sub: authResult.user.sub,
      email: authResult.user.email,
      name: authResult.user.name,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };

    const sealedSession = sealSessionCookie(session);
    if (!sealedSession) {
      return NextResponse.json(
        {
          error:
            "Server encryption secret (APP_ENCRYPTION_SECRET) is not configured in production.",
        },
        { status: 500 }
      );
    }

    const res = NextResponse.json({
      session,
      vaultSummary: getMaskedVaultSummary(authResult.vault),
    });

    res.cookies.set(SESSION_COOKIE_NAME, sealedSession, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });

    if (authResult.vault) {
      const sealedVault = sealVaultCookie(authResult.vault);
      if (sealedVault) {
        res.cookies.set(VAULT_COOKIE_NAME, sealedVault, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 30 * 24 * 60 * 60,
        });
      }
    }

    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Authentication failed." },
      { status: 400 }
    );
  }
}
