import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getCurrentSession,
  getGoogleClientId,
  getMaskedVaultSummary,
  getUserVault,
  sealSessionCookie,
  sealVaultCookie,
  SESSION_COOKIE_NAME,
  VAULT_COOKIE_NAME,
  verifyGoogleIdToken,
} from "@/lib/auth";
import { upsertGoogleUser } from "@/lib/user-store";

const GoogleSignInBodySchema = z.object({
  credential: z.string().min(20, "Missing Google ID token"),
});

export async function GET() {
  const googleClientId = getGoogleClientId();
  const session = await getCurrentSession();
  const vault = await getUserVault(session);

  return NextResponse.json(
    {
      googleConfigured: Boolean(googleClientId),
      googleClientId,
      session,
      vaultSummary: session ? getMaskedVaultSummary(vault) : null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = GoogleSignInBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid sign-in payload" },
      { status: 400 }
    );
  }

  try {
    const session = await verifyGoogleIdToken(parsed.data.credential);
    const sealed = sealSessionCookie(session);
    if (!sealed) {
      return NextResponse.json(
        {
          error:
            "Server encryption secret (APP_ENCRYPTION_SECRET) is not configured in production.",
        },
        { status: 500 }
      );
    }

    const existingVault = upsertGoogleUser(session);
    const vault = existingVault ?? (await getUserVault(session));
    const res = NextResponse.json({
      session,
      vaultSummary: getMaskedVaultSummary(vault),
    });

    res.cookies.set(SESSION_COOKIE_NAME, sealed, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });

    if (vault) {
      const sealedVault = sealVaultCookie(vault);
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
      {
        error:
          err instanceof Error ? err.message : "Google authentication failed.",
      },
      { status: 401 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ signedOut: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(VAULT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
