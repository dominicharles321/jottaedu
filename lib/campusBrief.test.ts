import test from 'node:test';
import assert from 'node:assert/strict';
import { selectPinnedCampusBrief } from './campusBrief';

test('prioritizes verified Course Rep next_lecture post over older or unverified posts in the same school', () => {
  const result = selectPinnedCampusBrief({
    schoolShort: 'UNILAG',
    posts: [
      {
        id: 'p-unverified',
        nickname: 'random',
        school: 'UNILAG',
        text: 'Maybe class at Hall C',
        time: '10m',
        tag: 'next_lecture',
        badgeRoles: [],
        createdAt: '2027-01-01T12:50:00.000Z',
      },
      {
        id: 'p-rep',
        nickname: 'cs_rep',
        school: 'UNILAG',
        text: 'CSC 201 moved to LT2 at 10am',
        time: '1h',
        tag: 'next_lecture',
        badgeRoles: ['COURSE_REP'],
        createdAt: '2027-01-01T12:00:00.000Z',
      },
      {
        id: 'p-other-school',
        nickname: 'unn_rep',
        school: 'UNN',
        text: 'UNN lecture hall change',
        time: '5m',
        tag: 'next_lecture',
        badgeRoles: ['COURSE_REP'],
        createdAt: '2027-01-01T12:55:00.000Z',
      },
    ],
    updates: [],
  });

  assert.equal(result.nextLecture?.id, 'p-rep');
  assert.equal(result.nextLecture?.isVerified, true);
  assert.equal(result.primary?.id, 'p-rep');
});

test('falls back to urgent exam/deadline or pinned notice when no test_deadline post exists', () => {
  const result = selectPinnedCampusBrief({
    schoolShort: 'UNILAG',
    posts: [],
    updates: [
      {
        id: 'u-casual',
        schoolShort: 'UNILAG',
        source: 'Jotta',
        category: 'CAMPUS',
        title: 'Welcome back',
        summary: 'Happy resumption',
        isPinned: false,
        createdAt: '2027-01-01T10:00:00.000Z',
      },
      {
        id: 'u-exam',
        schoolShort: 'ALL',
        source: 'Jotta Official',
        category: 'EXAM',
        title: 'Mid-semester test week starts Monday',
        summary: 'Check department timetable.',
        isPinned: true,
        createdAt: '2027-01-01T11:00:00.000Z',
      },
    ],
  });

  assert.equal(result.nextLecture, null);
  assert.equal(result.testDeadline?.id, 'u-exam');
  assert.equal(result.testDeadline?.label, 'Exam Alert');
  assert.equal(result.primary?.id, 'u-exam');
});

test('returns null primary when nothing matches the student school', () => {
  const result = selectPinnedCampusBrief({
    schoolShort: 'OAU',
    posts: [
      {
        id: 'p1',
        nickname: 'unilag_rep',
        school: 'UNILAG',
        text: 'MTH 201 lecture',
        time: '1h',
        tag: 'next_lecture',
        badgeRoles: ['COURSE_REP'],
        createdAt: '2027-01-01T12:00:00.000Z',
      },
    ],
    updates: [],
  });

  assert.equal(result.nextLecture, null);
  assert.equal(result.testDeadline, null);
  assert.equal(result.primary, null);
});
