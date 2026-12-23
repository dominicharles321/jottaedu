import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { generatePaymentReference, getBankDetails, PLAN_METADATA, type PassPlan } from '@/lib/plans';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

const VALID_PLANS: readonly PassPlan[] = ['SEMESTER', 'MONTHLY', 'STUDY_GROUP'];
const HOLD_MS = 24 * 60 * 60 * 1000;

function foundingSeatWhere(now: Date) {
  return { OR: [{ confirmed: true }, { expiresAt: { gt: now } }] };
}

async function getFoundingSeatsLeft(
  client: Pick<typeof db, 'foundingOfferSeat'>,
  now: Date
): Promise<number> {
  const activeOrConfirmedCount = await client.foundingOfferSeat.count({
    where: foundingSeatWhere(now),
  });
  return Math.max(0, 100 - activeOrConfirmedCount);
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to view your transfer details.' }, { status: 401 });
  }

  try {
    const [payment, paidGroupPayments, bankDetails, foundingSeatsLeft] = await Promise.all([
      db.payment.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
      db.payment.findMany({
        where: { userId, status: 'PAID', plan: 'STUDY_GROUP' },
        select: { reference: true },
      }),
      getBankDetails(),
      getFoundingSeatsLeft(db, new Date()),
    ]);
    const accessCodes = paidGroupPayments.length
      ? await db.accessCode.findMany({
          where: { paymentRef: { in: paidGroupPayments.map(({ reference }) => reference) } },
          select: { code: true, used: true, usedAt: true, days: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];

    return NextResponse.json({ payment, accessCodes, bankDetails, foundingSeatsLeft });
  } catch (error) {
    console.error('Checkout details lookup failed:', error);
    return NextResponse.json({ error: 'Could not load transfer details.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const email = session?.user?.email?.trim().toLowerCase();
  if (!userId || !email) {
    return NextResponse.json({ error: 'Sign in to start a checkout.' }, { status: 401 });
  }

  const rate = await checkAndRecordRateLimit(userId, 'payment_checkout', 6, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many checkout requests. Please wait a few minutes and try again.' },
      { status: 429 }
    );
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

  const body = input as Record<string, unknown>;
  const plan = typeof body.plan === 'string' ? body.plan : '';
  const senderName = typeof body.senderName === 'string' ? body.senderName.trim() : '';
  const seats = body.seats;
  if (!VALID_PLANS.includes(plan as PassPlan)) {
    return NextResponse.json({ error: 'Choose a valid pass plan.' }, { status: 400 });
  }
  if (senderName.length < 3 || senderName.length > 80) {
    return NextResponse.json({ error: 'Sender name must be between 3 and 80 characters.' }, { status: 400 });
  }
  if (
    (plan === 'STUDY_GROUP' && (!Number.isInteger(seats) || (seats as number) < 3 || (seats as number) > 8)) ||
    (plan !== 'STUDY_GROUP' && seats !== 1)
  ) {
    return NextResponse.json({ error: 'Choose a valid number of seats for this plan.' }, { status: 400 });
  }

  const planKey = plan as PassPlan;
  const seatCount = seats as number;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + HOLD_MS);

  try {
    const checkout = await db.$transaction(
      async (transaction) => {
        const claimedPayment = await transaction.payment.findFirst({
          where: { userId, status: 'CLAIMED' },
          orderBy: { createdAt: 'desc' },
          select: { reference: true },
        });
        if (claimedPayment) return { status: 'CLAIMED_EXISTS' as const };

        const matchingPayment = await transaction.payment.findFirst({
          where: {
            userId,
            status: 'AWAITING',
            plan: planKey,
            seats: seatCount,
            OR: [{ proofExpiresAt: null }, { proofExpiresAt: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
        });
        if (matchingPayment) {
          const payment = await transaction.payment.update({
            where: { id: matchingPayment.id },
            data: {
              senderName,
              ...(matchingPayment.proofExpiresAt ? {} : { proofExpiresAt: expiresAt }),
            },
          });
          return {
            status: 'OK' as const,
            payment,
            foundingSeatsLeft: await getFoundingSeatsLeft(transaction, now),
          };
        }

        await transaction.payment.updateMany({
          where: { userId, status: 'AWAITING' },
          data: { proofExpiresAt: now },
        });

        const currentSeat = await transaction.foundingOfferSeat.findUnique({
          where: { userId },
        });
        const holdsFoundingSeat = Boolean(
          currentSeat && (currentSeat.confirmed || currentSeat.expiresAt > now)
        );
        const activeOrConfirmedCount = await transaction.foundingOfferSeat.count({
          where: foundingSeatWhere(now),
        });
        const isFoundingPrice =
          planKey === 'SEMESTER' && (activeOrConfirmedCount < 100 || holdsFoundingSeat);
        const amountKobo =
          planKey === 'SEMESTER'
            ? isFoundingPrice
              ? PLAN_METADATA.SEMESTER.foundingPriceKobo
              : PLAN_METADATA.SEMESTER.standardPriceKobo
            : planKey === 'MONTHLY'
              ? PLAN_METADATA.MONTHLY.priceKobo
              : PLAN_METADATA.STUDY_GROUP.pricePerSeatKobo * seatCount;

        const reference = generatePaymentReference();
        const payment = await transaction.payment.create({
          data: {
            reference,
            userId,
            email,
            plan: planKey,
            seats: seatCount,
            amountKobo,
            status: 'AWAITING',
            method: 'BANK_TRANSFER',
            senderName,
            proofExpiresAt: expiresAt,
          },
        });

        if (isFoundingPrice) {
          await transaction.foundingOfferSeat.upsert({
            where: { userId },
            create: { userId, paymentRef: reference, expiresAt },
            update: { paymentRef: reference, expiresAt, confirmed: false },
          });
        } else if (planKey !== 'SEMESTER' && currentSeat && !currentSeat.confirmed) {
          await transaction.foundingOfferSeat.update({
            where: { userId },
            data: { expiresAt: now },
          });
        }

        return {
          status: 'OK' as const,
          payment,
          foundingSeatsLeft: await getFoundingSeatsLeft(transaction, now),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    if (checkout.status === 'CLAIMED_EXISTS') {
      return NextResponse.json(
        { error: 'A payment is already awaiting review. Check its status before starting another transfer.' },
        { status: 409 }
      );
    }

    const bankDetails = await getBankDetails();
    return NextResponse.json({
      payment: checkout.payment,
      bankDetails,
      foundingSeatsLeft: checkout.foundingSeatsLeft,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json(
        { error: 'Checkout changed at the same time as another request. Please try again.' },
        { status: 409 }
      );
    }
    console.error('Checkout creation failed:', error);
    return NextResponse.json({ error: 'Could not create transfer details.' }, { status: 500 });
  }
}
