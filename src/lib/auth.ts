import { cookies } from "next/headers";
import {
  inferOpenAiProviderLabel,
  normalizeOpenAiBaseUrl,
  type AiCallConfig,
  type AiProviderType,
} from "./ai-provider";
import {
  decryptJson,
  encryptJson,
  getServerEncryptionSecret,
  maskSecret,
} from "./crypto-vault";
import { fetchWithTimeout } from "./http";
import { loadEncryptedVaultForUser } from "./user-store";

export const SESSION_COOKIE_NAME = "cap_session_v1";
export const VAULT_COOKIE_NAME = "cap_vault_v1";

export interface GoogleSession {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  exp: number; // epoch ms
}

export interface UserVaultPayload {
  sub: string;
  aiProvider?: AiProviderType;
  aiApiKey?: string;
  aiBaseUrl?: string;
  aiPredictModel?: string;
  aiAssessModel?: string;
  aiFallbackModels?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  geminiPredictModel?: string;
  geminiAssessModel?: string;
  binanceApiKey?: string;
  binanceApiSecret?: string;
  updatedAt: number;
}

export interface EffectiveCredentials {
  aiProvider: AiProviderType;
  aiApiKey: string | null;
  aiBaseUrl: string;
  aiPredictModel: string;
  aiAssessModel: string;
  aiFallbackModels: string[];
  aiProviderLabel: string;
  geminiApiKey: string | null;
  geminiModel: string;
  geminiPredictModel: string;
  geminiAssessModel: string;
  binanceApiKey: string | null;
  binanceApiSecret: string | null;
  source: "user-vault" | "server-env";
  session: GoogleSession | null;
}

export function getGoogleClientId(): string | null {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ||
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    null
  );
}

/**
 * Verifies a Google Identity Services ID token against Google's tokeninfo endpoint.
 */
export async function verifyGoogleIdToken(
  idToken: string
): Promise<GoogleSession> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      "Google Sign-In is not configured (set NEXT_PUBLIC_GOOGLE_CLIENT_ID)."
    );
  }

  const res = await fetchWithTimeout(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    { cache: "no-store" },
    6000
  );
  if (!res.ok) {
    throw new Error(`Google token verification failed (HTTP ${res.status})`);
  }

  const info = (await res.json()) as {
    sub?: string;
    email?: string;
    email_verified?: string;
    name?: string;
    picture?: string;
    aud?: string;
    exp?: string;
  };

  if (info.aud !== clientId) {
    throw new Error("Google token audience mismatch.");
  }
  if (!info.sub || !info.email || info.email_verified !== "true") {
    throw new Error("Google account email is not verified.");
  }

  const expMs = Number(info.exp ?? 0) * 1000;
  if (expMs > 0 && expMs < Date.now()) {
    throw new Error("Google token has expired.");
  }

  return {
    sub: info.sub,
    email: info.email,
    name: info.name ?? info.email,
    picture: info.picture,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
}

export async function getCurrentSession(): Promise<GoogleSession | null> {
  const secret = getServerEncryptionSecret();
  if (!secret) return null;
  try {
    const store = await cookies();
    const raw = store.get(SESSION_COOKIE_NAME)?.value;
    if (!raw) return null;
    const session = decryptJson<GoogleSession>(raw, secret);
    if (!session || !session.sub || session.exp < Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

export async function getUserVault(
  session: GoogleSession | null
): Promise<UserVaultPayload | null> {
  if (!session) return null;
  const secret = getServerEncryptionSecret();
  if (!secret) return null;
  try {
    const store = await cookies();
    const raw = store.get(VAULT_COOKIE_NAME)?.value;
    if (raw) {
      const vault = decryptJson<UserVaultPayload>(raw, secret);
      if (vault && vault.sub === session.sub) return vault;
    }
  } catch {
    // Fall through to persistent user store lookup
  }
  return loadEncryptedVaultForUser(session.sub);
}

export function sealSessionCookie(session: GoogleSession): string | null {
  const secret = getServerEncryptionSecret();
  if (!secret) return null;
  return encryptJson(session, secret);
}

export function sealVaultCookie(vault: UserVaultPayload): string | null {
  const secret = getServerEncryptionSecret();
  if (!secret) return null;
  return encryptJson(vault, secret);
}

export function getMaskedVaultSummary(vault: UserVaultPayload | null) {
  return {
    aiProvider: vault?.aiProvider ?? null,
    aiApiKeyMasked: maskSecret(vault?.aiApiKey),
    aiBaseUrl: vault?.aiBaseUrl ?? null,
    aiPredictModel: vault?.aiPredictModel ?? null,
    aiAssessModel: vault?.aiAssessModel ?? null,
    aiFallbackModels: vault?.aiFallbackModels ?? null,
    geminiApiKeyMasked: maskSecret(vault?.geminiApiKey),
    geminiModel: vault?.geminiModel ?? null,
    geminiPredictModel: vault?.geminiPredictModel ?? vault?.geminiModel ?? null,
    geminiAssessModel: vault?.geminiAssessModel ?? vault?.geminiModel ?? null,
    binanceApiKeyMasked: maskSecret(vault?.binanceApiKey),
    binanceApiSecretMasked: maskSecret(vault?.binanceApiSecret),
    updatedAt: vault?.updatedAt ?? null,
  };
}

/**
 * Resolves effective API credentials:
 * 1. Authenticated user's encrypted HttpOnly vault (if key is set there)
 * 2. Fallback to server environment variables
 */
export async function resolveEffectiveCredentials(): Promise<EffectiveCredentials> {
  const session = await getCurrentSession();
  const vault = await getUserVault(session);

  const envGeminiKey = process.env.GEMINI_API_KEY?.trim() || null;
  const envGeminiModel =
    process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const envPredictModel =
    process.env.GEMINI_PREDICT_MODEL?.trim() || envGeminiModel;
  const envAssessModel =
    process.env.GEMINI_ASSESS_MODEL?.trim() || envGeminiModel;

  const envAiKey =
    process.env.AI_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    null;
  const envAiBaseUrl = normalizeOpenAiBaseUrl(
    process.env.AI_BASE_URL?.trim() || process.env.OPENAI_BASE_URL?.trim()
  );
  const envAiModel =
    process.env.AI_MODEL?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "deepseek-chat";
  const envAiPredictModel =
    process.env.AI_PREDICT_MODEL?.trim() || envAiModel;
  const envAiAssessModel =
    process.env.AI_ASSESS_MODEL?.trim() || envAiModel;
  const envAiFallbackModels = (process.env.AI_FALLBACK_MODELS ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const envBinanceKey = process.env.BINANCE_API_KEY?.trim() || null;
  const envBinanceSecret = process.env.BINANCE_API_SECRET?.trim() || null;

  const hasUserOverride = Boolean(
    vault?.aiProvider ||
      vault?.aiApiKey ||
      vault?.aiBaseUrl ||
      vault?.aiPredictModel ||
      vault?.aiAssessModel ||
      vault?.aiFallbackModels ||
      vault?.geminiApiKey ||
      vault?.geminiModel ||
      vault?.geminiPredictModel ||
      vault?.geminiAssessModel ||
      vault?.binanceApiKey ||
      vault?.binanceApiSecret
  );

  const baseUserModel = vault?.geminiModel?.trim() || envGeminiModel;
  const resolvedGeminiKey = vault?.geminiApiKey?.trim() || envGeminiKey;
  const resolvedAiKey = vault?.aiApiKey?.trim() || envAiKey;
  const resolvedAiBaseUrl = normalizeOpenAiBaseUrl(
    vault?.aiBaseUrl?.trim() || envAiBaseUrl
  );

  const envProviderRaw = process.env.AI_PROVIDER?.trim().toLowerCase();
  const envProvider: AiProviderType | null =
    envProviderRaw === "openai-compatible" || envProviderRaw === "gemini"
      ? envProviderRaw
      : null;

  let aiProvider: AiProviderType;
  if (vault?.aiProvider) {
    aiProvider = vault.aiProvider;
  } else if (vault?.aiApiKey && !vault?.geminiApiKey) {
    aiProvider = "openai-compatible";
  } else if (vault?.geminiApiKey && !vault?.aiApiKey) {
    aiProvider = "gemini";
  } else if (envProvider) {
    aiProvider = envProvider;
  } else if (resolvedAiKey && (!resolvedGeminiKey || process.env.AI_API_KEY?.trim() || process.env.AI_BASE_URL?.trim())) {
    aiProvider = "openai-compatible";
  } else if (resolvedGeminiKey) {
    aiProvider = "gemini";
  } else {
    aiProvider = "openai-compatible";
  }

  const aiProviderLabel =
    aiProvider === "gemini"
      ? "Gemini"
      : inferOpenAiProviderLabel(resolvedAiBaseUrl);

  return {
    aiProvider,
    aiApiKey: resolvedAiKey,
    aiBaseUrl: resolvedAiBaseUrl,
    aiPredictModel: vault?.aiPredictModel?.trim() || envAiPredictModel,
    aiAssessModel: vault?.aiAssessModel?.trim() || envAiAssessModel,
    aiFallbackModels: vault?.aiFallbackModels
      ? vault.aiFallbackModels
          .split(",")
          .map((m) => m.trim())
          .filter(Boolean)
      : envAiFallbackModels,
    aiProviderLabel,
    geminiApiKey: resolvedGeminiKey,
    geminiModel: baseUserModel,
    geminiPredictModel:
      vault?.geminiPredictModel?.trim() ||
      vault?.geminiModel?.trim() ||
      envPredictModel,
    geminiAssessModel:
      vault?.geminiAssessModel?.trim() ||
      vault?.geminiModel?.trim() ||
      envAssessModel,
    binanceApiKey: vault?.binanceApiKey?.trim() || envBinanceKey,
    binanceApiSecret: vault?.binanceApiSecret?.trim() || envBinanceSecret,
    source: hasUserOverride ? "user-vault" : "server-env",
    session,
  };
}

/**
 * Resolves the concrete AiCallConfig for Predict or Assess, handling legacy
 * Gemini-only credential objects as well as OpenAI-compatible configurations.
 */
export function resolveAiCallConfig(
  creds: Partial<EffectiveCredentials>,
  purpose: "predict" | "assess"
): AiCallConfig | null {
  const provider: AiProviderType =
    creds.aiProvider ?? (creds.geminiApiKey ? "gemini" : "openai-compatible");

  if (provider === "openai-compatible") {
    const apiKey = creds.aiApiKey?.trim();
    if (!apiKey) {
      // Fallback to Gemini if user only configured Gemini key
      if (creds.geminiApiKey?.trim()) {
        const model =
          purpose === "predict"
            ? creds.geminiPredictModel || creds.geminiModel || "gemini-3.5-flash-lite"
            : creds.geminiAssessModel || creds.geminiModel || "gemini-3.5-flash-lite";
        return {
          provider: "gemini",
          apiKey: creds.geminiApiKey.trim(),
          model,
          providerLabel: "Gemini",
        };
      }
      return null;
    }
    const baseUrl = normalizeOpenAiBaseUrl(creds.aiBaseUrl);
    const model =
      purpose === "predict"
        ? creds.aiPredictModel || "deepseek-chat"
        : creds.aiAssessModel || "deepseek-chat";
    return {
      provider: "openai-compatible",
      apiKey,
      baseUrl,
      model,
      providerLabel: creds.aiProviderLabel || inferOpenAiProviderLabel(baseUrl),
      fallbackModels: creds.aiFallbackModels,
    };
  }

  const geminiKey = creds.geminiApiKey?.trim();
  if (!geminiKey) {
    if (creds.aiApiKey?.trim()) {
      const baseUrl = normalizeOpenAiBaseUrl(creds.aiBaseUrl);
      const model =
        purpose === "predict"
          ? creds.aiPredictModel || "deepseek-chat"
          : creds.aiAssessModel || "deepseek-chat";
      return {
        provider: "openai-compatible",
        apiKey: creds.aiApiKey.trim(),
        baseUrl,
        model,
        providerLabel: creds.aiProviderLabel || inferOpenAiProviderLabel(baseUrl),
        fallbackModels: creds.aiFallbackModels,
      };
    }
    return null;
  }

  const model =
    purpose === "predict"
      ? creds.geminiPredictModel || creds.geminiModel || "gemini-3.5-flash-lite"
      : creds.geminiAssessModel || creds.geminiModel || "gemini-3.5-flash-lite";

  return {
    provider: "gemini",
    apiKey: geminiKey,
    model,
    providerLabel: "Gemini",
  };
}
