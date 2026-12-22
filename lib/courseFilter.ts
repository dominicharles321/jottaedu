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
  level: string;
  schoolShort?: string | null;
  department?: string | null;
  searchQuery?: string;
  showAllCourses?: boolean;
}

/**
 * Filters courses to match a student's academic level, university (including national courses),
 * and department (including general courses without a department lock).
 */
export function filterCoursesForStudent<T extends FilterableCourse>(
  courses: T[],
  scope: StudentCourseScope
): T[] {
  const normalizedLevel = scope.level.replace(/^L/i, '').trim();
  const normalizedSchool = (scope.schoolShort ?? '').trim().toLowerCase();
  const normalizedDept = (scope.department ?? '').trim().toLowerCase();
  const normalizedQuery = (scope.searchQuery ?? '').trim().toLowerCase();

  return courses.filter((course) => {
    const courseLevel = course.level.replace(/^L/i, '').trim();
    if (normalizedLevel && courseLevel !== normalizedLevel) {
      return false;
    }

    if (normalizedQuery) {
      const hay = `${course.code} ${course.title} ${course.description} ${course.department ?? ''}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) {
        return false;
      }
    }

    if (scope.showAllCourses) {
      return true;
    }

    // School match: National courses or courses without a specific school apply to everyone
    const isNational = course.isNational !== false;
    const courseSchool = (course.schoolShort ?? '').trim().toLowerCase();
    if (!isNational && courseSchool && normalizedSchool && courseSchool !== normalizedSchool) {
      return false;
    }

    // Department match: Courses with no assigned department are treated as general/cross-department
    const courseDept = (course.department ?? '').trim().toLowerCase();
    if (courseDept && normalizedDept && courseDept !== normalizedDept) {
      return false;
    }

    return true;
  });
}
