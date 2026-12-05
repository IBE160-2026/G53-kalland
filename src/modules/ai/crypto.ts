import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Encryption of the saved AI API key (Story 6.3, AD-21): AES-256-GCM with a random 12-byte IV and the
// 16-byte auth tag, keyed by APP_ENCRYPTION_KEY. Only the ai module calls these, and nothing here logs.

export type EncryptedKey = { ciphertext: string; iv: string; tag: string };

type Env = Readonly<Record<string, string | undefined>>;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

// APP_ENCRYPTION_KEY as 32 bytes, or null when it is unset, not base64 or not exactly 32 bytes.
export function encryptionKey(env: Env = process.env): Buffer | null {
  const value = env.APP_ENCRYPTION_KEY?.trim();
  if (!value || !BASE64.test(value)) return null;
  const key = Buffer.from(value, "base64");
  return key.length === 32 ? key : null;
}

export function encryptKey(plaintext: string, key: Buffer): EncryptedKey {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}

// Throws when the key is wrong or the ciphertext, IV or tag was changed (GCM authentication).
export function decryptKey(encrypted: EncryptedKey, key: Buffer): string {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(encrypted.iv, "base64"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(encrypted.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encrypted.ciphertext, "base64")), decipher.final()]).toString("utf8");
}
