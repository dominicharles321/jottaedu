import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid message.' }, { status: 400 });
    }

    const input = body as Record<string, unknown>;
    const content = String(input.content || '').trim();
    const session = await getServerSession(authOptions);
    const profile = session?.user?.id
      ? await db.profile.findUnique({
          where: { userId: session.user.id },
          include: { school: { select: { shortName: true } } },
        })
      : null;
    if (session?.user?.id && !profile) {
      return NextResponse.json({ error: 'Complete your student profile before posting.' }, { status: 403 });
    }
    const schoolShort = profile
      ? profile.school.shortName
      : String(input.schoolShort || 'UNILAG').slice(0, 16);
    const level = profile ? profile.level.replace(/^L/, '') + 'L' : String(input.level || '100L').slice(0, 10);
    const nickname = profile ? profile.nickname : String(input.nickname || 'fresh_student').slice(0, 20);
    const parentId = input.parentId;
    if (parentId !== undefined && (typeof parentId !== 'string' || parentId.length > 64)) {
      return NextResponse.json({ error: 'Invalid reply target.' }, { status: 400 });
    }

    if (!content || content.length > 300) {
      return NextResponse.json({ error: 'Message must be 1 to 300 characters.' }, { status: 400 });
    }
    if (/(http|https|\.com|\.ng|wa\.me|\d{10,11})/i.test(content)) {
      return NextResponse.json(
        { error: 'Links and phone numbers are blocked to keep scammers out of The Yard.' },
        { status: 400 }
      );
    }

    if (typeof parentId === 'string') {
      const parent = await db.yardMessage.findFirst({
        where: { id: parentId, isDeleted: false, topicId: null },
        select: { id: true },
      });
      if (!parent) {
        return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
      }
    }

    const msg = await db.yardMessage.create({
      data: {
        schoolShort,
        level,
        nickname,
        content,
        isFounding: profile?.isFoundingMember ?? false,
        parentId,
        ...(profile ? { userId: profile.userId } : {}),
      },
    });

    return NextResponse.json({
      message: {
        id: msg.id,
        nickname: msg.nickname,
        schoolShort: msg.schoolShort,
        level: msg.level,
        isFounding: msg.isFounding,
        content: msg.content,
        likes: msg.likes,
      },
    });
  } catch (error) {
    console.error('Yard POST error:', error);
    return NextResponse.json({ error: 'Could not send message' }, { status: 500 });
  }
}
