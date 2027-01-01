import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoleSourceLabel,
  computeCampusPulseScore,
  evaluateCampusUpdatePermission,
  evaluateYardTagPermission,
  getAllowedSubtabTags,
  inferBadgeRoleFromNoticeSource,
  resolveBadgeRolesList,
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
  roles: ['COURSE_REP'],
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
  roles: ['REPORTER'],
  schoolShort: 'UNILAG',
  department: 'Mass Comm',
  level: '200L',
  label: 'UNILAG Campus Pulse',
  assignedBy: 'admin@jotta.app',
  assignedAt: '2026-12-21T10:00:00.000Z',
};

const dualBadge: CampusRoleAssignment = {
  userId: 'u-dual',
  nickname: 'campus_boss',
  role: 'COURSE_REP',
  roles: ['COURSE_REP', 'REPORTER'],
  schoolShort: 'UNILAG',
  department: 'Engineering',
  level: '200L',
  label: 'Course Rep · Engineering · Reporter',
  assignedBy: 'admin@jotta.app',
  assignedAt: '2026-12-22T10:00:00.000Z',
};

test('evaluateCampusUpdatePermission strictly restricts Notices to Course Reps and Admins', () => {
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

  // Reporter-only cannot post For You Notices
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: reporter,
      targetSchoolShort: 'UNILAG',
      category: 'CAMPUS',
    }).allowed,
    false
  );

  // Dual-badge user CAN post Notices for their assigned school
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: dualBadge,
      targetSchoolShort: 'UNILAG',
      category: 'DEADLINE',
    }).allowed,
    true
  );
  assert.equal(
    evaluateCampusUpdatePermission({
      isAdmin: false,
      assignment: dualBadge,
      targetSchoolShort: 'UNN',
      category: 'CAMPUS',
    }).allowed,
    false
  );
});

test('evaluateYardTagPermission and getAllowedSubtabTags enforce strict 3-subtab badge gating', () => {
  // Regular student: no subtab tags, general posts allowed
  assert.deepEqual(getAllowedSubtabTags({ isAdmin: false, badgeRoles: [] }), []);
  assert.equal(evaluateYardTagPermission({ isAdmin: false, assignment: null, tag: null }).allowed, true);
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: null, tag: 'next_lecture' }).allowed,
    false
  );
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: null, tag: 'gist' }).allowed,
    false
  );

  // Course Rep: For You subtabs only
  assert.deepEqual(getAllowedSubtabTags({ isAdmin: false, badgeRoles: ['COURSE_REP'] }), [
    'next_lecture',
    'test_deadline',
  ]);
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: courseRep, tag: 'next_lecture' }).allowed,
    true
  );
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: courseRep, tag: 'events' }).allowed,
    false
  );

  // Campus Reporter: Trending subtabs only
  assert.deepEqual(getAllowedSubtabTags({ isAdmin: false, badgeRoles: ['REPORTER'] }), [
    'gist',
    'events',
    'strike_portal',
  ]);
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: reporter, tag: 'strike_portal' }).allowed,
    true
  );
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: reporter, tag: 'test_deadline' }).allowed,
    false
  );

  // Dual badge: all 5 tags across both tabs
  assert.deepEqual(
    getAllowedSubtabTags({ isAdmin: false, badgeRoles: ['COURSE_REP', 'REPORTER'] }),
    ['next_lecture', 'test_deadline', 'gist', 'events', 'strike_portal']
  );
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: dualBadge, tag: 'next_lecture' }).allowed,
    true
  );
  assert.equal(
    evaluateYardTagPermission({ isAdmin: false, assignment: dualBadge, tag: 'gist' }).allowed,
    true
  );
  assert.deepEqual(resolveBadgeRolesList({ isAdmin: false, assignment: dualBadge }), [
    'COURSE_REP',
    'REPORTER',
  ]);
  assert.deepEqual(resolveBadgeRolesList({ isAdmin: true, assignment: null }), ['OFFICIAL']);
});

test('sanitizeRoleAssignments merges dual badges for the same student and filters invalid entries', () => {
  const cleaned = sanitizeRoleAssignments([
    { userId: 'u-1', nickname: 'ada', role: 'COURSE_REP', schoolShort: 'UNILAG' },
    { userId: 'u-1', nickname: 'ada', role: 'REPORTER', schoolShort: 'UNILAG' },
    { userId: 'bad', nickname: 'nope', role: 'SUPERADMIN', schoolShort: 'UNILAG' },
    null,
  ]);
  assert.equal(cleaned.length, 1);
  assert.deepEqual(cleaned[0].roles, ['COURSE_REP', 'REPORTER']);
  assert.equal(cleaned[0].role, 'COURSE_REP');
});

test('computeCampusPulseScore ranks recent engaged verified posts higher', () => {
  const nowMs = Date.parse('2026-12-29T12:00:00.000Z');
  const hotVerified = computeCampusPulseScore({
    likes: 10,
    replyCount: 5,
    reposts: 3,
    hasImage: true,
    badgeRoles: ['COURSE_REP', 'REPORTER'],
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
      roles: ['COURSE_REP'],
      schoolShort: 'UNILAG',
      department: 'Engineering',
      level: 'L200',
    }),
    'Course Rep · Engineering · 200L'
  );
});
