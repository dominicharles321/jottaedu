import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma, type ReportStatus } from '@prisma/client';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { SOLE_ADMIN_EMAIL, invalidateAdminAllowlistCache } from '@/lib/auth';
import { db } from '@/lib/db';
import { getJottaDayKey } from '@/lib/jottaDay';
import { isMissingSchemaError } from '@/lib/security';
import { getSchemaCapabilities } from '@/lib/schemaReady';

export const dynamic = 'force-dynamic';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SHORT_NAME_PATTERN = /^[A-Z0-9][A-Z0-9 ._-]{1,15}$/;
const MAX_POINTS = 100_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function trimmedString(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

function isValidDayKey(value: string): boolean {
  if (!DAY_KEY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function isPrismaCode(error: unknown, code: string): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === code) {
    return true;
  }
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === code);
}

function generatePromoCode(): string {
  const bytes = randomBytes(6);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `JOTTA-${suffix}`;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const [polls, blitzCards, schools, accessCodes, yardMessages, mistakeReports, admins] =
      await Promise.all([
        db.campusPoll.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
        db.blitzCard.findMany({ orderBy: { createdAt: 'desc' } }),
        db.school.findMany({ orderBy: { points: 'desc' } }),
        db.accessCode.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
        (async () => {
          const caps = await getSchemaCapabilities();
          if (!caps.hasYardMediaColumns) {
            return db.yardMessage.findMany({
              where: { isDeleted: false },
              orderBy: { createdAt: 'desc' },
              take: 40,
              select: {
                id: true,
                schoolShort: true,
                level: true,
                nickname: true,
                isFounding: true,
                content: true,
                likes: true,
                createdAt: true,
              },
            });
          }
          return db.yardMessage
            .findMany({
              where: { isDeleted: false },
              orderBy: { createdAt: 'desc' },
              take: 40,
              select: {
                id: true,
                schoolShort: true,
                level: true,
                nickname: true,
                isFounding: true,
                content: true,
                imageUrl: true,
                tag: true,
                likes: true,
                createdAt: true,
              },
            })
            .catch((error: unknown) => {
            if (!isMissingSchemaError(error)) throw error;
            return db.yardMessage.findMany({
              where: { isDeleted: false },
              orderBy: { createdAt: 'desc' },
              take: 40,
              select: {
                id: true,
                schoolShort: true,
                level: true,
                nickname: true,
                isFounding: true,
                content: true,
                likes: true,
                createdAt: true,
              },
            });
          });
        })(),
        db.mistakeReport.findMany({
          orderBy: { createdAt: 'desc' },
          take: 40,
          include: {
            topic: { select: { title: true, course: { select: { code: true } } } },
            user: { select: { email: true } },
          },
        }),
        db.adminAllowlist.findMany({ orderBy: { addedAt: 'asc' } }),
      ]);

    return NextResponse.json({
      todayKey: getJottaDayKey(),
      polls,
      blitzCards,
      schools,
      accessCodes,
      yardMessages,
      mistakeReports,
      admins,
    });
  } catch (error) {
    console.error('Admin community lookup failed:', error);
    return NextResponse.json({ error: 'Could not load community data.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (body.type === 'POLL') {
    const rawDayKey = typeof body.jottaDayKey === 'string' && body.jottaDayKey.trim()
      ? body.jottaDayKey.trim()
      : getJottaDayKey();
    if (!isValidDayKey(rawDayKey)) {
      return NextResponse.json({ error: 'Use a valid YYYY-MM-DD day key.' }, { status: 400 });
    }
    const question = trimmedString(body.question, 3, 300);
    if (!question) {
      return NextResponse.json({ error: 'Enter a poll question between 3 and 300 characters.' }, { status: 400 });
    }
    if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 5) {
      return NextResponse.json({ error: 'Provide between 2 and 5 poll options.' }, { status: 400 });
    }

    const options: Array<{ label: string; baseVotes: number }> = [];
    for (const entry of body.options) {
      if (!isRecord(entry)) {
        return NextResponse.json({ error: 'Each poll option must include a label.' }, { status: 400 });
      }
      const label = trimmedString(entry.label, 1, 160);
      if (!label) {
        return NextResponse.json({ error: 'Each poll option label must be 1 to 160 characters.' }, { status: 400 });
      }
      const rawVotes = entry.baseVotes ?? 0;
      if (typeof rawVotes !== 'number' || !Number.isInteger(rawVotes) || rawVotes < 0 || rawVotes > 1_000_000) {
        return NextResponse.json({ error: 'Base votes must be a whole number between 0 and 1,000,000.' }, { status: 400 });
      }
      options.push({ label, baseVotes: rawVotes });
    }

    try {
      const poll = await db.campusPoll.upsert({
        where: { jottaDayKey: rawDayKey },
        create: { jottaDayKey: rawDayKey, question, options },
        update: { question, options },
      });
      await logAdminAction(admin.email, 'POLL_UPSERTED', poll.id, {
        jottaDayKey: rawDayKey,
        optionCount: options.length,
      });
      return NextResponse.json({ poll }, { status: 201 });
    } catch (error) {
      console.error('Admin poll upsert failed:', error);
      return NextResponse.json({ error: 'Could not save the poll.' }, { status: 500 });
    }
  }

  if (body.type === 'BLITZ_CARD') {
    const tag = trimmedString(body.tag, 2, 120);
    const statement = trimmedString(body.statement, 5, 400);
    const rightMsg = trimmedString(body.rightMsg, 2, 300);
    const wrongMsg = trimmedString(body.wrongMsg, 2, 300);
    if (!tag || !statement || typeof body.isFact !== 'boolean' || !rightMsg || !wrongMsg) {
      return NextResponse.json(
        { error: 'Fill in the tag, statement, Fact/Cap answer, and both feedback messages.' },
        { status: 400 }
      );
    }

    try {
      const blitzCard = await db.blitzCard.create({
        data: { tag, statement, isFact: body.isFact, rightMsg, wrongMsg, isActive: true },
      });
      await logAdminAction(admin.email, 'BLITZ_CARD_CREATED', blitzCard.id, {
        tag,
        isFact: body.isFact,
      });
      return NextResponse.json({ blitzCard }, { status: 201 });
    } catch (error) {
      console.error('Admin blitz card creation failed:', error);
      return NextResponse.json({ error: 'Could not create the Fact or Cap card.' }, { status: 500 });
    }
  }

  if (body.type === 'SCHOOL') {
    const shortName = typeof body.shortName === 'string' ? body.shortName.trim().toUpperCase() : '';
    const fullName = trimmedString(body.fullName, 3, 160);
    const rawPoints = body.points ?? 0;
    if (!SHORT_NAME_PATTERN.test(shortName)) {
      return NextResponse.json(
        { error: 'Short name must be 2 to 16 uppercase letters, numbers, or basic punctuation.' },
        { status: 400 }
      );
    }
    if (!fullName) {
      return NextResponse.json({ error: 'Enter the full school name (3 to 160 characters).' }, { status: 400 });
    }
    if (typeof rawPoints !== 'number' || !Number.isInteger(rawPoints) || rawPoints < 0 || rawPoints > MAX_POINTS) {
      return NextResponse.json({ error: 'Points must be a whole number of 0 or greater.' }, { status: 400 });
    }

    try {
      const school = await db.school.create({
        data: { shortName, fullName, points: rawPoints, isActive: true },
      });
      await logAdminAction(admin.email, 'SCHOOL_CREATED', school.id, {
        shortName: school.shortName,
        fullName: school.fullName,
        points: school.points,
      });
      return NextResponse.json({ school }, { status: 201 });
    } catch (error) {
      if (isPrismaCode(error, 'P2002')) {
        return NextResponse.json({ error: 'A school with that short name already exists.' }, { status: 409 });
      }
      console.error('Admin school creation failed:', error);
      return NextResponse.json({ error: 'Could not add the school.' }, { status: 500 });
    }
  }

  if (body.type === 'ACCESS_CODES') {
    const count = body.count;
    const days = body.days;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 20) {
      return NextResponse.json({ error: 'Code count must be a whole number between 1 and 20.' }, { status: 400 });
    }
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 365) {
      return NextResponse.json({ error: 'Duration must be a whole number between 1 and 365 days.' }, { status: 400 });
    }

    try {
      const usedInBatch = new Set<string>();
      const created = await db.$transaction(async (transaction) => {
        const rows = [];
        for (let i = 0; i < count; i += 1) {
          let row = null;
          for (let attempt = 0; attempt < 5; attempt += 1) {
            const code = generatePromoCode();
            if (usedInBatch.has(code)) continue;
            usedInBatch.add(code);
            try {
              row = await transaction.accessCode.create({
                data: { code, days, isGroupCode: false },
              });
              break;
            } catch (error) {
              if (!isPrismaCode(error, 'P2002')) throw error;
            }
          }
          if (!row) {
            throw new Error('Could not generate a unique access code.');
          }
          rows.push(row);
        }
        return rows;
      });

      await logAdminAction(admin.email, 'ACCESS_CODES_CREATED', undefined, {
        count,
        days,
        codes: created.map((item) => item.code),
      });
      return NextResponse.json({ accessCodes: created }, { status: 201 });
    } catch (error) {
      console.error('Admin access code creation failed:', error);
      return NextResponse.json({ error: 'Could not generate access codes.' }, { status: 500 });
    }
  }

  if (body.type === 'ADMIN_EMAIL') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    }

    try {
      const record = await db.$transaction(async (transaction) => {
        const allowlisted = await transaction.adminAllowlist.upsert({
          where: { email },
          create: { email },
          update: {},
        });
        await transaction.user.updateMany({
          where: { email },
          data: { role: 'ADMIN' },
        });
        return allowlisted;
      });

      invalidateAdminAllowlistCache();
      await logAdminAction(admin.email, 'ADMIN_ADDED', email);
      return NextResponse.json({ admin: record }, { status: 201 });
    } catch (error) {
      console.error('Admin allowlist addition failed:', error);
      return NextResponse.json({ error: 'Could not add the admin email.' }, { status: 500 });
    }
  }

  return NextResponse.json({ error: 'Unsupported action type.' }, { status: 400 });
}

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const id = trimmedString(body.id, 1, 100);
  if (!id) {
    return NextResponse.json({ error: 'Provide a valid item ID.' }, { status: 400 });
  }

  if (body.type === 'BLITZ_CARD') {
    const data: Prisma.BlitzCardUpdateInput = {};
    const changedFields: string[] = [];

    if ('isActive' in body) {
      if (typeof body.isActive !== 'boolean') {
        return NextResponse.json({ error: 'isActive must be true or false.' }, { status: 400 });
      }
      data.isActive = body.isActive;
      changedFields.push('isActive');
    }
    if ('tag' in body) {
      const tag = trimmedString(body.tag, 2, 120);
      if (!tag) return NextResponse.json({ error: 'Tag must be 2 to 120 characters.' }, { status: 400 });
      data.tag = tag;
      changedFields.push('tag');
    }
    if ('statement' in body) {
      const statement = trimmedString(body.statement, 5, 400);
      if (!statement) return NextResponse.json({ error: 'Statement must be 5 to 400 characters.' }, { status: 400 });
      data.statement = statement;
      changedFields.push('statement');
    }
    if ('isFact' in body) {
      if (typeof body.isFact !== 'boolean') {
        return NextResponse.json({ error: 'isFact must be true or false.' }, { status: 400 });
      }
      data.isFact = body.isFact;
      changedFields.push('isFact');
    }
    if ('rightMsg' in body) {
      const rightMsg = trimmedString(body.rightMsg, 2, 300);
      if (!rightMsg) return NextResponse.json({ error: 'Correct feedback must be 2 to 300 characters.' }, { status: 400 });
      data.rightMsg = rightMsg;
      changedFields.push('rightMsg');
    }
    if ('wrongMsg' in body) {
      const wrongMsg = trimmedString(body.wrongMsg, 2, 300);
      if (!wrongMsg) return NextResponse.json({ error: 'Wrong feedback must be 2 to 300 characters.' }, { status: 400 });
      data.wrongMsg = wrongMsg;
      changedFields.push('wrongMsg');
    }

    if (changedFields.length === 0) {
      return NextResponse.json({ error: 'No fields provided to update.' }, { status: 400 });
    }

    try {
      const blitzCard = await db.blitzCard.update({ where: { id }, data });
      await logAdminAction(admin.email, 'BLITZ_CARD_UPDATED', id, { changedFields });
      return NextResponse.json({ blitzCard });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) {
        return NextResponse.json({ error: 'Fact or Cap card not found.' }, { status: 404 });
      }
      console.error('Admin blitz card update failed:', error);
      return NextResponse.json({ error: 'Could not update the Fact or Cap card.' }, { status: 500 });
    }
  }

  if (body.type === 'SCHOOL') {
    const data: Prisma.SchoolUpdateInput = {};
    const changedFields: string[] = [];

    if ('isActive' in body) {
      if (typeof body.isActive !== 'boolean') {
        return NextResponse.json({ error: 'isActive must be true or false.' }, { status: 400 });
      }
      data.isActive = body.isActive;
      changedFields.push('isActive');
    }
    if ('fullName' in body) {
      const fullName = trimmedString(body.fullName, 3, 160);
      if (!fullName) return NextResponse.json({ error: 'Full name must be 3 to 160 characters.' }, { status: 400 });
      data.fullName = fullName;
      changedFields.push('fullName');
    }
    if ('points' in body) {
      if (
        typeof body.points !== 'number' ||
        !Number.isInteger(body.points) ||
        body.points < 0 ||
        body.points > MAX_POINTS
      ) {
        return NextResponse.json({ error: 'Points must be a whole number of 0 or greater.' }, { status: 400 });
      }
      data.points = body.points;
      changedFields.push('points');
    }

    if (changedFields.length === 0) {
      return NextResponse.json({ error: 'No fields provided to update.' }, { status: 400 });
    }

    try {
      const school = await db.school.update({ where: { id }, data });
      await logAdminAction(admin.email, 'SCHOOL_UPDATED', id, { changedFields, points: school.points, isActive: school.isActive });
      return NextResponse.json({ school });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) {
        return NextResponse.json({ error: 'School not found.' }, { status: 404 });
      }
      console.error('Admin school update failed:', error);
      return NextResponse.json({ error: 'Could not update the school.' }, { status: 500 });
    }
  }

  if (body.type === 'YARD_DELETE') {
    try {
      await db.yardMessage.update({
        where: { id },
        data: { isDeleted: true },
        select: { id: true },
      });
      await logAdminAction(admin.email, 'YARD_MESSAGE_DELETED', id);
      return NextResponse.json({ success: true, id });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) {
        return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
      }
      console.error('Admin yard deletion failed:', error);
      return NextResponse.json({ error: 'Could not delete the message.' }, { status: 500 });
    }
  }

  if (body.type === 'MISTAKE_REPORT') {
    if (body.status !== 'FIXED' && body.status !== 'REJECTED') {
      return NextResponse.json({ error: 'Status must be FIXED or REJECTED.' }, { status: 400 });
    }
    const status: ReportStatus = body.status;

    try {
      const mistakeReport = await db.mistakeReport.update({
        where: { id },
        data: { status },
      });
      await logAdminAction(admin.email, 'MISTAKE_REPORT_UPDATED', id, { status });
      return NextResponse.json({ mistakeReport });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) {
        return NextResponse.json({ error: 'Mistake report not found.' }, { status: 404 });
      }
      console.error('Admin mistake report update failed:', error);
      return NextResponse.json({ error: 'Could not update the mistake report.' }, { status: 500 });
    }
  }

  return NextResponse.json({ error: 'Unsupported update type.' }, { status: 400 });
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const url = new URL(request.url);
  let body: Record<string, unknown> = {};
  const rawBody = await request.text();
  if (rawBody.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (!isRecord(parsed)) {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
      }
      body = parsed;
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
  }

  const type = typeof body.type === 'string' ? body.type : url.searchParams.get('type') ?? '';
  const id = typeof body.id === 'string' ? body.id.trim() : (url.searchParams.get('id') ?? '').trim();
  const rawEmail =
    typeof body.email === 'string' ? body.email : (url.searchParams.get('email') ?? id);

  if (type === 'ACCESS_CODE') {
    if (!id) {
      return NextResponse.json({ error: 'Provide an access code ID.' }, { status: 400 });
    }
    try {
      const result = await db.$transaction(async (transaction) => {
        const existing = await transaction.accessCode.findUnique({ where: { id } });
        if (!existing) return { status: 'NOT_FOUND' as const };
        if (existing.used) return { status: 'USED' as const };
        const deleted = await transaction.accessCode.deleteMany({ where: { id, used: false } });
        if (deleted.count === 0) return { status: 'USED' as const };
        return { status: 'OK' as const, code: existing.code };
      });
      if (result.status === 'NOT_FOUND') {
        return NextResponse.json({ error: 'Access code not found.' }, { status: 404 });
      }
      if (result.status === 'USED') {
        return NextResponse.json({ error: 'Used access codes cannot be deleted.' }, { status: 400 });
      }

      await logAdminAction(admin.email, 'ACCESS_CODE_DELETED', id, { code: result.code });
      return NextResponse.json({ success: true, id });
    } catch (error) {
      console.error('Admin access code deletion failed:', error);
      return NextResponse.json({ error: 'Could not delete the access code.' }, { status: 500 });
    }
  }

  if (type === 'POLL') {
    if (!id) {
      return NextResponse.json({ error: 'Provide a poll ID.' }, { status: 400 });
    }
    try {
      await db.campusPoll.delete({ where: { id } });
      await logAdminAction(admin.email, 'POLL_DELETED', id);
      return NextResponse.json({ success: true, id });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) {
        return NextResponse.json({ error: 'Poll not found.' }, { status: 404 });
      }
      console.error('Admin poll deletion failed:', error);
      return NextResponse.json({ error: 'Could not delete the poll.' }, { status: 500 });
    }
  }

  if (type === 'BLITZ_CARD') {
    if (!id) {
      return NextResponse.json({ error: 'Provide a Fact or Cap card ID.' }, { status: 400 });
    }
    try {
      await db.blitzCard.delete({ where: { id } });
      await logAdminAction(admin.email, 'BLITZ_CARD_DELETED', id);
      return NextResponse.json({ success: true, id });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) {
        return NextResponse.json({ error: 'Fact or Cap card not found.' }, { status: 404 });
      }
      console.error('Admin blitz card deletion failed:', error);
      return NextResponse.json({ error: 'Could not delete the Fact or Cap card.' }, { status: 500 });
    }
  }

  if (type === 'ADMIN_EMAIL') {
    const email = rawEmail.trim().toLowerCase();
    if (!email || !EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: 'Provide a valid admin email to remove.' }, { status: 400 });
    }
    if (email === SOLE_ADMIN_EMAIL || email === admin.email.trim().toLowerCase()) {
      return NextResponse.json({ error: 'Primary or current admin email cannot be removed.' }, { status: 400 });
    }
    try {
      await db.$transaction(async (transaction) => {
        await transaction.adminAllowlist.delete({ where: { email } });
        await transaction.user.updateMany({
          where: { email },
          data: { role: 'STUDENT' },
        });
      });
      invalidateAdminAllowlistCache();
      await logAdminAction(admin.email, 'ADMIN_REMOVED', email);
      return NextResponse.json({ success: true, email });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) {
        return NextResponse.json({ error: 'Admin email not found on allowlist.' }, { status: 404 });
      }
      console.error('Admin allowlist removal failed:', error);
      return NextResponse.json({ error: 'Could not remove the admin email.' }, { status: 500 });
    }
  }

  return NextResponse.json({ error: 'Unsupported delete type.' }, { status: 400 });
}
