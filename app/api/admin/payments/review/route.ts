import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { db } from '@/lib/db';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { XP_REWARDS } from '@/lib/gamification';
import { awaitNotificationSafely, notifyPaymentReview } from '@/lib/notify';

export const dynamic = 'force-dynamic';

function createGroupCode(): string {
  return `JOTTA-${randomBytes(8).toString('hex').toUpperCase()}`;
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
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
  const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim() : '';
  const action = body.action;
  const rejectionReason =
    typeof body.rejectionReason === 'string' ? body.rejectionReason.trim().slice(0, 500) : '';
  if (!paymentId || (action !== 'APPROVE' && action !== 'REJECT')) {
    return NextResponse.json({ error: 'Provide a payment and a valid review action.' }, { status: 400 });
  }
  if (action === 'REJECT' && !rejectionReason) {
    return NextResponse.json({ error: 'Add a reason before rejecting a payment.' }, { status: 400 });
  }

  const now = new Date();
  try {
    const result = await db.$transaction(async (transaction) => {
      const payment = await transaction.payment.findUnique({ where: { id: paymentId } });
      if (!payment) return { status: 'NOT_FOUND' as const };
      if (payment.status === 'PAID') return { status: 'ALREADY_PAID' as const };
      if (payment.status !== 'CLAIMED' && payment.status !== 'AWAITING') {
        return { status: 'NOT_REVIEWABLE' as const };
      }

      const updated = await transaction.payment.updateMany({
        where: { id: payment.id, status: { in: ['CLAIMED', 'AWAITING'] } },
        data:
          action === 'APPROVE'
            ? { status: 'PAID', approvedAt: now, approvedBy: admin.email, rejectionReason: null }
            : { status: 'REJECTED', rejectionReason },
      });
      if (updated.count === 0) return { status: 'ALREADY_REVIEWED' as const };

      if (action === 'APPROVE') {
        const days = payment.plan === 'MONTHLY' ? 30 : 150;
        const existingAccess = await transaction.access.findUnique({
          where: { userId: payment.userId },
        });
        const base = existingAccess && existingAccess.until > now ? existingAccess.until : now;
        const until = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
        await transaction.access.upsert({
          where: { userId: payment.userId },
          create: { userId: payment.userId, plan: payment.plan, until },
          update: { plan: payment.plan, until },
        });

        if (payment.plan === 'SEMESTER') {
          const confirmedSeat = await transaction.foundingOfferSeat.updateMany({
            where: { OR: [{ userId: payment.userId }, { paymentRef: payment.reference }] },
            data: { confirmed: true },
          });
          if (confirmedSeat.count > 0) {
            await transaction.profile.updateMany({
              where: { userId: payment.userId },
              data: { isFoundingMember: true },
            });
          }
        }

        if (payment.plan === 'STUDY_GROUP' && payment.seats > 1) {
          for (let index = 0; index < payment.seats - 1; index += 1) {
            await transaction.accessCode.create({
              data: {
                code: createGroupCode(),
                days: 150,
                isGroupCode: true,
                paymentRef: payment.reference,
              },
            });
          }
        }

        // Reward inviter if this student joined via a referral link and hasn't triggered bonus yet
        const pendingReferral = await transaction.referral.findFirst({
          where: {
            friendId: payment.userId,
            friendPaidFirst: false,
            bonusGranted: false,
            revoked: false,
          },
        });
        if (pendingReferral) {
          const inviterAccess = await transaction.access.findUnique({
            where: { userId: pendingReferral.inviterId },
          });
          const bonusBase = inviterAccess && inviterAccess.until > now ? inviterAccess.until : now;
          const bonusUntil = new Date(
            bonusBase.getTime() + XP_REWARDS.REFERRAL_BONUS_DAYS * 24 * 60 * 60 * 1000
          );
          await transaction.access.upsert({
            where: { userId: pendingReferral.inviterId },
            create: {
              userId: pendingReferral.inviterId,
              plan: inviterAccess?.plan ?? 'MONTHLY',
              until: bonusUntil,
            },
            update: { until: bonusUntil },
          });
          await transaction.profile.updateMany({
            where: { userId: pendingReferral.inviterId },
            data: { totalPoints: { increment: XP_REWARDS.REFERRAL_BONUS_POINTS } },
          });
          await transaction.referral.update({
            where: { id: pendingReferral.id },
            data: { friendPaidFirst: true, bonusGranted: true },
          });
        }
      } else {
        await transaction.foundingOfferSeat.deleteMany({
          where: { paymentRef: payment.reference, confirmed: false },
        });
      }

      return { status: 'OK' as const, payment, action };
    });

    if (result.status === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
    }
    if (result.status !== 'OK') {
      return NextResponse.json(
        { error: result.status === 'ALREADY_PAID' ? 'This payment is already paid.' : 'This payment has already been reviewed.' },
        { status: 409 }
      );
    }

    await logAdminAction(admin.email, `PAYMENT_${action}`, result.payment.id, {
      reference: result.payment.reference,
      userId: result.payment.userId,
      rejectionReason: action === 'REJECT' ? rejectionReason : undefined,
    });
    await awaitNotificationSafely(
      notifyPaymentReview({
        userId: result.payment.userId,
        email: result.payment.email,
        plan: result.payment.plan,
        action: result.action as 'APPROVE' | 'REJECT',
        rejectionReason: action === 'REJECT' ? rejectionReason : undefined,
      }),
      4000
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      console.error('Admin payment approval hit a unique-code collision:', error);
      return NextResponse.json(
        { error: 'Could not generate unique group codes. Retry the approval.' },
        { status: 409 }
      );
    }
    console.error('Admin payment review failed:', error);
    return NextResponse.json({ error: 'Could not review this payment.' }, { status: 500 });
  }
}
