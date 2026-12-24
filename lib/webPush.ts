import { createCipheriv, createECDH, createHmac, createPrivateKey, createSign, randomBytes } from 'node:crypto';

export interface WebPushSubscriptionRecord {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

function toBase64Url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str: string): Buffer {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function createVapidJwt(audience: string, subject: string, publicKeyB64Url: string, privateKeyB64Url: string): string {
  const header = toBase64Url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = toBase64Url(Buffer.from(JSON.stringify({ aud: audience, exp, sub: subject })));
  const unsigned = `${header}.${payload}`;

  const pubBytes = fromBase64Url(publicKeyB64Url);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key');
  }
  const x = toBase64Url(pubBytes.subarray(1, 33));
  const y = toBase64Url(pubBytes.subarray(33, 65));

  const keyObj = createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: privateKeyB64Url,
    },
    format: 'jwk',
  });

  const sig = createSign('SHA256').update(unsigned).sign({ key: keyObj, dsaEncoding: 'ieee-p1363' });
  return `${unsigned}.${toBase64Url(sig)}`;
}

function hkdfExtractAndExpand(salt: Buffer, ikm: Buffer, info: Buffer, length: number): Buffer {
  const prk = createHmac('sha256', salt).update(ikm).digest();
  const infoAndCounter = Buffer.concat([info, Buffer.from([1])]);
  return createHmac('sha256', prk).update(infoAndCounter).digest().subarray(0, length);
}

function encryptAes128GcmPayload(
  sub: WebPushSubscriptionRecord,
  plaintext: Buffer
): Buffer {
  const clientPublicKey = fromBase64Url(sub.keys.p256dh);
  const authSecret = fromBase64Url(sub.keys.auth);

  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const serverPublicKey = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(clientPublicKey);

  const salt = randomBytes(16);

  // RFC 8291 WebPush info
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    clientPublicKey,
    serverPublicKey,
  ]);
  const ikm = hkdfExtractAndExpand(authSecret, sharedSecret, keyInfo, 32);
  const cek = hkdfExtractAndExpand(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdfExtractAndExpand(salt, ikm, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const padded = Buffer.concat([plaintext, Buffer.from([2])]); // record delimiter 0x02
  const ciphertext = Buffer.concat([cipher.update(padded), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const header = Buffer.alloc(16 + 4 + 1 + serverPublicKey.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(serverPublicKey.length, 20);
  serverPublicKey.copy(header, 21);

  return Buffer.concat([header, ciphertext, authTag]);
}

export function parsePushSubscriptionInput(rawBody: unknown): WebPushSubscriptionRecord | null {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return null;
  }
  const container = rawBody as Record<string, unknown>;
  const candidate =
    container.subscription &&
    typeof container.subscription === 'object' &&
    !Array.isArray(container.subscription)
      ? (container.subscription as Record<string, unknown>)
      : container;

  const endpoint = typeof candidate.endpoint === 'string' ? candidate.endpoint.trim() : '';
  const keys =
    candidate.keys && typeof candidate.keys === 'object' && !Array.isArray(candidate.keys)
      ? (candidate.keys as Record<string, unknown>)
      : null;
  const p256dh = keys && typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = keys && typeof keys.auth === 'string' ? keys.auth.trim() : '';

  if (!endpoint || !p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth } };
}

export function buildWebPushRequest(params: {
  sub: WebPushSubscriptionRecord;
  payload: { title: string; body: string; url?: string; tag?: string };
  publicKey: string;
  privateKey: string;
  subject?: string;
}): {
  url: string;
  headers: Record<string, string>;
  body: Buffer;
} {
  const subject = params.subject?.trim() || 'mailto:support@jotta.ng';
  const endpointUrl = new URL(params.sub.endpoint);
  const audience = `${endpointUrl.protocol}//${endpointUrl.host}`;
  const jwt = createVapidJwt(audience, subject, params.publicKey, params.privateKey);
  const body = encryptAes128GcmPayload(
    params.sub,
    Buffer.from(JSON.stringify(params.payload), 'utf8')
  );

  return {
    url: params.sub.endpoint,
    headers: {
      Authorization: `vapid t=${jwt}, k=${params.publicKey}`,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: '86400',
    },
    body,
  };
}

export function isWebPushConfigured(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim());
}

export async function sendWebPushNotification(
  sub: WebPushSubscriptionRecord,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<{ ok: boolean; status: number; error?: string }> {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) {
    return { ok: false, status: 0, error: 'Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY.' };
  }

  let reqParams: ReturnType<typeof buildWebPushRequest>;
  try {
    reqParams = buildWebPushRequest({
      sub,
      payload,
      publicKey: pub,
      privateKey: priv,
      subject: process.env.VAPID_SUBJECT,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid VAPID key or subscription payload.';
    console.warn('Web Push build failed:', msg);
    return { ok: false, status: 0, error: msg };
  }

  const res = await fetch(reqParams.url, {
    method: 'POST',
    headers: reqParams.headers,
    body: new Uint8Array(reqParams.body),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const text = (await res.text().catch(() => '')).trim().slice(0, 200);
    return { ok: false, status: res.status, error: text || `Push service returned HTTP ${res.status}.` };
  }

  return { ok: true, status: res.status };
}

