import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { isReservedMediaToken } from './chatFormat';

const CIPHER_PREFIX = 'enc:v1:';
const HKDF_INFO = Buffer.from('jotta-chat-v1', 'utf8');
const IV_BYTES = 12;
const TAG_BYTES = 16;

type GlobalWithChatKey = typeof globalThis & {
  __jottaEphemeralChatKey?: Buffer;
};

function resolveMasterKey(): Buffer {
  const dedicated = process.env.CHAT_ENCRYPTION_KEY?.trim();
  if (dedicated) {
    return Buffer.from(dedicated, 'utf8');
  }
  const authSecret = process.env.NEXTAUTH_SECRET?.trim();
  if (authSecret) {
    return Buffer.from(authSecret, 'utf8');
  }
  const g = globalThis as GlobalWithChatKey;
  if (!g.__jottaEphemeralChatKey) {
    g.__jottaEphemeralChatKey = randomBytes(32);
  }
  return g.__jottaEphemeralChatKey;
}

function deriveConversationKey(conversationId: string): Buffer {
  const master = resolveMasterKey();
  const salt = Buffer.from(conversationId || 'default', 'utf8');
  return Buffer.from(hkdfSync('sha256', master, salt, HKDF_INFO, 32));
}

export function isEncryptedChatContent(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(CIPHER_PREFIX);
}

/**
 * Encrypts DM/group chat text at rest with AES-256-GCM using a per-conversation
 * HKDF-SHA256 derived key and conversationId as AAD.
 *
 * Opaque media tokens (`[[voice:...]]`, `[[image:...]]`) are kept unencrypted so
 * media lookup and orphan cleanup continue to work.
 */
export function encryptChatContent(conversationId: string, plainText: string): string {
  if (!plainText || isReservedMediaToken(plainText) || isEncryptedChatContent(plainText)) {
    return plainText;
  }
  const key = deriveConversationKey(conversationId);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(conversationId, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${CIPHER_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

/**
 * Decrypts AES-256-GCM chat ciphertext stored in the database.
 * Legacy plaintext rows and opaque media tokens pass through untouched.
 */
export function decryptChatContent(conversationId: string, storedText: string): string {
  if (!storedText || !isEncryptedChatContent(storedText)) {
    return storedText;
  }
  const payload = storedText.slice(CIPHER_PREFIX.length);
  const parts = payload.split(':');
  if (parts.length !== 3) {
    return '[Message could not be verified]';
  }
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');
    if (iv.length !== IV_BYTES || authTag.length !== TAG_BYTES) {
      return '[Message could not be verified]';
    }
    const key = deriveConversationKey(conversationId);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(conversationId, 'utf8'));
    decipher.setAuthTag(authTag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    return '[Message could not be verified]';
  }
}
