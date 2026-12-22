import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import {
  buildDepartmentList,
  DEFAULT_DEPARTMENTS,
  DEPARTMENTS_SETTING_KEY,
  normalizeDepartments,
  readHiddenDepartments,
  readStoredCustomDepartments,
} from '@/lib/departments';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const row = await db.systemSetting.findUnique({ where: { key: DEPARTMENTS_SETTING_KEY } });
    const departments = buildDepartmentList(row?.value);
    return NextResponse.json({ departments });
  } catch (error) {
    console.warn('Departments fetch fell back to defaults:', error);
    return NextResponse.json({ departments: [...DEFAULT_DEPARTMENTS] });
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

  const rawName =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>).name
      : '';
  const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';

  if (name.length < 2 || name.length > 80) {
    return NextResponse.json(
      { error: 'Department name must be between 2 and 80 characters.' },
      { status: 400 }
    );
  }

  try {
    const row = await db.systemSetting.findUnique({ where: { key: DEPARTMENTS_SETTING_KEY } });
    const currentItems = readStoredCustomDepartments(row?.value);
    const currentHidden = readHiddenDepartments(row?.value).filter((h) => h !== name.toLowerCase());

    const exists = normalizeDepartments(currentItems).some(
      (item) => item.toLowerCase() === name.toLowerCase()
    );
    const nextItems = exists ? currentItems : [...currentItems, name];

    await db.systemSetting.upsert({
      where: { key: DEPARTMENTS_SETTING_KEY },
      create: { key: DEPARTMENTS_SETTING_KEY, value: { items: nextItems, hidden: currentHidden } },
      update: { value: { items: nextItems, hidden: currentHidden } },
    });

    try {
      await logAdminAction(admin.email, 'DEPARTMENT_ADDED', DEPARTMENTS_SETTING_KEY, { name });
    } catch {
      // Non-fatal audit failure
    }

    const departments = buildDepartmentList({ items: nextItems, hidden: currentHidden });
    const canonical =
      departments.find((item) => item.toLowerCase() === name.toLowerCase()) ?? name;

    return NextResponse.json({ departments, added: canonical }, { status: 201 });
  } catch (error) {
    console.error('Failed to add department:', error);
    return NextResponse.json({ error: 'Could not save department.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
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

  const rawName =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>).name
      : '';
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) {
    return NextResponse.json({ error: 'Department name is required.' }, { status: 400 });
  }

  try {
    const row = await db.systemSetting.findUnique({ where: { key: DEPARTMENTS_SETTING_KEY } });
    const targetLower = name.toLowerCase();
    const nextItems = readStoredCustomDepartments(row?.value).filter(
      (item) => item.toLowerCase() !== targetLower
    );
    const hiddenSet = new Set(readHiddenDepartments(row?.value));
    if (DEFAULT_DEPARTMENTS.some((d) => d.toLowerCase() === targetLower)) {
      hiddenSet.add(targetLower);
    }
    const nextHidden = Array.from(hiddenSet);

    await db.systemSetting.upsert({
      where: { key: DEPARTMENTS_SETTING_KEY },
      create: { key: DEPARTMENTS_SETTING_KEY, value: { items: nextItems, hidden: nextHidden } },
      update: { value: { items: nextItems, hidden: nextHidden } },
    });

    try {
      await logAdminAction(admin.email, 'DEPARTMENT_REMOVED', DEPARTMENTS_SETTING_KEY, { name });
    } catch {
      // Non-fatal audit failure
    }

    return NextResponse.json({
      departments: buildDepartmentList({ items: nextItems, hidden: nextHidden }),
    });
  } catch (error) {
    console.error('Failed to remove department:', error);
    return NextResponse.json({ error: 'Could not remove department.' }, { status: 500 });
  }
}
