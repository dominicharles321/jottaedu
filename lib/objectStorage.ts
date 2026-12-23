import { createHmac, createHash, randomUUID } from 'node:crypto';

export type StorageBackend = 's3' | 'vercel_blob' | 'cloudinary' | 'inline';

export interface StorageRef {
  backend: Exclude<StorageBackend, 'inline'>;
  key: string;
  url?: string;
}

const EXT_PREFIX = 'ext://';
const STORAGE_FETCH_TIMEOUT_MS = 8000;

export function isExternalPointer(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(EXT_PREFIX);
}

export function encodeStoragePointer(ref: StorageRef): string {
  return `${EXT_PREFIX}${JSON.stringify(ref)}`;
}

export function decodeStoragePointer(value: string | null | undefined): StorageRef | null {
  if (!isExternalPointer(value)) return null;
  try {
    const raw = JSON.parse(value!.slice(EXT_PREFIX.length)) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const rec = raw as Record<string, unknown>;
    if (
      (rec.backend === 's3' || rec.backend === 'vercel_blob' || rec.backend === 'cloudinary') &&
      typeof rec.key === 'string' &&
      rec.key.trim().length > 0
    ) {
      return {
        backend: rec.backend,
        key: rec.key,
        ...(typeof rec.url === 'string' && rec.url.startsWith('https://') ? { url: rec.url } : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export type MediaKind = 'image' | 'audio';

export function hasS3Config(): boolean {
  return Boolean(
    process.env.S3_BUCKET?.trim() &&
      process.env.S3_ACCESS_KEY_ID?.trim() &&
      process.env.S3_SECRET_ACCESS_KEY?.trim()
  );
}

export function hasBlobConfig(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export function hasCloudinaryConfig(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

function getPreferredExternalBackends(kind: MediaKind): Array<Exclude<StorageBackend, 'inline'>> {
  const order: Array<Exclude<StorageBackend, 'inline'>> =
    kind === 'image'
      ? ['cloudinary', 'vercel_blob', 's3']
      : ['vercel_blob', 's3', 'cloudinary'];

  return order.filter((backend) => {
    if (backend === 's3') return hasS3Config();
    if (backend === 'vercel_blob') return hasBlobConfig();
    return hasCloudinaryConfig();
  });
}

export function resolveStorageBackend(kind: MediaKind): StorageBackend {
  const available = getPreferredExternalBackends(kind);
  return available[0] ?? 'inline';
}

export function getActiveStorageBackend(): StorageBackend {
  return resolveStorageBackend('audio') !== 'inline'
    ? resolveStorageBackend('audio')
    : resolveStorageBackend('image');
}

export function getStorageRoutingSummary(): {
  images: StorageBackend;
  audio: StorageBackend;
  configured: { s3: boolean; vercelBlob: boolean; cloudinary: boolean };
} {
  return {
    images: resolveStorageBackend('image'),
    audio: resolveStorageBackend('audio'),
    configured: {
      s3: hasS3Config(),
      vercelBlob: hasBlobConfig(),
      cloudinary: hasCloudinaryConfig(),
    },
  };
}

export function optimizeCloudinaryImageUrl(url: string): string {
  const marker = '/image/upload/';
  if (!url.startsWith('https://res.cloudinary.com/') || !url.includes(marker)) {
    return url;
  }
  if (url.includes('/image/upload/f_auto,q_auto')) {
    return url;
  }
  return url.replace(marker, `${marker}f_auto,q_auto/`);
}

export function getPublicMediaRedirectUrl(
  storedValue: string,
  kind: MediaKind = 'image'
): string | null {
  const ref = decodeStoragePointer(storedValue);
  if (!ref?.url || !ref.url.startsWith('https://')) return null;
  if (kind === 'image' && ref.backend === 'cloudinary') {
    return optimizeCloudinaryImageUrl(ref.url);
  }
  return ref.url;
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

function formatAmzDates(now: Date = new Date()): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function buildS3Target(objectKey: string): {
  endpointUrl: string;
  host: string;
  canonicalUri: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string | null;
} {
  const bucket = process.env.S3_BUCKET!.trim();
  const region = process.env.S3_REGION?.trim() || 'auto';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID!.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY!.trim();
  const customEndpoint = process.env.S3_ENDPOINT?.trim().replace(/\/+$/, '');
  const cleanKey = objectKey.replace(/^\/+/, '');

  if (customEndpoint) {
    const parsed = new URL(customEndpoint);
    const basePath = parsed.pathname.replace(/\/+$/, '');
    const canonicalUri = `${basePath}/${encodeURIComponent(bucket)}/${cleanKey
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    return {
      endpointUrl: `${parsed.origin}${canonicalUri}`,
      host: parsed.host,
      canonicalUri,
      region,
      accessKeyId,
      secretAccessKey,
      publicBaseUrl: process.env.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') || null,
    };
  }

  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const canonicalUri = `/${cleanKey.split('/').map(encodeURIComponent).join('/')}`;
  return {
    endpointUrl: `https://${host}${canonicalUri}`,
    host,
    canonicalUri,
    region,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') || null,
  };
}

function signS3Request(params: {
  method: 'PUT' | 'GET' | 'DELETE';
  objectKey: string;
  payload: Buffer | string;
  contentType?: string;
}): { url: string; headers: Record<string, string> } {
  const target = buildS3Target(params.objectKey);
  const { amzDate, dateStamp } = formatAmzDates();
  const payloadHash = sha256Hex(params.payload);

  const headerPairs: Array<[string, string]> = [
    ['host', target.host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
  ];
  if (params.contentType) {
    headerPairs.push(['content-type', params.contentType]);
  }
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headerPairs.map(([k]) => k).join(';');
  const canonicalRequest = [
    params.method,
    target.canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${target.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${target.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, target.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const headers: Record<string, string> = {
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: `AWS4-HMAC-SHA256 Credential=${target.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  if (params.contentType) {
    headers['Content-Type'] = params.contentType;
  }
  return { url: target.endpointUrl, headers };
}

function sanitizeKeySegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9._/-]/g, '_').replace(/\/+/g, '/').replace(/^\/+/, '');
}

export async function uploadObjectBytes(params: {
  folder: 'yard-images' | 'yard-voice' | 'admin-diagrams' | 'tts-audio';
  filename?: string;
  mimeType: string;
  bytes: Buffer;
}): Promise<{ storedValue: string; backend: StorageBackend }> {
  const kind: MediaKind =
    params.mimeType.startsWith('audio/') ||
    params.folder === 'yard-voice' ||
    params.folder === 'tts-audio'
      ? 'audio'
      : 'image';
  const candidates = getPreferredExternalBackends(kind);
  if (candidates.length === 0) {
    return { storedValue: params.bytes.toString('base64'), backend: 'inline' };
  }

  const ext =
    params.mimeType.includes('png')
      ? 'png'
      : params.mimeType.includes('webp')
        ? 'webp'
        : params.mimeType.includes('gif')
          ? 'gif'
          : params.mimeType.includes('wav')
            ? 'wav'
            : params.mimeType.includes('webm')
              ? 'webm'
              : params.mimeType.includes('mp4')
                ? 'm4a'
                : params.mimeType.includes('ogg')
                  ? 'ogg'
                  : 'jpg';

  const objectKey = sanitizeKeySegment(
    `${params.folder}/${params.filename ? `${params.filename}` : `${Date.now()}-${randomUUID()}.${ext}`}`
  );

  let lastError: unknown = null;
  for (const backend of candidates) {
    try {
      if (backend === 's3') {
        const signed = signS3Request({
          method: 'PUT',
          objectKey,
          payload: params.bytes,
          contentType: params.mimeType,
        });
        const res = await fetch(signed.url, {
          method: 'PUT',
          headers: signed.headers,
          body: new Uint8Array(params.bytes),
          signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS),
        });
        if (!res.ok) {
          throw new Error(`S3/R2 upload failed (${res.status})`);
        }
        const base = process.env.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
        const ref: StorageRef = {
          backend: 's3',
          key: objectKey,
          ...(base ? { url: `${base}/${objectKey}` } : {}),
        };
        return { storedValue: encodeStoragePointer(ref), backend: 's3' };
      }

      if (backend === 'vercel_blob') {
        const token = process.env.BLOB_READ_WRITE_TOKEN!.trim();
        const res = await fetch(`https://blob.vercel-storage.com/${objectKey}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': params.mimeType,
            'x-api-version': '7',
            'x-content-type': params.mimeType,
          },
          body: new Uint8Array(params.bytes),
          signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS),
        });
        if (!res.ok) {
          throw new Error(`Vercel Blob upload failed (${res.status})`);
        }
        const json = (await res.json()) as { url?: string; pathname?: string };
        const ref: StorageRef = {
          backend: 'vercel_blob',
          key: json.pathname || objectKey,
          ...(typeof json.url === 'string' ? { url: json.url } : {}),
        };
        return { storedValue: encodeStoragePointer(ref), backend: 'vercel_blob' };
      }

      // Cloudinary signed upload
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME!.trim();
      const apiKey = process.env.CLOUDINARY_API_KEY!.trim();
      const apiSecret = process.env.CLOUDINARY_API_SECRET!.trim();
      const timestamp = Math.floor(Date.now() / 1000);
      const publicId = objectKey.replace(/\.[^.]+$/, '');
      const resourceType = params.mimeType.startsWith('audio/') ? 'video' : 'image';
      const toSign = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
      const signature = createHash('sha1').update(toSign).digest('hex');

      const form = new FormData();
      form.set('file', `data:${params.mimeType};base64,${params.bytes.toString('base64')}`);
      form.set('public_id', publicId);
      form.set('timestamp', String(timestamp));
      form.set('api_key', apiKey);
      form.set('signature', signature);

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`Cloudinary upload failed (${res.status})`);
      }
      const json = (await res.json()) as { secure_url?: string; public_id?: string };
      const ref: StorageRef = {
        backend: 'cloudinary',
        key: `${resourceType}:${json.public_id || publicId}`,
        ...(typeof json.secure_url === 'string' ? { url: json.secure_url } : {}),
      };
      return { storedValue: encodeStoragePointer(ref), backend: 'cloudinary' };
    } catch (err) {
      lastError = err;
      console.warn(`Storage backend "${backend}" upload failed, trying fallback:`, err);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All configured storage backends failed.');
}

export async function readStoredMediaBytes(storedValue: string): Promise<Buffer | null> {
  const ref = decodeStoragePointer(storedValue);
  if (!ref) {
    return Buffer.from(storedValue, 'base64');
  }

  if (ref.backend === 's3') {
    if (ref.url) {
      const direct = await fetch(ref.url, { signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS) }).catch(() => null);
      if (direct?.ok) return Buffer.from(await direct.arrayBuffer());
    }
    if (!hasS3Config()) return null;
    const signed = signS3Request({
      method: 'GET',
      objectKey: ref.key,
      payload: '',
    });
    const res = await fetch(signed.url, {
      method: 'GET',
      headers: signed.headers,
      signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS),
    }).catch(() => null);
    if (!res?.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }

  if (ref.url) {
    const res = await fetch(ref.url, { signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS) }).catch(() => null);
    if (!res?.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }

  return null;
}

export async function deleteStoredMediaObject(storedValue: string): Promise<boolean> {
  const ref = decodeStoragePointer(storedValue);
  if (!ref) return true; // inline row will be deleted from DB directly

  try {
    if (ref.backend === 's3' && hasS3Config()) {
      const signed = signS3Request({
        method: 'DELETE',
        objectKey: ref.key,
        payload: '',
      });
      const res = await fetch(signed.url, {
        method: 'DELETE',
        headers: signed.headers,
        signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS),
      });
      return res.ok || res.status === 404;
    }

    if (ref.backend === 'vercel_blob' && process.env.BLOB_READ_WRITE_TOKEN?.trim() && ref.url) {
      const res = await fetch('https://blob.vercel-storage.com/delete', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN.trim()}`,
          'Content-Type': 'application/json',
          'x-api-version': '7',
        },
        body: JSON.stringify({ urls: [ref.url] }),
        signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS),
      });
      return res.ok;
    }

    if (
      ref.backend === 'cloudinary' &&
      process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
    ) {
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME.trim();
      const apiKey = process.env.CLOUDINARY_API_KEY.trim();
      const apiSecret = process.env.CLOUDINARY_API_SECRET.trim();
      const [resourceType, ...rest] = ref.key.split(':');
      const publicId = rest.join(':') || ref.key;
      const type = resourceType === 'video' ? 'video' : 'image';
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = createHash('sha1')
        .update(`public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
        .digest('hex');

      const form = new FormData();
      form.set('public_id', publicId);
      form.set('timestamp', String(timestamp));
      form.set('api_key', apiKey);
      form.set('signature', signature);

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${type}/destroy`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(STORAGE_FETCH_TIMEOUT_MS),
      });
      return res.ok;
    }
  } catch (err) {
    console.warn('External media delete failed:', err);
  }
  return false;
}
