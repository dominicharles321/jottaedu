import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDepartmentList, resolveCuratedDepartment } from './departments';

test('buildDepartmentList merges custom departments and excludes hidden defaults', () => {
  const list = buildDepartmentList({
    items: ['Mechatronics Engineering'],
    hidden: ['public health'],
  });
  assert.equal(list.includes('Mechatronics Engineering'), true);
  assert.equal(list.includes('Public Health'), false);
  assert.equal(list.includes('Computer Science'), true);
});

test('resolveCuratedDepartment canonicalizes casing and rejects unlisted names', () => {
  const list = buildDepartmentList({ items: ['Robotics'] });
  assert.equal(resolveCuratedDepartment('computer science', list), 'Computer Science');
  assert.equal(resolveCuratedDepartment('  robotics ', list), 'Robotics');
  assert.equal(resolveCuratedDepartment('Random Typing Error', list), null);
});
