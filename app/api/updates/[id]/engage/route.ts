import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit, isMissingSchemaError } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to like or bookmark campus updates.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const action =
    body && typeof body === 'object' && 'action' in body && typeof body.action === 'string'
      ? body.action
      : '';
  if (action !== 'like' && action !== 'bookmark') {
    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
  }

  try {
    const rate = await checkAndRecordRateLimit(userId, 'update_engage', 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Slow down a moment before trying again.' }, { status: 429 });
    }

    const result = await db.$transaction(async (tx) => {
      const existing = await tx.campusUpdate.findFirst({
        where: { id: params.id, isPublished: true },
        select: { id: true, likes: true, likedBy: true, bookmarkedBy: true },
      });
      if (!existing) return null;

      if (action === 'like') {
        const prev = Array.isArray(existing.likedBy)
          ? existing.likedBy.filter((v): v is string => typeof v === 'string')
          : [];
        const hasLiked = prev.includes(userId);
        const nextLikedBy = hasLiked ? prev.filter((id) => id !== userId) : [...prev, userId];
        const nextLikes = Math.max(0, existing.likes + (hasLiked ? -1 : 1));
        await tx.campusUpdate.update({
          where: { id: existing.id },
          data: { likedBy: nextLikedBy, likes: nextLikes },
        });
        return {
          likes: nextLikes,
          hasLiked: !hasLiked,
          hasBookmarked: Array.isArray(existing.bookmarkedBy) && existing.bookmarkedBy.includes(userId),
        };
      }

      const prevSaved = Array.isArray(existing.bookmarkedBy)
        ? existing.bookmarkedBy.filter((v): v is string => typeof v === 'string')
        : [];
      const hasBookmarked = prevSaved.includes(userId);
      const nextBookmarkedBy = hasBookmarked
        ? prevSaved.filter((id) => id !== userId)
        : [...prevSaved, userId];
      await tx.campusUpdate.update({
        where: { id: existing.id },
        data: { bookmarkedBy: nextBookmarkedBy },
      });
      return {
        likes: existing.likes,
        hasLiked: Array.isArray(existing.likedBy) && existing.likedBy.includes(userId),
        hasBookmarked: !hasBookmarked,
      };
    });

    if (!result) {
      return NextResponse.json({ error: 'Update not found.' }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration required.' }, { status: 503 });
    }
    console.error('Campus update engage error:', error);
    return NextResponse.json({ error: 'Could not update engagement.' }, { status: 500 });
  }
}
