import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';

const ACADEMIC_LEVELS = ['L100', 'L200', 'L300', 'L400'] as const;
const NICKNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;

export async function GET(request: Request) {
  const nickname = new URL(request.url).searchParams.get('nickname')?.trim() ?? '';
  if (!NICKNAME_PATTERN.test(nickname)) return NextResponse.json({ available: false });

  const profile = await db.profile.findUnique({
    where: { nicknameLower: nickname.toLowerCase() },
    select: { id: true },
  });
  return NextResponse.json({ available: !profile });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sign in to complete your profile.' }, { status: 401 });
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
  const schoolId = typeof body.schoolId === 'string' ? body.schoolId.trim() : '';
  const department = typeof body.department === 'string' ? body.department.trim() : '';
  const level = typeof body.level === 'string' ? body.level : '';
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : '';

  if (!schoolId) return NextResponse.json({ error: 'Choose your school.' }, { status: 400 });
  if (department.length < 2 || department.length > 80) {
    return NextResponse.json({ error: 'Department must be between 2 and 80 characters.' }, { status: 400 });
  }
  if (!ACADEMIC_LEVELS.some((value) => value === level)) {
    return NextResponse.json({ error: 'Choose a valid academic level.' }, { status: 400 });
  }
  if (!NICKNAME_PATTERN.test(nickname)) {
    return NextResponse.json(
      { error: 'Nickname must be 3–20 characters using only letters, numbers, and underscores.' },
      { status: 400 }
    );
  }

  const [school, profileForNickname, userProfile] = await Promise.all([
    db.school.findFirst({ where: { id: schoolId, isActive: true }, select: { id: true } }),
    db.profile.findUnique({
      where: { nicknameLower: nickname.toLowerCase() },
      select: { id: true },
    }),
    db.profile.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    }),
  ]);
  if (!school) return NextResponse.json({ error: 'Choose an active school.' }, { status: 400 });
  if (profileForNickname) {
    return NextResponse.json({ error: 'That nickname is already taken. Choose another.' }, { status: 409 });
  }
  if (userProfile) {
    return NextResponse.json({ error: 'Your student profile is already set up.' }, { status: 409 });
  }

  try {
    const profile = await db.profile.create({
      data: {
        userId: session.user.id,
        schoolId,
        department,
        level: level as (typeof ACADEMIC_LEVELS)[number],
        nickname,
        nicknameLower: nickname.toLowerCase(),
      },
      select: { id: true, nickname: true },
    });
    return NextResponse.json({ profile }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const taken = await db.profile.findUnique({
        where: { nicknameLower: nickname.toLowerCase() },
        select: { id: true },
      });
      return NextResponse.json(
        {
          error: taken
            ? 'That nickname is already taken. Choose another.'
            : 'Your student profile is already set up.',
        },
        { status: 409 }
      );
    }
    console.error('Onboarding profile creation failed:', error);
    return NextResponse.json({ error: 'Could not save your student profile.' }, { status: 500 });
  }
}
