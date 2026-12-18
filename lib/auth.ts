import type { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { db } from '@/lib/db';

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
      const allowlisted = await db.adminAllowlist.findUnique({ where: { email } });
      await db.user.upsert({
        where: { email },
        create: { email, ...(allowlisted ? { role: 'ADMIN' } : {}) },
        update: allowlisted ? { role: 'ADMIN' } : {},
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
        token.role = user.role;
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
        session.user.role = user.role;
        session.user.email = user.email;
      }
      return session;
    },
  },
};
