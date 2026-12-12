import { describe, expect, it } from "vitest";
import { decryptJson, encryptJson, maskSecret } from "@/lib/crypto-vault";

describe("AES-256-GCM crypto vault", () => {
  it("encrypts and decrypts user key payloads", () => {
    const secret = "super-secret-32-byte-test-key";
    const payload = {
      sub: "google_user_123",
      geminiApiKey: "AIzaSyTestKey12345",
      binanceApiKey: "bnKey987654321",
      updatedAt: 1700000000000,
    };

    const token = encryptJson(payload, secret);
    expect(token.startsWith("v1.")).toBe(true);
    expect(token).not.toContain("AIzaSyTestKey12345");

    const decoded = decryptJson<typeof payload>(token, secret);
    expect(decoded).toEqual(payload);
  });

  it("rejects tampered tokens or wrong encryption secrets", () => {
    const token = encryptJson({ sub: "u1", geminiApiKey: "secret" }, "key-a");
    expect(decryptJson(token, "key-b")).toBeNull();
    expect(decryptJson(token + "tamper", "key-a")).toBeNull();
  });

  it("masks secrets safely", () => {
    expect(maskSecret("AIzaSyTestKey9876")).toBe("AIza••••9876");
    expect(maskSecret("short")).toBe("••••••••");
    expect(maskSecret(null)).toBeNull();
  });
});
