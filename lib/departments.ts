export const DEPARTMENTS_SETTING_KEY = 'departments_list';

export const DEFAULT_DEPARTMENTS: readonly string[] = [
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

export function normalizeDepartments(raw: unknown): string[] {
  const stored = Array.isArray(raw)
    ? raw
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().replace(/\s+/g, ' '))
        .filter(Boolean)
    : [];
  const byLower = new Map<string, string>();
  for (const name of [...DEFAULT_DEPARTMENTS, ...stored]) {
    const key = name.toLowerCase();
    if (!byLower.has(key)) byLower.set(key, name);
  }
  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
}

export function readStoredCustomDepartments(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
      : [];
  }
  const rec = raw as { items?: unknown };
  return Array.isArray(rec.items)
    ? rec.items.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
    : [];
}

export function readHiddenDepartments(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const rec = raw as { hidden?: unknown };
  return Array.isArray(rec.hidden)
    ? rec.hidden
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean)
    : [];
}

export function buildDepartmentList(raw: unknown): string[] {
  const hiddenSet = new Set(readHiddenDepartments(raw));
  return normalizeDepartments(readStoredCustomDepartments(raw)).filter(
    (name) => !hiddenSet.has(name.toLowerCase())
  );
}

/**
 * Matches a submitted department string against the curated department list (case-insensitive)
 * and returns the canonical name, or null if not in the curated list.
 */
export function resolveCuratedDepartment(
  submitted: string,
  curatedDepartments: readonly string[]
): string | null {
  const clean = submitted.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!clean) return null;
  return curatedDepartments.find((dept) => dept.toLowerCase() === clean) ?? null;
}
