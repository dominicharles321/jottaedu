import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireAdmin } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { sanitizePlainText } from '@/lib/security';
import {
  resolveMonthKey,
  sanitizePayoutLedger,
  sanitizeRewardsConfig,
  type RewardsPayoutEntry,
} from '@/lib/rewards';
import {
  getRewardsConfigKey,
  getRewardsPayoutsKey,
  loadRewardsMonthSnapshot,
} from '@/lib/rewardsServer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const url = new URL(request.url);
    const monthKey = resolveMonthKey(url.searchParams.get('month'));
    const snapshot = await loadRewardsMonthSnapshot(monthKey);
    return NextResponse.json(snapshot);
  } catch (error) {
    console.error('Admin rewards GET failed:', error);
    return NextResponse.json({ error: 'Could not load rewards calculator.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('bad body');
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const monthKey = resolveMonthKey(body.monthKey);
  const rawCostsNaira =
    typeof body.monthlyCostsNaira === 'number' && Number.isFinite(body.monthlyCostsNaira)
      ? Math.max(0, body.monthlyCostsNaira)
      : typeof body.monthlyCostsKobo === 'number' && Number.isFinite(body.monthlyCostsKobo)
        ? Math.max(0, body.monthlyCostsKobo / 100)
        : 0;
  const monthlyCostsKobo = Math.round(rawCostsNaira * 100);
  const slicePercent =
    typeof body.slicePercent === 'number' && Number.isFinite(body.slicePercent)
      ? Math.max(0, Math.min(50, Math.round(body.slicePercent * 10) / 10))
      : 15;
  const winnerCount =
    typeof body.winnerCount === 'number' && Number.isFinite(body.winnerCount)
      ? Math.max(1, Math.min(10, Math.round(body.winnerCount)))
      : 3;
  const note =
    typeof body.note === 'string' ? sanitizePlainText(body.note, 280) : '';
  const isPublished = Boolean(body.isPublished);

  const nextConfig = sanitizeRewardsConfig(monthKey, {
    monthlyCostsKobo,
    slicePercent,
    winnerCount,
    note,
    isPublished,
    updatedAt: new Date().toISOString(),
    updatedBy: admin.email,
  });

  try {
    await db.systemSetting.upsert({
      where: { key: getRewardsConfigKey(monthKey) },
      create: {
        key: getRewardsConfigKey(monthKey),
        value: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        value: nextConfig as unknown as Prisma.InputJsonValue,
      },
    });

    await db.adminLog
      .create({
        data: {
          adminEmail: admin.email,
          action: 'REWARDS_CONFIG_UPDATED',
          targetId: monthKey,
          details: {
            monthlyCostsKobo: nextConfig.monthlyCostsKobo,
            slicePercent: nextConfig.slicePercent,
            winnerCount: nextConfig.winnerCount,
            isPublished: nextConfig.isPublished,
          },
        },
      })
      .catch(() => null);

    const snapshot = await loadRewardsMonthSnapshot(monthKey);
    return NextResponse.json(snapshot);
  } catch (error) {
    console.error('Admin rewards PUT failed:', error);
    return NextResponse.json({ error: 'Could not save rewards settings.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('bad body');
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const monthKey = resolveMonthKey(body.monthKey);
  const action =
    body.action === 'REMOVE'
      ? 'REMOVE'
      : body.action === 'MARK_PENDING'
        ? 'MARK_PENDING'
        : 'MARK_PAID';

  const payoutsKey = getRewardsPayoutsKey(monthKey);
  try {
    const existingRow = await db.systemSetting
      .findUnique({ where: { key: payoutsKey }, select: { value: true } })
      .catch(() => null);
    const currentEntries = sanitizePayoutLedger(existingRow?.value);
    const entryId = typeof body.entryId === 'string' ? body.entryId.trim() : '';
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';

    let nextEntries: RewardsPayoutEntry[];
    if (action === 'REMOVE') {
      if (!entryId && !userId) {
        return NextResponse.json({ error: 'Missing payout target.' }, { status: 400 });
      }
      nextEntries = currentEntries.filter((entry) =>
        entryId ? entry.id !== entryId : entry.userId !== userId
      );
    } else {
      if (!userId) {
        return NextResponse.json({ error: 'Select or enter a student first.' }, { status: 400 });
      }
      const nickname =
        typeof body.nickname === 'string' && body.nickname.trim()
          ? sanitizePlainText(body.nickname.replace(/^@/, ''), 48)
          : 'Student';
      const schoolShort =
        typeof body.schoolShort === 'string'
          ? sanitizePlainText(body.schoolShort, 24).toUpperCase()
          : '';
      const rawAmountNaira =
        typeof body.amountNaira === 'number' && Number.isFinite(body.amountNaira)
          ? Math.max(0, body.amountNaira)
          : typeof body.amountKobo === 'number' && Number.isFinite(body.amountKobo)
            ? Math.max(0, body.amountKobo / 100)
            : 0;
      const amountKobo = Math.round(rawAmountNaira * 100);
      if (amountKobo <= 0) {
        return NextResponse.json({ error: 'Enter a payout amount greater than ₦0.' }, { status: 400 });
      }

      const transferRef =
        typeof body.transferRef === 'string' ? sanitizePlainText(body.transferRef, 80) : '';
      const bankNote =
        typeof body.bankNote === 'string' ? sanitizePlainText(body.bankNote, 120) : '';
      const rank =
        typeof body.rank === 'number' && Number.isFinite(body.rank) && body.rank > 0
          ? Math.round(body.rank)
          : null;
      const nowIso = new Date().toISOString();

      const matchIdx = currentEntries.findIndex((entry) =>
        entryId ? entry.id === entryId : entry.userId === userId
      );
      const updatedEntry: RewardsPayoutEntry = {
        id: matchIdx >= 0 ? currentEntries[matchIdx].id : randomUUID(),
        userId,
        nickname,
        schoolShort,
        rank,
        amountKobo,
        status: action === 'MARK_PAID' ? 'PAID' : 'PENDING',
        transferRef,
        bankNote,
        paidAt: action === 'MARK_PAID' ? nowIso : null,
        paidBy: action === 'MARK_PAID' ? admin.email : null,
        updatedAt: nowIso,
      };

      if (matchIdx >= 0) {
        nextEntries = currentEntries.map((item, idx) => (idx === matchIdx ? updatedEntry : item));
      } else {
        nextEntries = [updatedEntry, ...currentEntries];
      }
    }

    await db.systemSetting.upsert({
      where: { key: payoutsKey },
      create: {
        key: payoutsKey,
        value: { entries: nextEntries } as unknown as Prisma.InputJsonValue,
      },
      update: {
        value: { entries: nextEntries } as unknown as Prisma.InputJsonValue,
      },
    });

    await db.adminLog
      .create({
        data: {
          adminEmail: admin.email,
          action: `REWARDS_PAYOUT_${action}`,
          targetId: `${monthKey}:${userId || entryId}`,
          details: {
            monthKey,
            userId: userId || null,
            entryId: entryId || null,
          },
        },
      })
      .catch(() => null);

    const snapshot = await loadRewardsMonthSnapshot(monthKey);
    return NextResponse.json(snapshot);
  } catch (error) {
    console.error('Admin rewards POST failed:', error);
    return NextResponse.json({ error: 'Could not update payout record.' }, { status: 500 });
  }
}
