import type { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { db } from '@/lib/db';

export const SOLE_ADMIN_EMAIL = 'charlesdom009@gmail.com';

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === SOLE_ADMIN_EMAIL;
}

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
      const isAdmin = isAuthorizedAdminEmail(email);
      if (isAdmin) {
        await db.adminAllowlist.upsert({
          where: { email },
          create: { email },
          update: {},
        });
      }
      await db.user.upsert({
        where: { email },
        create: { email, role: isAdmin ? 'ADMIN' : 'STUDENT' },
        update: { role: isAdmin ? 'ADMIN' : 'STUDENT' },
      });
      user.email = email;
      return true;
    },
    async jwt({ token }) {
      const email = token.email?.trim().toLowerCase();
      if (!email) return token;
      const user = await db.user.findUnique({
        where: { email },
        select: { id: true, role: true, email: true },
      });
      if (user) {
        token.id = user.id;
        token.role = isAuthorizedAdminEmail(user.email) ? 'ADMIN' : 'STUDENT';
        token.email = user.email;
      }
      return token;
    },
    async session({ session }) {
      const email = session.user?.email?.trim().toLowerCase();
      if (!email || !session.user) return session;
      const user = await db.user.findUnique({
        where: { email },
        select: { id: true, role: true, email: true },
      });
      if (user) {
        session.user.id = user.id;
        session.user.role = isAuthorizedAdminEmail(user.email) ? 'ADMIN' : 'STUDENT';
        session.user.email = user.email;
      }
      return session;
    },
  },
};
