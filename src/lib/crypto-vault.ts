import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX = "v1";

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

/**
 * Resolves the server encryption key for AES-256-GCM.
 * In production, prefers APP_ENCRYPTION_SECRET or AUTH_SECRET.
 */
export function getServerEncryptionSecret(): string | null {
  const explicit =
    process.env.APP_ENCRYPTION_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (explicit) return explicit;

  const fallbackEnv =
    process.env.BINANCE_API_SECRET?.trim() ||
    process.env.AI_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim();
  if (fallbackEnv) {
    return `cap_derived_${createHash("sha256").update(fallbackEnv).digest("hex")}`;
  }

  if (process.env.NODE_ENV !== "production") {
    return "cap_dev_local_only_encryption_secret_change_in_prod";
  }

  return null;
}

/**
 * Encrypts a JSON-serializable payload using AES-256-GCM with a random 96-bit IV.
 */
export function encryptJson(payload: unknown, secret: string): string {
  const key = deriveKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/**
 * Decrypts and authenticates an AES-256-GCM token. Returns null if tampered or invalid.
 */
export function decryptJson<T>(token: string, secret: string): T | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 4 || parts[0] !== PREFIX) return null;
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const encrypted = Buffer.from(parts[3], "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;

    const key = deriveKey(secret);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function maskSecret(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}
