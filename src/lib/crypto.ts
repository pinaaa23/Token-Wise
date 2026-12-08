import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;

export interface EncryptedSecret {
  encryptedApiKey: string;
  keyIv: string;
  keyAuthTag: string;
  keyPreview: string;
}

function resolveMasterKey(overrideHex?: string): Buffer {
  const hexKey = (overrideHex ?? process.env.TOKENWISE_ENCRYPTION_KEY ?? "").trim();
  if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error(
      "TOKENWISE_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)."
    );
  }
  return Buffer.from(hexKey, "hex");
}

/** Generate a non-sensitive preview of an API key for UI display. */
export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return "••••••••";
  }
  const prefix = trimmed.slice(0, Math.min(7, trimmed.length - 4));
  const suffix = trimmed.slice(-4);
  return `${prefix}...${suffix}`;
}

/** Encrypt a provider API key using AES-256-GCM at rest. */
export function encryptSecret(
  plaintext: string,
  masterKeyHex?: string
): EncryptedSecret {
  const normalized = plaintext.trim();
  if (!normalized) {
    throw new Error("Cannot encrypt an empty secret.");
  }

  const key = resolveMasterKey(masterKeyHex);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(normalized, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedApiKey: encrypted.toString("base64"),
    keyIv: iv.toString("hex"),
    keyAuthTag: authTag.toString("hex"),
    keyPreview: maskApiKey(normalized),
  };
}

/** Decrypt an encrypted provider API key strictly on the server. */
export function decryptSecret(
  payload: Pick<EncryptedSecret, "encryptedApiKey" | "keyIv" | "keyAuthTag">,
  masterKeyHex?: string
): string {
  const key = resolveMasterKey(masterKeyHex);
  const iv = Buffer.from(payload.keyIv, "hex");
  const authTag = Buffer.from(payload.keyAuthTag, "hex");
  const encryptedBuffer = Buffer.from(payload.encryptedApiKey, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encryptedBuffer),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/** Compute a deterministic SHA-256 hex digest for hashing content or cache keys. */
export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}
