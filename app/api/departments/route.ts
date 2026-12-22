import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

const SETTING_KEY = 'departments_list';

const DEFAULT_DEPARTMENTS: readonly string[] = [
  'Accounting',
  'Anatomy',
  'Architecture',
  'Biochemistry',
  'Biology',
  'Chemistry',
  'Civil Engineering',
  'Computer Science',
  'Economics',
  'Electrical Engineering',
  'English & Literary Studies',
  'Law',
  'Mass Communication',
  'Mathematics',
  'Mechanical Engineering',
  'Medicine & Surgery',
  'Microbiology',
  'Nursing Science',
  'Pharmacy',
  'Physics',
  'Physiology',
  'Political Science',
  'Public Health',
  'Sociology',
  'Software Engineering',
  'Statistics',
];

function normalizeDepartments(raw: unknown): string[] {
  const stored = Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : [];
  const byLower = new Map<string, string>();
  for (const name of [...DEFAULT_DEPARTMENTS, ...stored]) {
    const key = name.toLowerCase();
    if (!byLower.has(key)) byLower.set(key, name);
  }
  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
}

function readStoredCustom(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const rec = raw as { items?: unknown; hidden?: unknown };
  const items = Array.isArray(rec.items)
    ? rec.items.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
    : Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
      : [];
  return items;
}

function readHidden(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const rec = raw as { hidden?: unknown };
  return Array.isArray(rec.hidden)
    ? rec.hidden.filter((x): x is string => typeof x === 'string').map((x) => x.trim().toLowerCase()).filter(Boolean)
    : [];
}

function buildDepartmentList(raw: unknown): string[] {
  const hiddenSet = new Set(readHidden(raw));
  return normalizeDepartments(readStoredCustom(raw)).filter(
    (name) => !hiddenSet.has(name.toLowerCase())
  );
}

export async function GET() {
  try {
    const row = await db.systemSetting.findUnique({ where: { key: SETTING_KEY } });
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
    const row = await db.systemSetting.findUnique({ where: { key: SETTING_KEY } });
    const currentItems = readStoredCustom(row?.value);
    const currentHidden = readHidden(row?.value).filter((h) => h !== name.toLowerCase());

    const exists = normalizeDepartments(currentItems).some(
      (item) => item.toLowerCase() === name.toLowerCase()
    );
    const nextItems = exists ? currentItems : [...currentItems, name];

    await db.systemSetting.upsert({
      where: { key: SETTING_KEY },
      create: { key: SETTING_KEY, value: { items: nextItems, hidden: currentHidden } },
      update: { value: { items: nextItems, hidden: currentHidden } },
    });

    try {
      await logAdminAction(admin.email, 'DEPARTMENT_ADDED', SETTING_KEY, { name });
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
    const row = await db.systemSetting.findUnique({ where: { key: SETTING_KEY } });
    const targetLower = name.toLowerCase();
    const nextItems = readStoredCustom(row?.value).filter(
      (item) => item.toLowerCase() !== targetLower
    );
    const hiddenSet = new Set(readHidden(row?.value));
    if (DEFAULT_DEPARTMENTS.some((d) => d.toLowerCase() === targetLower)) {
      hiddenSet.add(targetLower);
    }
    const nextHidden = Array.from(hiddenSet);

    await db.systemSetting.upsert({
      where: { key: SETTING_KEY },
      create: { key: SETTING_KEY, value: { items: nextItems, hidden: nextHidden } },
      update: { value: { items: nextItems, hidden: nextHidden } },
    });

    try {
      await logAdminAction(admin.email, 'DEPARTMENT_REMOVED', SETTING_KEY, { name });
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
