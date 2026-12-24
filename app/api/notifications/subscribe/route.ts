import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { PUSH_SUBS_PREFIX } from '@/lib/notify';
import { checkAndRecordRateLimit, isAllowedPushEndpoint } from '@/lib/security';
import {
  isWebPushConfigured,
  parsePushSubscriptionInput,
  type WebPushSubscriptionRecord,
} from '@/lib/webPush';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const pushConfigured = isWebPushConfigured();
  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
    process.env.VAPID_PUBLIC_KEY?.trim() ||
    null;

  const session = await getServerSession(authOptions);
  const userId = session?.user?.id ?? null;
  const endpointParam = new URL(request.url).searchParams.get('endpoint')?.trim() ?? '';

  let subscribed = false;
  let subscriptionCount = 0;

  if (userId) {
    const existing = await db.systemSetting
      .findUnique({ where: { key: `${PUSH_SUBS_PREFIX}${userId}` }, select: { value: true } })
      .catch(() => null);
    const rawVal = existing?.value as unknown as { subs?: unknown } | null;
    const subs = Array.isArray(rawVal?.subs)
      ? (rawVal.subs as WebPushSubscriptionRecord[]).filter((s) => Boolean(s?.endpoint))
      : [];
    subscriptionCount = subs.length;
    subscribed = endpointParam
      ? subs.some((s) => s.endpoint === endpointParam)
      : subs.length > 0;
  }

  return NextResponse.json({
    configured: pushConfigured,
    pushConfigured,
    publicKey,
    subscribed,
    subscriptionCount,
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

  const sub = parsePushSubscriptionInput(body);
  if (!sub || !isAllowedPushEndpoint(sub.endpoint)) {
    return NextResponse.json({ error: 'Invalid browser push subscription.' }, { status: 400 });
  }

  const key = `${PUSH_SUBS_PREFIX}${userId}`;
  const existing = await db.systemSetting.findUnique({ where: { key }, select: { value: true } });
  const rawVal = existing?.value as unknown as { subs?: unknown } | null;
  const prev = Array.isArray(rawVal?.subs)
    ? (rawVal.subs as WebPushSubscriptionRecord[])
    : [];
  const next = [sub, ...prev.filter((s) => s.endpoint !== sub.endpoint)].slice(0, 5);

  await db.systemSetting.upsert({
    where: { key },
    create: { key, value: { subs: next } as unknown as Prisma.InputJsonValue },
    update: { value: { subs: next } as unknown as Prisma.InputJsonValue },
  });

  return NextResponse.json({ subscribed: true, subscriptionCount: next.length });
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
