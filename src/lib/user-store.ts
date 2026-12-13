import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  decryptJson,
  encryptJson,
  getServerEncryptionSecret,
} from "./crypto-vault";
import type { UserVaultPayload } from "./auth";

export interface StoredUserRecord {
  sub: string;
  email: string;
  name: string;
  passwordSalt: string;
  passwordHash: string;
  encryptedVault?: string;
  createdAt: number;
  updatedAt: number;
}

const DATA_DIR = join(process.cwd(), ".data");
const USERS_FILE = join(DATA_DIR, "users.enc.json");

function readUsersFile(): StoredUserRecord[] {
  try {
    if (!existsSync(USERS_FILE)) return [];
    const raw = readFileSync(USERS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

function writeUsersFile(users: StoredUserRecord[]): void {
  try {
    if (!existsSync(DATA_DIR)) {
      mkdirSync(DATA_DIR, { recursive: true });
    }
    writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), "utf8");
  } catch {
    // On read-only serverless filesystems, cookie-based vault still works
  }
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

export function registerLocalUser(params: {
  name: string;
  email: string;
  password: string;
  initialKeys?: Omit<UserVaultPayload, "sub" | "updatedAt">;
}): { user: StoredUserRecord; vault: UserVaultPayload | null } {
  const normalizedEmail = params.email.trim().toLowerCase();
  const users = readUsersFile();
  if (users.some((u) => u.email === normalizedEmail)) {
    throw new Error("An account with this email already exists.");
  }

  const sub = `local_${randomBytes(12).toString("hex")}`;
  const salt = randomBytes(16).toString("hex");
  const passwordHash = hashPassword(params.password, salt);
  const now = Date.now();

  let vault: UserVaultPayload | null = null;
  let encryptedVault: string | undefined;

  const hasKeys = Boolean(
    params.initialKeys?.aiProvider ||
      params.initialKeys?.aiApiKey ||
      params.initialKeys?.aiBaseUrl ||
      params.initialKeys?.aiPredictModel ||
      params.initialKeys?.aiAssessModel ||
      params.initialKeys?.aiFallbackModels ||
      params.initialKeys?.geminiApiKey ||
      params.initialKeys?.geminiModel ||
      params.initialKeys?.binanceApiKey ||
      params.initialKeys?.binanceApiSecret
  );

  if (hasKeys) {
    const secret = getServerEncryptionSecret();
    if (!secret) {
      throw new Error(
        "Server encryption secret (APP_ENCRYPTION_SECRET) is not configured."
      );
    }
    vault = {
      sub,
      aiProvider: params.initialKeys?.aiProvider,
      aiApiKey: params.initialKeys?.aiApiKey?.trim() || undefined,
      aiBaseUrl: params.initialKeys?.aiBaseUrl?.trim() || undefined,
      aiPredictModel: params.initialKeys?.aiPredictModel?.trim() || undefined,
      aiAssessModel: params.initialKeys?.aiAssessModel?.trim() || undefined,
      aiFallbackModels:
        params.initialKeys?.aiFallbackModels?.trim() || undefined,
      geminiApiKey: params.initialKeys?.geminiApiKey?.trim() || undefined,
      geminiModel: params.initialKeys?.geminiModel?.trim() || undefined,
      binanceApiKey: params.initialKeys?.binanceApiKey?.trim() || undefined,
      binanceApiSecret: params.initialKeys?.binanceApiSecret?.trim() || undefined,
      updatedAt: now,
    };
    encryptedVault = encryptJson(vault, secret);
  }

  const record: StoredUserRecord = {
    sub,
    email: normalizedEmail,
    name: params.name.trim(),
    passwordSalt: salt,
    passwordHash,
    encryptedVault,
    createdAt: now,
    updatedAt: now,
  };

  users.push(record);
  writeUsersFile(users);

  return { user: record, vault };
}

export function verifyLocalUserLogin(
  email: string,
  password: string
): { user: StoredUserRecord; vault: UserVaultPayload | null } {
  const normalizedEmail = email.trim().toLowerCase();
  const users = readUsersFile();
  const user = users.find((u) => u.email === normalizedEmail);
  if (!user) {
    throw new Error("Invalid email or password.");
  }

  const computed = Buffer.from(hashPassword(password, user.passwordSalt), "hex");
  const stored = Buffer.from(user.passwordHash, "hex");
  if (
    computed.length !== stored.length ||
    !timingSafeEqual(computed, stored)
  ) {
    throw new Error("Invalid email or password.");
  }

  let vault: UserVaultPayload | null = null;
  if (user.encryptedVault) {
    const secret = getServerEncryptionSecret();
    if (secret) {
      vault = decryptJson<UserVaultPayload>(user.encryptedVault, secret);
    }
  }

  return { user, vault };
}

export function upsertGoogleUser(params: {
  sub: string;
  email: string;
  name: string;
}): UserVaultPayload | null {
  const users = readUsersFile();
  const idx = users.findIndex((u) => u.sub === params.sub);
  const now = Date.now();

  if (idx === -1) {
    users.push({
      sub: params.sub,
      email: params.email.trim().toLowerCase(),
      name: params.name.trim(),
      passwordSalt: "",
      passwordHash: "",
      createdAt: now,
      updatedAt: now,
    });
    writeUsersFile(users);
    return null;
  }

  users[idx] = {
    ...users[idx],
    email: params.email.trim().toLowerCase(),
    name: params.name.trim(),
    updatedAt: now,
  };
  writeUsersFile(users);
  return loadEncryptedVaultForUser(params.sub);
}

export function saveEncryptedVaultForUser(
  sub: string,
  vault: UserVaultPayload | null
): void {
  const users = readUsersFile();
  const idx = users.findIndex((u) => u.sub === sub);
  if (idx === -1) {
    if (!vault) return;
    const secret = getServerEncryptionSecret();
    if (!secret) return;
    users.push({
      sub,
      email: "",
      name: "Google User",
      passwordSalt: "",
      passwordHash: "",
      encryptedVault: encryptJson(vault, secret),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    writeUsersFile(users);
    return;
  }

  if (!vault) {
    users[idx] = {
      ...users[idx],
      encryptedVault: undefined,
      updatedAt: Date.now(),
    };
  } else {
    const secret = getServerEncryptionSecret();
    if (!secret) return;
    users[idx] = {
      ...users[idx],
      encryptedVault: encryptJson(vault, secret),
      updatedAt: Date.now(),
    };
  }
  writeUsersFile(users);
}

export function loadEncryptedVaultForUser(sub: string): UserVaultPayload | null {
  const users = readUsersFile();
  const user = users.find((u) => u.sub === sub);
  if (!user?.encryptedVault) return null;
  const secret = getServerEncryptionSecret();
  if (!secret) return null;
  const decoded = decryptJson<UserVaultPayload>(user.encryptedVault, secret);
  return decoded && decoded.sub === sub ? decoded : null;
}
