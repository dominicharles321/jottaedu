import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultCampusRoomSpecs,
  findMissingCampusRoomSpecs,
  mergeThreadMessages,
  trimCachedMessages,
  type CacheableThreadBubble,
} from './chatCache';

function makeBubble(
  id: string,
  createdAt: string,
  overrides: Partial<CacheableThreadBubble> = {}
): CacheableThreadBubble {
  return {
    id,
    sender: 'them',
    author: 'ade',
    text: `Message ${id}`,
    time: '12:00 PM',
    createdAt,
    reactions: [],
    ...overrides,
  };
}

test('buildDefaultCampusRoomSpecs builds uni, dept, and national rooms', () => {
  const specs = buildDefaultCampusRoomSpecs('school-1', 'UNILAG', 'Computer Science');
  assert.equal(specs.length, 3);
  assert.deepEqual(
    specs.map((s) => s.slug),
    ['uni-unilag', 'dept-unilag-computer-science', 'campus-national-commons']
  );
});

test('findMissingCampusRoomSpecs returns empty array when all rooms exist', () => {
  const specs = buildDefaultCampusRoomSpecs('school-1', 'UNILAG', 'Public Health');
  const missing = findMissingCampusRoomSpecs(specs, [
    'uni-unilag',
    'dept-unilag-public-health',
    'campus-national-commons',
    'dm:a:b',
  ]);
  assert.equal(missing.length, 0);
});

test('findMissingCampusRoomSpecs returns only rooms not yet joined', () => {
  const specs = buildDefaultCampusRoomSpecs('school-1', 'OAU', 'Medicine');
  const missing = findMissingCampusRoomSpecs(specs, ['uni-oau', null, undefined]);
  assert.deepEqual(
    missing.map((s) => s.slug),
    ['dept-oau-medicine', 'campus-national-commons']
  );
});

test('mergeThreadMessages upgrades optimistic bubble and applies peer read state in delta mode', () => {
  const prev: CacheableThreadBubble[] = [
    makeBubble('m1', '2026-12-22T10:00:00.000Z', { sender: 'me', author: 'You', read: false }),
    makeBubble('temp-c1', '2026-12-22T10:01:00.000Z', {
      clientMessageId: 'c1',
      sender: 'me',
      author: 'You',
      pending: true,
    }),
  ];
  const incoming: CacheableThreadBubble[] = [
    makeBubble('m2', '2026-12-22T10:01:01.000Z', {
      clientMessageId: 'c1',
      sender: 'me',
      author: 'You',
      pending: false,
    }),
    makeBubble('m3', '2026-12-22T10:02:00.000Z'),
  ];

  const { messages, latestSettledCreatedAt } = mergeThreadMessages(prev, incoming, {
    delta: true,
    peerReadAtMs: Date.parse('2026-12-22T10:01:30.000Z'),
  });

  assert.equal(messages.length, 3);
  assert.equal(messages[0].read, true);
  assert.equal(messages[1].id, 'm2');
  assert.equal(messages[1].pending, false);
  assert.equal(messages[1].read, true);
  assert.equal(messages[2].id, 'm3');
  assert.equal(latestSettledCreatedAt, '2026-12-22T10:02:00.000Z');
});

test('mergeThreadMessages full refresh replaces stale cache while preserving still-pending bubbles', () => {
  const prev: CacheableThreadBubble[] = [
    makeBubble('stale-deleted', '2026-12-22T09:59:00.000Z'),
    makeBubble('temp-pending', '2026-12-22T10:05:00.000Z', {
      clientMessageId: 'c-pending',
      sender: 'me',
      author: 'You',
      pending: true,
    }),
  ];
  const incoming: CacheableThreadBubble[] = [
    makeBubble('m1', '2026-12-22T10:00:00.000Z'),
  ];

  const { messages, latestSettledCreatedAt } = mergeThreadMessages(prev, incoming, {
    delta: false,
    peerReadAtMs: 0,
  });

  assert.deepEqual(
    messages.map((m) => m.id),
    ['m1', 'temp-pending']
  );
  assert.equal(latestSettledCreatedAt, '2026-12-22T10:00:00.000Z');
});

test('trimCachedMessages strips pending/failed messages and keeps latest N', () => {
  const items: CacheableThreadBubble[] = [
    makeBubble('1', '2026-12-22T10:00:00.000Z'),
    makeBubble('2', '2026-12-22T10:01:00.000Z', { pending: true }),
    makeBubble('3', '2026-12-22T10:02:00.000Z'),
    makeBubble('4', '2026-12-22T10:03:00.000Z'),
  ];

  const trimmed = trimCachedMessages(items, 2);
  assert.deepEqual(
    trimmed.map((m) => m.id),
    ['3', '4']
  );
});
