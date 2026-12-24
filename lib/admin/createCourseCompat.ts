import { randomUUID } from 'node:crypto';
import type { AcademicLevel, SubjectType } from '@prisma/client';
import { db } from '@/lib/db';
import { extractMissingColumnName, extractPrismaErrorCode } from '@/lib/admin/courseErrors';
import { getSchemaCapabilities, invalidateSchemaCapabilitiesCache } from '@/lib/schemaReady';

export interface CreateCourseCompatInput {
  code: string;
  title: string;
  description: string;
  specialInstructions: string | null;
  level: AcademicLevel;
  subjectType: SubjectType;
  isNational: boolean;
  schoolId: string | null;
  department: string;
}

export interface CreatedCourseSummary {
  id: string;
  code: string;
  title: string;
  description: string;
  level: AcademicLevel;
  subjectType: SubjectType;
  isNational: boolean;
  schoolId: string | null;
  specialInstructions: string | null;
  createdAt: Date;
  updatedAt: Date;
  school: { id: string; shortName: string; fullName: string } | null;
}

export const COURSE_BASE_SELECT = {
  id: true,
  code: true,
  title: true,
  description: true,
  level: true,
  subjectType: true,
  isNational: true,
  schoolId: true,
  specialInstructions: true,
  createdAt: true,
  updatedAt: true,
  school: { select: { id: true, shortName: true, fullName: true } },
} as const;

export function isMissingCourseDepartmentError(error: unknown): boolean {
  const code = extractPrismaErrorCode(error);
  if (code !== 'P2022') return false;
  const col = extractMissingColumnName(error);
  if (col && col.toLowerCase().includes('department')) return true;
  const msg = error instanceof Error ? error.message : String(error);
  return msg.toLowerCase().includes('department');
}

async function insertCourseWithoutDepartment(
  input: CreateCourseCompatInput
): Promise<CreatedCourseSummary> {
  const id = randomUUID();
  const now = new Date();
  await db.$executeRaw`
    INSERT INTO "Course" (
      "id",
      "code",
      "title",
      "description",
      "level",
      "subjectType",
      "isNational",
      "schoolId",
      "specialInstructions",
      "createdAt",
      "updatedAt"
    ) VALUES (
      ${id},
      ${input.code},
      ${input.title},
      ${input.description},
      CAST(${input.level} AS "AcademicLevel"),
      CAST(${input.subjectType} AS "SubjectType"),
      ${input.isNational},
      ${input.schoolId},
      ${input.specialInstructions},
      ${now},
      ${now}
    )
  `;

  const created = await db.course.findUnique({
    where: { id },
    select: COURSE_BASE_SELECT,
  });

  if (created) return created;

  return {
    id,
    code: input.code,
    title: input.title,
    description: input.description,
    level: input.level,
    subjectType: input.subjectType,
    isNational: input.isNational,
    schoolId: input.schoolId,
    specialInstructions: input.specialInstructions,
    createdAt: now,
    updatedAt: now,
    school: null,
  };
}

/**
 * Creates a Course record safely even when a live PostgreSQL database has not yet
 * run the additive migration that adds "Course"."department".
 *
 * Prisma always includes columns with @default(...) inside INSERT statements even
 * when omitted from `data`, so retrying `db.course.create` still triggers P2022.
 * Falling back to a parameterized raw INSERT skips "department" entirely while
 * callers persist the department value in SystemSetting (`course_meta:<id>`).
 */
export async function createCourseCompat(
  input: CreateCourseCompatInput
): Promise<CreatedCourseSummary> {
  const caps = await getSchemaCapabilities();
  const canUseRawFallback =
    typeof (db as unknown as { $executeRaw?: unknown }).$executeRaw === 'function';

  if (!caps.hasCourseDepartmentColumn && canUseRawFallback) {
    return insertCourseWithoutDepartment(input);
  }

  try {
    return await db.course.create({
      data: {
        code: input.code,
        title: input.title,
        description: input.description,
        specialInstructions: input.specialInstructions,
        level: input.level,
        subjectType: input.subjectType,
        isNational: input.isNational,
        schoolId: input.schoolId,
        ...(caps.hasCourseDepartmentColumn ? { department: input.department } : {}),
      },
      select: COURSE_BASE_SELECT,
    });
  } catch (error) {
    if (!canUseRawFallback || !isMissingCourseDepartmentError(error)) {
      throw error;
    }
    invalidateSchemaCapabilitiesCache();
    return insertCourseWithoutDepartment(input);
  }
}
