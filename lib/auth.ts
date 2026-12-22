import type { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { db } from '@/lib/db';

export const SOLE_ADMIN_EMAIL = 'charlesdom009@gmail.com';

const ADMIN_CACHE_TTL_MS = 60_000;
let adminAllowlistCache: { emails: Set<string>; expiresAt: number } | null = null;

export function invalidateAdminAllowlistCache(): void {
  adminAllowlistCache = null;
}

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === SOLE_ADMIN_EMAIL;
}

/**
 * Checks SOLE_ADMIN_EMAIL plus DB-backed AdminAllowlist entries (cached 60s in memory).
 */
export async function resolveIsAdminEmail(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (normalized === SOLE_ADMIN_EMAIL) return true;

  const now = Date.now();
  if (adminAllowlistCache && now < adminAllowlistCache.expiresAt) {
    return adminAllowlistCache.emails.has(normalized);
  }

  try {
    const rows = await db.adminAllowlist.findMany({ select: { email: true } });
    const emails = new Set(rows.map((r) => r.email.trim().toLowerCase()));
    adminAllowlistCache = { emails, expiresAt: now + ADMIN_CACHE_TTL_MS };
    return emails.has(normalized);
  } catch {
    return false;
  }
}

const JWT_USER_REFRESH_MS = 5 * 60_000;

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    }),
  ],
  session: { strategy: 'jwt' },
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
    async signIn({ user }) {
      if (!user.email) return false;
      const email = user.email.trim().toLowerCase();
      const isAdmin = await resolveIsAdminEmail(email);
      if (email === SOLE_ADMIN_EMAIL) {
        await db.adminAllowlist.upsert({
          where: { email },
          create: { email },
          update: {},
        });
      }
      const dbUser = await db.user.upsert({
        where: { email },
        create: { email, role: isAdmin ? 'ADMIN' : 'STUDENT' },
        update: { role: isAdmin ? 'ADMIN' : 'STUDENT' },
        select: { id: true, role: true },
      });
      user.id = dbUser.id;
      (user as { role?: 'ADMIN' | 'STUDENT' }).role = isAdmin ? 'ADMIN' : 'STUDENT';
      user.email = email;
      return true;
    },
    async jwt({ token, user, trigger }) {
      if (user?.id) {
        token.id = user.id;
        token.role =
          'role' in user && user.role === 'ADMIN' ? 'ADMIN' : 'STUDENT';
        if (user.email) token.email = user.email.trim().toLowerCase();
        token.checkedAt = Date.now();
        return token;
      }

      const email = token.email?.trim().toLowerCase();
      if (!email) return token;

      const lastChecked = typeof token.checkedAt === 'number' ? token.checkedAt : 0;
      const needsRefresh =
        !token.id ||
        trigger === 'update' ||
        Date.now() - lastChecked > JWT_USER_REFRESH_MS;

      if (!needsRefresh) {
        return token;
      }

      const [dbUser, isAdmin] = await Promise.all([
        db.user.findUnique({
          where: { email },
          select: { id: true, email: true },
        }),
        resolveIsAdminEmail(email),
      ]);
      if (dbUser) {
        token.id = dbUser.id;
        token.role = isAdmin ? 'ADMIN' : 'STUDENT';
        token.email = dbUser.email;
        token.checkedAt = Date.now();
      }
      return token;
    },
    async session({ session, token }) {
      if (!session.user) return session;
      if (typeof token.id === 'string') {
        session.user.id = token.id;
      }
      if (token.role === 'ADMIN' || token.role === 'STUDENT') {
        session.user.role = token.role;
      }
      if (typeof token.email === 'string') {
        session.user.email = token.email;
      }
      return session;
    },
  },
};
