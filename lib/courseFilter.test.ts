import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCoursesForStudent, type FilterableCourse } from './courseFilter';

const SAMPLE: FilterableCourse[] = [
  {
    id: '1',
    code: 'GST 101',
    title: 'Use of English',
    description: 'National general studies',
    level: '100',
    isNational: true,
    schoolShort: null,
    department: '',
  },
  {
    id: '2',
    code: 'NSC 102',
    title: 'Foundations of Nursing',
    description: 'Clinical basics',
    level: '100',
    isNational: false,
    schoolShort: 'UI',
    department: 'Nursing Science',
  },
  {
    id: '3',
    code: 'MEE 104',
    title: 'Engineering Mechanics',
    description: 'Statics',
    level: '100',
    isNational: false,
    schoolShort: 'UNILAG',
    department: 'Mechanical Engineering',
  },
  {
    id: '4',
    code: 'NSC 201',
    title: 'Medical Surgical Nursing',
    description: '200L nursing',
    level: '200',
    isNational: false,
    schoolShort: 'UI',
    department: 'Nursing Science',
  },
  {
    id: '5',
    code: 'CSC 101',
    title: 'Intro to CS',
    description: 'Algorithms',
    level: '100',
    isNational: true,
    schoolShort: null,
    department: 'Computer Science',
  },
];

test('filters courses by level, school, and department by default', () => {
  const result = filterCoursesForStudent(SAMPLE, {
    level: 'L100',
    schoolShort: 'UI',
    department: 'Nursing Science',
  });
  assert.deepEqual(
    result.map((c) => c.code),
    ['GST 101', 'NSC 102']
  );
});

test('allows showing all courses at the selected level when showAllCourses is true', () => {
  const result = filterCoursesForStudent(SAMPLE, {
    level: '100',
    schoolShort: 'UI',
    department: 'Nursing Science',
    showAllCourses: true,
  });
  assert.deepEqual(
    result.map((c) => c.code),
    ['GST 101', 'NSC 102', 'MEE 104', 'CSC 101']
  );
});

test('matches search query across code, title, and department', () => {
  const result = filterCoursesForStudent(SAMPLE, {
    level: '100',
    schoolShort: 'UI',
    department: 'Nursing Science',
    searchQuery: 'english',
  });
  assert.deepEqual(
    result.map((c) => c.code),
    ['GST 101']
  );
});
