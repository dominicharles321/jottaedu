import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoleSourceLabel,
  computeCampusPulseScore,
  evaluateCampusUpdatePermission,
  inferBadgeRoleFromNoticeSource,
  sanitizeRoleAssignments,
  type CampusRoleAssignment,
} from './roles';
import {
  FOR_YOU_FILTER_TAGS,
  getYardTagLabel,
  HOME_COMPOSER_TAGS,
  normalizeYardTag,
  TRENDING_FILTER_TAGS,
} from './yardMedia';

const courseRep: CampusRoleAssignment = {
  userId: 'u-rep',
  nickname: 'rep_csc',
  role: 'COURSE_REP',
  schoolShort: 'UNILAG',
  department: 'Computer Science',
  level: '100L',
  label: 'Course Rep · Computer Science · 100L',
  assignedBy: 'admin@jotta.app',
  assignedAt: '2026-12-20T10:00:00.000Z',
};

const reporter: CampusRoleAssignment = {
  userId: 'u-pulse',
  nickname: 'akoka_plug',
  role: 'REPORTER',
  schoolShort: 'UNILAG',
  department: 'Mass Comm',
  level: '200L',
  label: 'UNILAG Campus Pulse',
  assignedBy: 'admin@jotta.app',
  assignedAt: '2026-12-21T10:00:00.000Z',
};

test('evaluateCampusUpdatePermission strictly enforces school and category scope', () => {
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: true,
      assignment: null,
      targetSchoolShort: 'ALL',
      category: 'EXAM',
    }).allowed,
    true
  );

  // Regular student blocked
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: null,
      targetSchoolShort: 'UNILAG',
      category: 'CAMPUS',
    }).allowed,
    false
  );

  // Course Rep can post EXAM/DEADLINE/CAMPUS for assigned school only
  const repOk = evaluateCampusUpdatePermission({
    isAdmin: false,
    assignment: courseRep,
    targetSchoolShort: 'unilag',
    category: 'EXAM',
  });
  assert.equal(repOk.allowed, true);
  assert.equal(repOk.forcedSchoolShort, 'UNILAG');
  assert.match(repOk.forcedSource ?? '', /Course Rep/);

  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: courseRep,
      targetSchoolShort: 'OAU',
      category: 'CAMPUS',
    }).allowed,
    false
  );
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: courseRep,
      targetSchoolShort: 'ALL',
      category: 'CAMPUS',
    }).allowed,
    false
  );

  // Reporter can post CAMPUS for assigned school, but NOT EXAM/DEADLINE
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: reporter,
      targetSchoolShort: 'UNILAG',
      category: 'CAMPUS',
    }).allowed,
    true
  );
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: reporter,
      targetSchoolShort: 'UNILAG',
      category: 'EXAM',
    }).allowed,
    false
  );
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: reporter,
      targetSchoolShort: 'UNN',
      category: 'CAMPUS',
    }).allowed,
    false
  );
});

test('sanitizeRoleAssignments deduplicates and filters invalid entries', () => {
  const cleaned = sanitizeRoleAssignments([
    courseRep,
    { ...courseRep, role: 'REPORTER' }, // duplicate userId ignored
    { userId: 'bad', nickname: 'nope', role: 'SUPERADMIN', schoolShort: 'UNILAG' },
    null,
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].role, 'COURSE_REP');
});

test('computeCampusPulseScore ranks recent engaged verified posts higher', () => {
  const nowMs = Date.parse('2026-12-29T12:00:00.000Z');
  const hotVerified = computeCampusPulseScore({
    likes: 10,
    replyCount: 5,
    reposts: 3,
    hasImage: true,
    badgeRole: 'REPORTER',
    createdAt: '2026-12-29T11:00:00.000Z',
    nowMs,
  });
  const stalePlain = computeCampusPulseScore({
    likes: 10,
    replyCount: 5,
    reposts: 0,
    hasImage: false,
    badgeRole: null,
    createdAt: '2026-12-20T11:00:00.000Z',
    nowMs,
  });
  assert.ok(hotVerified > stalePlain);
});

test('post label helpers and badge source inference work cleanly', () => {
  assert.equal(HOME_COMPOSER_TAGS.length, 5);
  assert.deepEqual(
    FOR_YOU_FILTER_TAGS.map((t) => t.id),
    ['next_lecture', 'test_deadline']
  );
  assert.deepEqual(
    TRENDING_FILTER_TAGS.map((t) => t.id),
    ['gist', 'events', 'strike_portal']
  );
  const overlap = FOR_YOU_FILTER_TAGS.filter((a) =>
    TRENDING_FILTER_TAGS.some((b) => b.id === a.id)
  );
  assert.equal(overlap.length, 0);
  assert.equal(normalizeYardTag('next_lecture'), 'next_lecture');
  assert.equal(getYardTagLabel('next_lecture'), 'Next Lecture');
  assert.equal(getYardTagLabel('test_deadline'), 'Test / Deadline');
  assert.equal(getYardTagLabel('strike_portal'), 'Breaking');
  assert.equal(getYardTagLabel('gist'), 'Gist');
  assert.equal(getYardTagLabel('events'), 'Events');

  assert.equal(inferBadgeRoleFromNoticeSource('Course Rep · CSC · 100L'), 'COURSE_REP');
  assert.equal(inferBadgeRoleFromNoticeSource('UNILAG Campus Pulse'), 'REPORTER');
  assert.equal(inferBadgeRoleFromNoticeSource('Jotta Official'), 'OFFICIAL');
  assert.equal(
    buildRoleSourceLabel({
      role: 'COURSE_REP',
      schoolShort: 'UNILAG',
      department: 'Engineering',
      level: 'L200',
    }),
    'Course Rep · Engineering · 200L'
  );
});
