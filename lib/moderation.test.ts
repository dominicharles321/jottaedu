import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countDistinctOpenReporters,
  groupModerationReports,
  isAdminReportAction,
  isReportTargetType,
  sanitizeNoticeReports,
  shouldAutoHideByReports,
} from './moderation';

test('validates supported report target types including campus notices', () => {
  assert.equal(isReportTargetType('YARD_MESSAGE'), true);
  assert.equal(isReportTargetType('CAMPUS_UPDATE'), true);
  assert.equal(isReportTargetType('USER'), true);
  assert.equal(isReportTargetType('CHAT_MESSAGE'), true);
  assert.equal(isReportTargetType('UNKNOWN_TYPE'), false);
  assert.equal(isReportTargetType(null), false);
});

test('validates supported admin moderation actions', () => {
  assert.equal(isAdminReportAction('DISMISS'), true);
  assert.equal(isAdminReportAction('RESOLVE'), true);
  assert.equal(isAdminReportAction('HIDE_CONTENT'), true);
  assert.equal(isAdminReportAction('RESTORE_CONTENT'), true);
  assert.equal(isAdminReportAction('REVOKE_BADGE'), true);
  assert.equal(isAdminReportAction('DELETE_DB'), false);
});

test('sanitizes and deduplicates notice reports per reporter and target', () => {
  const clean = sanitizeNoticeReports([
    {
      id: 'r1',
      reporterId: 'u1',
      targetId: 'n1',
      reason: 'Wrong info / inaccurate',
      details: 'Venue changed to Hall B',
      status: 'OPEN',
      createdAt: '2027-01-01T10:00:00.000Z',
    },
    {
      id: 'r2',
      reporterId: 'u1',
      targetId: 'n1',
      reason: 'Duplicate entry',
      status: 'OPEN',
      createdAt: '2027-01-01T10:05:00.000Z',
    },
    {
      id: 'r3',
      reporterId: 'u2',
      targetId: 'n1',
      reason: 'Fake news or rumor',
      status: 'INVALID_STATUS',
      createdAt: '2027-01-01T10:10:00.000Z',
    },
    {
      id: 'bad',
      reporterId: 'u3',
      targetId: 'n1',
      reason: 'x',
    },
  ]);

  assert.equal(clean.length, 2);
  assert.equal(clean[0].id, 'r1');
  assert.equal(clean[1].status, 'OPEN');
});

test('counts distinct open reporters and applies auto-hide threshold', () => {
  const entries = [
    { reporterId: 'u1', status: 'OPEN' },
    { reporterId: 'u2', status: 'OPEN' },
    { reporterId: 'u2', status: 'OPEN' },
    { reporterId: 'u3', status: 'DISMISSED' },
  ];
  const count = countDistinctOpenReporters(entries);
  assert.equal(count, 2);
  assert.equal(shouldAutoHideByReports(count), false);
  assert.equal(shouldAutoHideByReports(count + 1), true);
});

test('groups moderation reports with open and highest-count items first', () => {
  const grouped = groupModerationReports([
    {
      id: '1',
      reporterId: 'u1',
      targetType: 'YARD_MESSAGE',
      targetId: 'p1',
      reason: 'Spam or scam',
      details: null,
      status: 'DISMISSED',
      createdAt: '2027-01-01T12:00:00.000Z',
    },
    {
      id: '2',
      reporterId: 'u2',
      targetType: 'CAMPUS_UPDATE',
      targetId: 'n1',
      reason: 'Wrong info / inaccurate',
      details: null,
      status: 'OPEN',
      createdAt: '2027-01-01T10:00:00.000Z',
    },
    {
      id: '3',
      reporterId: 'u3',
      targetType: 'CAMPUS_UPDATE',
      targetId: 'n1',
      reason: 'Impersonating Course Rep',
      details: 'Not our rep',
      status: 'OPEN',
      createdAt: '2027-01-01T11:00:00.000Z',
    },
    {
      id: '4',
      reporterId: 'u4',
      targetType: 'USER',
      targetId: 'u99',
      reason: 'Harassment or abuse',
      details: null,
      status: 'OPEN',
      createdAt: '2027-01-01T11:30:00.000Z',
    },
  ]);

  assert.equal(grouped.length, 3);
  assert.equal(grouped[0].targetType, 'CAMPUS_UPDATE');
  assert.equal(grouped[0].distinctReporterCount, 2);
  assert.equal(grouped[0].openCount, 2);
  assert.equal(grouped[0].status, 'OPEN');
  assert.equal(grouped[1].targetType, 'USER');
  assert.equal(grouped[2].status, 'DISMISSED');
});
