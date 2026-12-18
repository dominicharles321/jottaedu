import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to claim your transfer.' }, { status: 401 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const reference =
    'reference' in input && typeof input.reference === 'string' ? input.reference.trim() : '';
  if (!/^T[A-HJ-NP-Z2-9]{6}$/.test(reference)) {
    return NextResponse.json({ error: 'Enter a valid transfer reference.' }, { status: 400 });
  }

  const now = new Date();
  try {
    const result = await db.$transaction(async (transaction) => {
      const payment = await transaction.payment.findFirst({
        where: { userId, reference, status: 'AWAITING' },
      });
      if (!payment) return { status: 'NOT_FOUND' as const };
      if (payment.proofExpiresAt && payment.proofExpiresAt <= now) {
        return { status: 'EXPIRED' as const };
      }

      const update = await transaction.payment.updateMany({
        where: {
          id: payment.id,
          userId,
          status: 'AWAITING',
          OR: [{ proofExpiresAt: null }, { proofExpiresAt: { gt: now } }],
        },
        data: { status: 'CLAIMED', claimedAt: now },
      });
      if (update.count === 0) return { status: 'NOT_FOUND' as const };

      await transaction.foundingOfferSeat.updateMany({
        where: { paymentRef: reference },
        data: { expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
      });
      const claimedPayment = await transaction.payment.findUnique({
        where: { id: payment.id },
      });
      if (!claimedPayment) return { status: 'NOT_FOUND' as const };
      return { status: 'OK' as const, payment: claimedPayment };
    });

    if (result.status === 'EXPIRED') {
      return NextResponse.json(
        { error: 'This transfer reference has expired. Generate a new transfer reference.' },
        { status: 400 }
      );
    }
    if (result.status === 'NOT_FOUND') {
      return NextResponse.json(
        { error: 'No awaiting payment was found for this reference.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ payment: result.payment });
  } catch (error) {
    console.error('Payment claim failed:', error);
    return NextResponse.json({ error: 'Could not submit your payment for review.' }, { status: 500 });
  }
}
