import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { getBankDetails } from '@/lib/plans';

export const dynamic = 'force-dynamic';

const STATUS_PRIORITY: Record<string, number> = {
  CLAIMED: 0,
  AWAITING: 1,
};

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const [payments, bankDetails] = await Promise.all([
      db.payment.findMany({
        include: {
          user: {
            select: {
              email: true,
              access: { select: { until: true, deviceId: true, movesUsed: true } },
              profile: {
                select: {
                  nickname: true,
                  school: { select: { shortName: true } },
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      getBankDetails(),
    ]);

    payments.sort(
      (a, b) =>
        (STATUS_PRIORITY[a.status] ?? 2) - (STATUS_PRIORITY[b.status] ?? 2) ||
        b.createdAt.getTime() - a.createdAt.getTime()
    );
    return NextResponse.json({ payments, bankDetails });
  } catch (error) {
    console.error('Admin payments lookup failed:', error);
    return NextResponse.json({ error: 'Could not load admin payments.' }, { status: 500 });
  }
}
