import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';

type AdminAccess =
  | { ok: true; email: string; userId: string }
  | { ok: false; status: 401 | 403; error: string };

export async function requireAdmin(): Promise<AdminAccess> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 401, error: 'Sign in with an authorized admin account.' };
  }

  const allowlisted = await db.adminAllowlist.findUnique({ where: { email } });
  if (!allowlisted) {
    return { ok: false, status: 403, error: 'This account is not authorized to access admin tools.' };
  }

  return { ok: true, email, userId: session?.user?.id ?? '' };
}

export async function logAdminAction(
  adminEmail: string,
  action: string,
  targetId?: string,
  details?: unknown
): Promise<void> {
  await db.adminLog.create({
    data: {
      adminEmail: adminEmail.trim().toLowerCase(),
      action,
      targetId: targetId ?? null,
      details: details === undefined ? undefined : JSON.parse(JSON.stringify(details)),
    },
  });
}
