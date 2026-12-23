import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkTextModeration } from '@/lib/moderation';
import { sanitizePlainText } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to edit posts.' }, { status: 401 });
    }

    const id = (params.id ?? '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
    }

    const existing = await db.yardMessage.findUnique({
      where: { id },
      select: { id: true, userId: true, isDeleted: true },
    });
    if (!existing || existing.isDeleted) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }
    if (!existing.userId || existing.userId !== userId) {
      return NextResponse.json({ error: 'You can only edit your own posts.' }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('bad body');
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const rawText = typeof body.text === 'string' ? body.text : '';
    const content = sanitizePlainText(rawText, 600);
    if (!content) {
      return NextResponse.json({ error: 'Post text cannot be empty.' }, { status: 400 });
    }

    const moderation = checkTextModeration(content);
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          error:
            moderation.reason ||
            'Links and phone numbers are blocked to keep scammers out of The Yard.',
        },
        { status: 400 }
      );
    }

    const updated = await db.yardMessage.update({
      where: { id },
      data: { content },
      select: { id: true, content: true },
    });

    return NextResponse.json({ ok: true, id: updated.id, text: updated.content });
  } catch (error) {
    console.error('Yard post PATCH error:', error);
    return NextResponse.json({ error: 'Could not edit post.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to delete posts.' }, { status: 401 });
    }

    const id = (params.id ?? '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
    }

    const existing = await db.yardMessage.findUnique({
      where: { id },
      select: { id: true, userId: true, isDeleted: true },
    });
    if (!existing || existing.isDeleted) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }

    const isAdmin = Boolean(session?.user?.email && (await resolveIsAdminEmail(session.user.email)));
    if (existing.userId !== userId && !isAdmin) {
      return NextResponse.json({ error: 'You can only delete your own posts.' }, { status: 403 });
    }

    await db.yardMessage.update({
      where: { id },
      data: { isDeleted: true },
    });

    return NextResponse.json({ ok: true, id });
  } catch (error) {
    console.error('Yard post DELETE error:', error);
    return NextResponse.json({ error: 'Could not delete post.' }, { status: 500 });
  }
}
