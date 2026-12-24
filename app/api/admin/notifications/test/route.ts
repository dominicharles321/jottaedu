import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { requireAdmin } from '@/lib/adminAuth';
import {
  getDeliveryDiagnostics,
  pushNotifyUsers,
  sendEmailNotificationDetailed,
} from '@/lib/notify';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in again to run a test alert.' }, { status: 401 });
  }

  const rate = await checkAndRecordRateLimit(userId, 'admin_notif_test', 6, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Wait a moment before sending another test.' }, { status: 429 });
  }

  let channel: 'push' | 'email' | 'both' = 'both';
  try {
    const body = (await request.json().catch(() => null)) as { channel?: unknown } | null;
    if (body?.channel === 'push' || body?.channel === 'email' || body?.channel === 'both') {
      channel = body.channel;
    }
  } catch {
    // default both
  }

  const diagnostics = getDeliveryDiagnostics();
  const response: {
    diagnostics: typeof diagnostics;
    push?: Awaited<ReturnType<typeof pushNotifyUsers>>;
    email?: Awaited<ReturnType<typeof sendEmailNotificationDetailed>>;
  } = { diagnostics };

  if (channel === 'push' || channel === 'both') {
    response.push = await pushNotifyUsers([userId], {
      title: 'Jotta test alert',
      body: 'Browser push notifications are working on this device.',
      url: '/admin?tab=insights',
      tag: 'jotta-admin-test',
    });
  }

  if (channel === 'email' || channel === 'both') {
    response.email = await sendEmailNotificationDetailed({
      to: admin.email,
      subject: 'Jotta test email alert',
      text: 'Your Jotta email notification setup is connected and delivering messages.',
    });
  }

  return NextResponse.json(response);
}
