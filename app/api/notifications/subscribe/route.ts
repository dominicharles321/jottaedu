import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { PUSH_SUBS_PREFIX } from '@/lib/notify';
import { checkAndRecordRateLimit } from '@/lib/security';
import { isWebPushConfigured, type WebPushSubscriptionRecord } from '@/lib/webPush';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    pushConfigured: isWebPushConfigured(),
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || process.env.VAPID_PUBLIC_KEY?.trim() || null,
  });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to enable push alerts.' }, { status: 401 });
  }

  const rate = await checkAndRecordRateLimit(userId, 'push_subscribe', 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid subscription payload.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid subscription payload.' }, { status: 400 });
  }
  const raw = body as Record<string, unknown>;
  const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : '';
  const keys =
    raw.keys && typeof raw.keys === 'object' && !Array.isArray(raw.keys)
      ? (raw.keys as Record<string, unknown>)
      : null;
  const p256dh = keys && typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = keys && typeof keys.auth === 'string' ? keys.auth.trim() : '';

  if (!endpoint.startsWith('https://') || endpoint.length > 512 || !p256dh || !auth) {
    return NextResponse.json({ error: 'Invalid browser push subscription.' }, { status: 400 });
  }

  const sub: WebPushSubscriptionRecord = { endpoint, keys: { p256dh, auth } };
  const key = `${PUSH_SUBS_PREFIX}${userId}`;
  const existing = await db.systemSetting.findUnique({ where: { key }, select: { value: true } });
  const rawVal = existing?.value as unknown as { subs?: unknown } | null;
  const prev = Array.isArray(rawVal?.subs)
    ? (rawVal.subs as WebPushSubscriptionRecord[])
    : [];
  const next = [sub, ...prev.filter((s) => s.endpoint !== endpoint)].slice(0, 5);

  await db.systemSetting.upsert({
    where: { key },
    create: { key, value: { subs: next } as unknown as Prisma.InputJsonValue },
    update: { value: { subs: next } as unknown as Prisma.InputJsonValue },
  });

  return NextResponse.json({ subscribed: true });
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  }

  const key = `${PUSH_SUBS_PREFIX}${userId}`;
  let endpoint = '';
  try {
    const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
    if (body && typeof body.endpoint === 'string') endpoint = body.endpoint.trim();
  } catch {
    // remove all
  }

  if (!endpoint) {
    await db.systemSetting.deleteMany({ where: { key } });
  } else {
    const existing = await db.systemSetting.findUnique({ where: { key }, select: { value: true } });
    const rawVal = existing?.value as unknown as { subs?: unknown } | null;
    const prev = Array.isArray(rawVal?.subs)
      ? (rawVal.subs as WebPushSubscriptionRecord[])
      : [];
    const next = prev.filter((s) => s.endpoint !== endpoint);
    await db.systemSetting.upsert({
      where: { key },
      create: { key, value: { subs: next } as unknown as Prisma.InputJsonValue },
      update: { value: { subs: next } as unknown as Prisma.InputJsonValue },
    });
  }

  return NextResponse.json({ subscribed: false });
}
