import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCoursesForStudent,
  isCourseVisibleToStudent,
  type FilterableCourse,
} from './courseFilter';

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
  {
    id: '6',
    code: 'NSC 101',
    title: 'Intro to Nursing',
    description: 'All-uni nursing course',
    level: '100',
    isNational: true,
    schoolShort: null,
    department: 'Nursing Science',
  },
];

test('shows only assigned school+dept+level or all-uni+same-level courses', () => {
  const result = filterCoursesForStudent(SAMPLE, {
    level: 'L100',
    schoolShort: 'UI',
    department: 'Nursing Science',
  });
  assert.deepEqual(
    result.map((c) => c.code),
    ['GST 101', 'NSC 102', 'NSC 101']
  );
});

test('never leaks other schools, departments, or levels', () => {
  assert.equal(
    isCourseVisibleToStudent(SAMPLE[2], { level: 'L100', schoolShort: 'UI', department: 'Nursing Science' }),
    false
  );
  assert.equal(
    isCourseVisibleToStudent(SAMPLE[3], { level: 'L100', schoolShort: 'UI', department: 'Nursing Science' }),
    false
  );
  assert.equal(
    isCourseVisibleToStudent(SAMPLE[4], { level: 'L100', schoolShort: 'UI', department: 'Nursing Science' }),
    false
  );
});

test('signed-out visitors with no school/department see only national general courses', () => {
  const result = filterCoursesForStudent(SAMPLE, {
    level: null,
    schoolShort: null,
    department: null,
  });
  assert.deepEqual(
    result.map((c) => c.code),
    ['GST 101']
  );
});

test('matches search query within strictly visible courses only', () => {
  const result = filterCoursesForStudent(SAMPLE, {
    level: '100',
    schoolShort: 'UI',
    department: 'Nursing Science',
    searchQuery: 'algorithms',
  });
  assert.deepEqual(result, []);
});
