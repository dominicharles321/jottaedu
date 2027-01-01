export interface FilterableCourse {
  id: string;
  code: string;
  title: string;
  description: string;
  level: string;
  isNational?: boolean;
  schoolShort?: string | null;
  department?: string;
}

export interface StudentCourseScope {
  level?: string | null;
  schoolShort?: string | null;
  department?: string | null;
  searchQuery?: string;
}

function normalizeLevel(value: string | null | undefined): string {
  return (value ?? '').replace(/^L/i, '').replace(/L$/i, '').trim();
}

function isGeneralDepartment(dept: string): boolean {
  const clean = dept.trim().toLowerCase();
  return !clean || clean === 'all' || clean === 'general' || clean === 'all departments';
}

/**
 * Checks whether a single course is strictly visible to a student:
 * - Level MUST match when provided.
 * - School MUST be national ("all uni") OR match the student's university.
 * - Department MUST be general/empty OR match the student's department.
 */
export function isCourseVisibleToStudent(
  course: FilterableCourse,
  scope: StudentCourseScope
): boolean {
  const normalizedLevel = normalizeLevel(scope.level);
  const courseLevel = normalizeLevel(course.level);
  if (normalizedLevel && courseLevel !== normalizedLevel) {
    return false;
  }

  const normalizedSchool = (scope.schoolShort ?? '').trim().toLowerCase();
  const isNational = course.isNational !== false;
  const courseSchool = (course.schoolShort ?? '').trim().toLowerCase();
  if (!isNational) {
    if (!courseSchool || !normalizedSchool || courseSchool !== normalizedSchool) {
      return false;
    }
  }

  const courseDept = (course.department ?? '').trim().toLowerCase();
  const normalizedDept = (scope.department ?? '').trim().toLowerCase();
  if (!isGeneralDepartment(courseDept)) {
    if (!normalizedDept || courseDept !== normalizedDept) {
      return false;
    }
  }

  return true;
}

/**
 * Strictly filters courses to the student's university (or all-uni),
 * department (or general), and exact academic level.
 */
export function filterCoursesForStudent<T extends FilterableCourse>(
  courses: T[],
  scope: StudentCourseScope
): T[] {
  const normalizedQuery = (scope.searchQuery ?? '').trim().toLowerCase();

  return courses.filter((course) => {
    if (!isCourseVisibleToStudent(course, scope)) {
      return false;
    }

    if (normalizedQuery) {
      const hay = `${course.code} ${course.title} ${course.description} ${course.department ?? ''}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}
