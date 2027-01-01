import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeBadgeApplications,
  validateBadgeApplicationInput,
} from './badgeApplications';

test('validates Course Rep and Campus Reporter application requirements', () => {
  const missingRole = validateBadgeApplicationInput({
    roles: [],
    proof: 'I manage our 200L CS WhatsApp group with 180 students.',
  });
  assert.equal(missingRole.ok, false);

  const missingClassSize = validateBadgeApplicationInput({
    roles: ['COURSE_REP'],
    classSize: '',
    proof: 'I manage our 200L CS WhatsApp group with 180 students.',
  });
  assert.equal(missingClassSize.ok, false);

  const missingCoverage = validateBadgeApplicationInput({
    roles: ['REPORTER'],
    proof: 'I post hostel news and event clips every week on X.',
    coverageFocus: 'x',
  });
  assert.equal(missingCoverage.ok, false);

  const validBoth = validateBadgeApplicationInput({
    roles: ['COURSE_REP', 'REPORTER'],
    classSize: '180 students · 200L CS',
    coverageFocus: 'Department timetable, sports & campus events',
    proof: 'Course rep since 100L; @khalid_akoka can vouch for me.',
  });
  assert.equal(validBoth.ok, true);
  if (validBoth.ok) {
    assert.deepEqual(validBoth.roles, ['COURSE_REP', 'REPORTER']);
  }
});

test('filters out badges the student already holds', () => {
  const alreadyHasOne = validateBadgeApplicationInput({
    roles: ['COURSE_REP', 'REPORTER'],
    existingAssignedRoles: ['COURSE_REP'],
    coverageFocus: 'Campus events and gist',
    proof: 'Active reporter on X @mycampusfeed with weekly threads.',
  });
  assert.equal(alreadyHasOne.ok, true);
  if (alreadyHasOne.ok) {
    assert.deepEqual(alreadyHasOne.roles, ['REPORTER']);
  }

  const alreadyHasAll = validateBadgeApplicationInput({
    roles: ['COURSE_REP'],
    existingAssignedRoles: ['COURSE_REP'],
    classSize: '100 students',
    proof: 'Already verified as Course Rep.',
  });
  assert.equal(alreadyHasAll.ok, false);
});

test('sanitizes untrusted badge application arrays cleanly', () => {
  const clean = sanitizeBadgeApplications([
    {
      id: 'app-1',
      userId: 'u-1',
      nickname: 'ada_cs',
      schoolShort: 'unilag',
      department: 'Computer Science',
      level: '200L',
      roles: ['COURSE_REP'],
      classSize: '160 students',
      proof: 'Faculty rep listed on dept board.',
      coverageFocus: '',
      status: 'BOGUS',
      createdAt: '2027-01-01T12:00:00.000Z',
    },
    { id: 'bad', userId: '', roles: ['COURSE_REP'] },
  ]);

  assert.equal(clean.length, 1);
  assert.equal(clean[0].schoolShort, 'UNILAG');
  assert.equal(clean[0].status, 'PENDING');
});
