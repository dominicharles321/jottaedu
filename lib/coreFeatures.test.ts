import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { getDefaultLectureSections, getLectureDepthConfig } from './ai/contentPipeline';
import { formatCampusTickerMeta, shouldShowDmToast, type UnreadMessagePreview } from './yard/dmToast';
import { buildWebPushRequest, parsePushSubscriptionInput } from './webPush';
import {
  decodeStoragePointer,
  encodeStoragePointer,
  isExternalPointer,
  optimizeCloudinaryImageUrl,
  resolveStorageBackend,
} from './objectStorage';
import { parseByteRange } from './httpRange';
import { parseStoredPaymentProof, sanitizeReceiptSessionId } from './paymentProof';
import {
  buildTtsCacheKey,
  checkNonPassDailyQuota,
  normalizeSpeechTextForCache,
} from './ttsCache';
import { evaluateBlitzEligibility } from './blitzRules';
import { checkTextModeration, shouldAutoHideByReports } from './moderation';
import {
  formatProfilePhotoModerationError,
  parseImageModerationVerdict,
  parseProfilePhotoModerationVerdict,
} from './imageModeration';
import { AiServiceError } from './ai/aiService';
import {
  canSendInDmState,
  checkMonthlyDmQuota,
  classifyDmScope,
  MONTHLY_INTER_SCHOOL_DM_LIMIT,
  MONTHLY_SAME_SCHOOL_DM_LIMIT,
  recordTargetInQuota,
  sortPeopleByProximity,
} from './yard/dmRules';
import { hasDisallowedLinkOrPhone, isAllowedPushEndpoint } from './security';
import { buildCourseAssessments } from './reader/assessments';
import { buildTopicSpeechChunks, stripMarkdownForSpeech } from './reader/speechPages';
import {
  computeNextDmPollDelayMs,
  DM_POLL_MAX_MS,
  DM_POLL_MIN_MS,
  encodeImageContent,
  encodeVoiceContent,
  formatMessagePreview,
  formatReplyPreview,
  isReservedMediaToken,
  parseImageContent,
} from './yard/chatFormat';
import {
  decryptChatContent,
  encryptChatContent,
  isEncryptedChatContent,
} from './yard/chatCrypto';
import {
  clearUserTyping,
  getActiveTypers,
  setUserTyping,
} from './yard/chatState';
import { mergeThreadMessages, type CacheableThreadBubble } from './yard/chatCache';
import {
  appendOptimisticReply,
  removeOptimisticBubble,
  removeOptimisticPost,
  removeOptimisticReply,
  replaceOptimisticBubble,
  replaceOptimisticPost,
  replaceOptimisticReply,
} from './yard/optimisticQueue';
import type { ChatMessage } from '../components/shell/types';
import {
  buildChalkboardStepSpeech,
  extractStepsSpeechText,
  parseFadedPractice,
  parsePauseWhy,
  parseWorkedSteps,
} from './reader/lectureBlocks';
import {
  extractMissingColumnName,
  extractPrismaErrorCode,
  mapAdminCourseError,
} from './admin/courseErrors';
import { isMissingCourseDepartmentError } from './admin/createCourseCompat';
import {
  createEmptyDailyStats,
  mergeQuotaStats,
  orderKeysWithCooldown,
  type KeyCooldownState,
} from './ai/quotaTracker';
import {
  computeBatchJobProgressPercent,
  formatBatchCompletionMessage,
  formatJobPillHeadline,
  isRetryableAiStatus,
  type AiWriterJob,
} from './admin/aiWriterJobs';
import { collectYardAuthorRefs } from './yard/authorAvatars';
import { db } from './db';

test('objectStorage pointer encoding and decoding roundtrips safely', () => {
  const ptr = encodeStoragePointer({
    backend: 's3',
    key: 'yard-images/sample.jpg',
    url: 'https://cdn.example.com/yard-images/sample.jpg',
  });
  assert.equal(isExternalPointer(ptr), true);
  assert.equal(isExternalPointer('dGVzdA=='), false);

  const decoded = decodeStoragePointer(ptr);
  assert.deepEqual(decoded, {
    backend: 's3',
    key: 'yard-images/sample.jpg',
    url: 'https://cdn.example.com/yard-images/sample.jpg',
  });

  // Malformed or invalid backend returns null
  assert.equal(decodeStoragePointer('ext://{"backend":"bad","key":"x"}'), null);
  assert.equal(decodeStoragePointer('plain-base64'), null);
});

test('ttsCache keys normalize whitespace and track voice/model/style changes', () => {
  assert.equal(
    normalizeSpeechTextForCache('  Hello   world \n today  '),
    'Hello world today'
  );

  const k1 = buildTtsCacheKey('Hello  world', {
    voice: 'Kore',
    model: 'gemini-3.8-flash-lite-tts',
    style: 'Warm tutor',
  });
  const k2 = buildTtsCacheKey('Hello world', {
    voice: 'Kore',
    model: 'gemini-3.8-flash-lite-tts',
    style: 'Warm tutor',
  });
  const kDifferentVoice = buildTtsCacheKey('Hello world', {
    voice: 'Puck',
    model: 'gemini-3.8-flash-lite-tts',
    style: 'Warm tutor',
  });
  assert.equal(k1, k2);
  assert.notEqual(k1, kDifferentVoice);
});

test('ttsCache non-Pass daily quota enforces cap while admins & Pass holders bypass', () => {
  assert.equal(
    checkNonPassDailyQuota({ isAdmin: false, hasActivePass: false, usedToday: 14, limit: 15 })
      .allowed,
    true
  );
  assert.equal(
    checkNonPassDailyQuota({ isAdmin: false, hasActivePass: false, usedToday: 15, limit: 15 })
      .allowed,
    false
  );
  assert.equal(
    checkNonPassDailyQuota({ isAdmin: false, hasActivePass: true, usedToday: 99, limit: 15 })
      .allowed,
    true
  );
  assert.equal(
    checkNonPassDailyQuota({ isAdmin: true, hasActivePass: false, usedToday: 99, limit: 15 })
      .allowed,
    true
  );
});

test('blitzRules prevent anonymous or duplicate school point farming', () => {
  const anonCorrect = evaluateBlitzEligibility({
    userId: null,
    hasProfile: false,
    alreadyPlayedInDb: false,
    isCorrect: true,
  });
  assert.equal(anonCorrect.canAwardSchoolPoints, false);
  assert.equal(anonCorrect.schoolPointsDelta, 0);
  assert.equal(anonCorrect.requiresSignInForPoints, true);

  const replayCorrect = evaluateBlitzEligibility({
    userId: 'user-1',
    hasProfile: true,
    alreadyPlayedInDb: true,
    isCorrect: true,
  });
  assert.equal(replayCorrect.canAwardSchoolPoints, false);
  assert.equal(replayCorrect.schoolPointsDelta, 0);

  const validFirstPlay = evaluateBlitzEligibility({
    userId: 'user-1',
    hasProfile: true,
    alreadyPlayedInDb: false,
    isCorrect: true,
  });
  assert.equal(validFirstPlay.canAwardSchoolPoints, true);
  assert.equal(validFirstPlay.schoolPointsDelta > 0, true);
});

test('moderation blocks links, scam phrases, repeated spam, and auto-quarantines at threshold', () => {
  assert.equal(checkTextModeration('Study group meeting at faculty hall 4pm').allowed, true);
  assert.equal(checkTextModeration('Join https://bad.link now').allowed, false);
  assert.equal(checkTextModeration('DM for leaked WAEC runs fast').allowed, false);
  assert.equal(checkTextModeration('aaaaaaaaaaaaaaaaaa').allowed, false);

  assert.equal(shouldAutoHideByReports(2), false);
  assert.equal(shouldAutoHideByReports(3), true);
});

test('buildCourseAssessments extracts practice MCQs, inline checks, and flashcards cleanly', () => {
  const pack = buildCourseAssessments([
    {
      id: 'topic-1',
      title: 'Concord Rules',
      chapter: 'Module 1',
      gistSummary: '- Singular subjects take singular verbs\n- Indefinite pronouns like each are singular',
      content: [
        'Simple: Think of subject and verb like matching shoes.',
        'Academic: Grammatical concord mandates number agreement between head noun and finite verb.',
        'Exam Lens: Watch out for intervening prepositional phrases.',
        '```check',
        'question: Each of the boys ___ ready.',
        'A) are',
        'B) is',
        'C) were',
        'D) have been',
        'Answer: B',
        'Why: Each is singular.',
        '```',
        '## Practice Questions',
        'Q1. Neither Obi nor Ada ___ coming.',
        'A) is',
        'B) are',
        'C) were',
        'D) be',
        'Answer: A',
        'Why: Singular subjects joined by neither/nor take a singular verb.',
      ].join('\n'),
    },
  ]);

  assert.equal(pack.questions.length, 2);
  assert.equal(pack.questions[0].source, 'mcq');
  assert.equal(pack.questions[1].source, 'check');
  assert.equal(pack.flashcards.length, 4);
  assert.equal(pack.flashcards[0].tag, '60s Gist');
});

test('buildTopicSpeechChunks strips markdown/math consistently for pre-publish audio warming', () => {
  const chunks = buildTopicSpeechChunks({
    title: 'Quadratic Equations',
    gistSummary: '- Solve with the formula',
    content: [
      '## Standard Form',
      'Every quadratic uses **ax^2 + bx + c = 0** and the fraction $\\frac{-b}{2a}$.',
      '## Practice',
      'Compute $\\sqrt{16}$ quickly.',
    ].join('\n\n'),
  });

  assert.ok(chunks.length >= 2);
  assert.equal(chunks[0].pageNumber, 1);
  assert.ok(chunks.some((c) => c.text.includes('over 2a')));
  assert.equal(
    stripMarkdownForSpeech('**Bold** and $\\frac{1}{2}$'),
    'Bold and 1 over 2'
  );
});

test('formatReplyPreview handles text, truncation, voice notes, photos, and deleted messages', () => {
  assert.deepEqual(formatReplyPreview('See you at Main Lib 4pm'), {
    text: 'See you at Main Lib 4pm',
    isVoice: false,
    isImage: false,
    isDeleted: false,
  });

  const voice = encodeVoiceContent('media_12345678', 18);
  assert.deepEqual(formatReplyPreview(voice), {
    text: 'Voice note (0:18)',
    isVoice: true,
    isImage: false,
    isDeleted: false,
  });

  const photo = encodeImageContent('img_12345678');
  assert.deepEqual(formatReplyPreview(photo), {
    text: 'Photo',
    isVoice: false,
    isImage: true,
    isDeleted: false,
  });
  assert.equal(formatMessagePreview(photo), 'Photo');
  assert.deepEqual(parseImageContent(photo), { mediaId: 'img_12345678' });
  assert.equal(isReservedMediaToken(photo), true);
  assert.equal(isReservedMediaToken(voice), true);
  assert.equal(isReservedMediaToken('normal message'), false);

  assert.deepEqual(formatReplyPreview('secret', true), {
    text: 'Message deleted',
    isVoice: false,
    isImage: false,
    isDeleted: true,
  });

  const long = formatReplyPreview('A'.repeat(140));
  assert.equal(long.text.endsWith('…'), true);
  assert.ok(long.text.length <= 98);
});

test('split storage routes images to Cloudinary and audio/TTS to Vercel Blob when both are configured', () => {
  const prev = {
    s3b: process.env.S3_BUCKET,
    s3k: process.env.S3_ACCESS_KEY_ID,
    s3s: process.env.S3_SECRET_ACCESS_KEY,
    blob: process.env.BLOB_READ_WRITE_TOKEN,
    cn: process.env.CLOUDINARY_CLOUD_NAME,
    ck: process.env.CLOUDINARY_API_KEY,
    cs: process.env.CLOUDINARY_API_SECRET,
  };
  try {
    delete process.env.S3_BUCKET;
    delete process.env.S3_ACCESS_KEY_ID;
    delete process.env.S3_SECRET_ACCESS_KEY;
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test';
    process.env.CLOUDINARY_CLOUD_NAME = 'demo';
    process.env.CLOUDINARY_API_KEY = '12345';
    process.env.CLOUDINARY_API_SECRET = 'secret';

    assert.equal(resolveStorageBackend('image'), 'cloudinary');
    assert.equal(resolveStorageBackend('audio'), 'vercel_blob');
  } finally {
    if (prev.s3b === undefined) delete process.env.S3_BUCKET; else process.env.S3_BUCKET = prev.s3b;
    if (prev.s3k === undefined) delete process.env.S3_ACCESS_KEY_ID; else process.env.S3_ACCESS_KEY_ID = prev.s3k;
    if (prev.s3s === undefined) delete process.env.S3_SECRET_ACCESS_KEY; else process.env.S3_SECRET_ACCESS_KEY = prev.s3s;
    if (prev.blob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = prev.blob;
    if (prev.cn === undefined) delete process.env.CLOUDINARY_CLOUD_NAME; else process.env.CLOUDINARY_CLOUD_NAME = prev.cn;
    if (prev.ck === undefined) delete process.env.CLOUDINARY_API_KEY; else process.env.CLOUDINARY_API_KEY = prev.ck;
    if (prev.cs === undefined) delete process.env.CLOUDINARY_API_SECRET; else process.env.CLOUDINARY_API_SECRET = prev.cs;
  }

  assert.equal(
    optimizeCloudinaryImageUrl('https://res.cloudinary.com/demo/image/upload/v1/yard-images/pic.jpg'),
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/yard-images/pic.jpg'
  );
  assert.equal(
    optimizeCloudinaryImageUrl('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/yard-images/pic.jpg'),
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/yard-images/pic.jpg'
  );
});

test('parseByteRange handles valid, open-ended, suffix, and unsatisfiable HTTP Range headers', () => {
  assert.deepEqual(parseByteRange('bytes=0-99', 500), { start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=100-', 500), { start: 100, end: 499 });
  assert.deepEqual(parseByteRange('bytes=-50', 500), { start: 450, end: 499 });
  assert.equal(parseByteRange('bytes=500-600', 500), 'unsatisfiable');
  assert.equal(parseByteRange('bytes=200-100', 500), 'unsatisfiable');
  assert.equal(parseByteRange(null, 500), null);
});

test('paymentProof sanitizes session IDs and validates stored receipt pointers', () => {
  assert.equal(sanitizeReceiptSessionId('  0000142501  \n  9928  '), '0000142501 9928');
  assert.equal(sanitizeReceiptSessionId('   '), null);
  assert.equal(sanitizeReceiptSessionId('X'.repeat(140))?.length, 100);

  assert.deepEqual(
    parseStoredPaymentProof({
      sessionId: 'NIP-123456',
      receiptMediaId: 'media_abc12345',
      submittedAt: '2026-12-23T00:00:00.000Z',
    }),
    {
      sessionId: 'NIP-123456',
      receiptMediaId: 'media_abc12345',
      submittedAt: '2026-12-23T00:00:00.000Z',
    }
  );
  assert.equal(parseStoredPaymentProof({ sessionId: '', receiptMediaId: 'bad!' }), null);
});

test('hasDisallowedLinkOrPhone blocks obfuscated links and formatted phone numbers without breaking normal text', () => {
  assert.equal(hasDisallowedLinkOrPhone('080 3123 4567'), true);
  assert.equal(hasDisallowedLinkOrPhone('0803-123-4567'), true);
  assert.equal(hasDisallowedLinkOrPhone('+234 803 123 4567'), true);
  assert.equal(hasDisallowedLinkOrPhone('Call me on (0803) 456 7890'), true);
  assert.equal(hasDisallowedLinkOrPhone('wa . me/2348031234567'), true);
  assert.equal(hasDisallowedLinkOrPhone('t . me/examruns'), true);
  assert.equal(hasDisallowedLinkOrPhone('bit.ly/3abc12'), true);
  assert.equal(hasDisallowedLinkOrPhone('linktr.ee/campusplug'), true);
  assert.equal(hasDisallowedLinkOrPhone('check example.io/guide'), true);
  assert.equal(hasDisallowedLinkOrPhone('Chapter 2 page 14 for GST 101'), false);
  assert.equal(hasDisallowedLinkOrPhone('2025/2026 session fee is 5000 naira'), false);
  assert.equal(hasDisallowedLinkOrPhone('Wait. App is slow today'), false);
});

test('parseImageModerationVerdict handles blocked, allowed, fenced, and malformed responses', () => {
  assert.deepEqual(
    parseImageModerationVerdict('{"blocked": true, "reason": "Contains phone number"}'),
    { allowed: false, reason: 'Contains phone number' }
  );
  assert.deepEqual(
    parseImageModerationVerdict('```json\n{"blocked": false, "reason": ""}\n```'),
    { allowed: true }
  );
  assert.equal(
    parseImageModerationVerdict('Sorry, "blocked": true detected').allowed,
    false
  );
  assert.deepEqual(parseImageModerationVerdict('not valid json at all'), { allowed: true });
});

test('typing indicator TTL store tracks active peer typers and expires cleanly', () => {
  const convId = 'conv-typing-test';
  setUserTyping(convId, 'user-a', 'Tobi', 1000);
  setUserTyping(convId, 'user-b', 'Zainab', 2000);

  assert.deepEqual(getActiveTypers(convId, 'user-a', 3000), ['Zainab']);
  assert.deepEqual(getActiveTypers(convId, 'user-c', 6500), ['Zainab']);
  assert.deepEqual(getActiveTypers(convId, 'user-c', 7500), []);

  setUserTyping(convId, 'user-a', 'Tobi', 8000);
  clearUserTyping(convId, 'user-a');
  assert.deepEqual(getActiveTypers(convId, 'user-b', 8100), []);
});

test('chatCrypto encrypts messages at rest with per-conversation AAD and skips media tokens', () => {
  const prevKey = process.env.CHAT_ENCRYPTION_KEY;
  process.env.CHAT_ENCRYPTION_KEY = 'unit-test-chat-secret-key-material-32bytes';
  try {
    const convA = 'conv-alpha-123';
    const convB = 'conv-beta-456';
    const sample = 'Meet at Faculty Hall 4pm 📚';

    const encrypted = encryptChatContent(convA, sample);
    assert.equal(isEncryptedChatContent(encrypted), true);
    assert.equal(encrypted.includes('Faculty Hall'), false);
    assert.equal(decryptChatContent(convA, encrypted), sample);

    // Different conversation ID cannot decrypt (key + AAD bound)
    assert.equal(decryptChatContent(convB, encrypted), '[Message could not be verified]');

    // Tampered ciphertext fails authentication cleanly
    const parts = encrypted.split(':');
    const tamperedCt = parts[4].slice(0, -2) + (parts[4].endsWith('AA') ? 'BB' : 'AA');
    const tampered = [...parts.slice(0, 4), tamperedCt].join(':');
    assert.equal(decryptChatContent(convA, tampered), '[Message could not be verified]');

    // Legacy plaintext rows and media tokens pass through unchanged
    assert.equal(decryptChatContent(convA, 'Legacy plaintext msg'), 'Legacy plaintext msg');
    const voiceTok = encodeVoiceContent('media_99887766', 12);
    const imgTok = encodeImageContent('img_99887766');
    assert.equal(encryptChatContent(convA, voiceTok), voiceTok);
    assert.equal(encryptChatContent(convA, imgTok), imgTok);
  } finally {
    if (prevKey === undefined) delete process.env.CHAT_ENCRYPTION_KEY;
    else process.env.CHAT_ENCRYPTION_KEY = prevKey;
  }
});

test('isAllowedPushEndpoint allows legitimate push services and blocks SSRF targets', () => {
  assert.equal(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123'), true);
  assert.equal(isAllowedPushEndpoint('https://android.googleapis.com/gcm/send/xyz'), true);
  assert.equal(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/tok'), true);
  assert.equal(isAllowedPushEndpoint('https://web.push.apple.com/Q123'), true);
  assert.equal(isAllowedPushEndpoint('https://wns2-db3p.notify.windows.com/w/?token=1'), true);

  assert.equal(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
  assert.equal(isAllowedPushEndpoint('https://127.0.0.1/hook'), false);
  assert.equal(isAllowedPushEndpoint('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedPushEndpoint('https://localhost/push'), false);
  assert.equal(isAllowedPushEndpoint('https://[::1]/push'), false);
  assert.equal(isAllowedPushEndpoint('https://evil.example.com/push'), false);
  assert.equal(isAllowedPushEndpoint('https://evil-fcm.googleapis.com/send'), false);
  assert.equal(isAllowedPushEndpoint('https://push.apple.com/send'), false);
  assert.equal(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/send'), false);
  assert.equal(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/send'), false);
});

test('computeNextDmPollDelayMs backs off when idle, caps at 20s, and resets on activity', () => {
  const step1 = computeNextDmPollDelayMs(DM_POLL_MIN_MS, false);
  assert.equal(step1, 6_000);
  const step2 = computeNextDmPollDelayMs(step1, false);
  assert.equal(step2, 9_000);
  const step3 = computeNextDmPollDelayMs(step2, false);
  assert.equal(step3, 13_500);
  const step4 = computeNextDmPollDelayMs(step3, false);
  assert.equal(step4, DM_POLL_MAX_MS);
  assert.equal(computeNextDmPollDelayMs(step4, false), DM_POLL_MAX_MS);
  assert.equal(computeNextDmPollDelayMs(DM_POLL_MAX_MS, true), DM_POLL_MIN_MS);
});

test('mergeThreadMessages removes deletedIds cleanly during delta polling syncs', () => {
  const makeMsg = (id: string, createdAt: string): CacheableThreadBubble => ({
    id,
    sender: 'them',
    author: 'Ada',
    text: `Message ${id}`,
    time: '10:00',
    createdAt,
    reactions: [],
  });
  const prev = [
    makeMsg('m1', '2026-12-23T10:00:00.000Z'),
    makeMsg('m2', '2026-12-23T10:01:00.000Z'),
  ];
  const incoming = [makeMsg('m3', '2026-12-23T10:02:00.000Z')];
  const merged = mergeThreadMessages(prev, incoming, {
    delta: true,
    peerReadAtMs: 0,
    deletedIds: ['m2'],
  });
  assert.deepEqual(
    merged.messages.map((m) => m.id),
    ['m1', 'm3']
  );
  assert.equal(merged.latestSettledCreatedAt, '2026-12-23T10:02:00.000Z');
});

test('lectureBlocks parse worked steps, faded guided practice, pause-why, and speech extraction cleanly', () => {
  const stepsRaw = [
    'title: Worked Example — Derivative of x^3',
    'problem: Find the rate of change of $x^3$.',
    '- Bring the exponent down | Move the 3 to the front as a multiplier. | $3 \\cdot x^3$',
    '- Drop the old exponent by 1 | Subtract 1 from 3 to get the new power. | $3x^2$',
    'answer: $3x^2$',
  ].join('\n');

  const steps = parseWorkedSteps(stepsRaw);
  assert.ok(steps);
  assert.equal(steps.title, 'Worked Example — Derivative of x^3');
  assert.equal(steps.steps.length, 2);
  assert.equal(steps.steps[0].work, '$3 \\cdot x^3$');
  assert.equal(steps.answer, '$3x^2$');

  const speech = stripMarkdownForSpeech(`\`\`\`steps\n${stepsRaw}\n\`\`\``);
  assert.ok(speech.includes('Move the 3 to the front as a multiplier'));
  assert.ok(extractStepsSpeechText(stepsRaw).includes('Final answer:'));

  const fadedRaw = [
    'title: Finish the Last Step',
    'setup: We already brought the 4 down in front of 5x.',
    'given: $5 \\cdot 4 \\cdot x^{4-1}$',
    'prompt: What is the simplified answer?',
    'A) $20x^4$',
    'B) $20x^3$',
    'C) $9x^3$',
    'D) $5x^3$',
    'Answer: B',
    'Why: 5 times 4 gives 20, and 4 minus 1 leaves 3.',
  ].join('\n');

  const faded = parseFadedPractice(fadedRaw);
  assert.ok(faded);
  assert.equal(faded.answer, 1);
  assert.equal(faded.options[1], '$20x^3$');

  const pauseWhy = parsePauseWhy(
    'Pause & Why: Why does a flat number have zero rate of change? | Because a constant never changes as x moves.'
  );
  assert.equal(pauseWhy.question, 'Why does a flat number have zero rate of change?');
  assert.equal(pauseWhy.reason, 'Because a constant never changes as x moves.');

  const stepLine = buildChalkboardStepSpeech(steps.steps[1], 1, 2, steps.answer);
  assert.ok(stepLine.startsWith('Step 2 of 2:'));
  assert.ok(stepLine.includes('On the board:'));
  assert.ok(stepLine.includes('Final result:'));
});

test('initial mock store starts with zero pre-written courses and supports startsWith cleanup', async () => {
  const initialCount = await db.course.count();
  assert.equal(initialCount, 0);

  await db.systemSetting.upsert({
    where: { key: 'course_meta:temp-1' },
    create: { key: 'course_meta:temp-1', value: { department: 'Mathematics' } },
    update: { value: { department: 'Mathematics' } },
  });
  await db.systemSetting.upsert({
    where: { key: 'site_voice' },
    create: { key: 'site_voice', value: { voice: 'Kore' } },
    update: { value: { voice: 'Kore' } },
  });

  const deleted = await db.systemSetting.deleteMany({
    where: { key: { startsWith: 'course_meta:' } },
  });
  assert.equal(deleted.count, 1);

  const kept = await db.systemSetting.findUnique({ where: { key: 'site_voice' } });
  assert.ok(kept);
  await db.systemSetting.deleteMany({ where: { key: 'site_voice' } });
});

test('optimisticQueue replaces and rolls back DM bubbles, public posts, and replies cleanly', () => {
  const pendingBubble: CacheableThreadBubble = {
    id: 'temp-cm-1',
    clientMessageId: 'cm-1',
    sender: 'me',
    author: 'You',
    text: '[Image]',
    isImage: true,
    imageUrl: 'blob:local-1',
    time: '10:00 AM',
    createdAt: '2026-12-23T10:00:00.000Z',
    reactions: [],
    pending: true,
  };
  const confirmedBubble: CacheableThreadBubble = {
    ...pendingBubble,
    id: 'db-msg-99',
    imageUrl: '/api/yard/media/img-99',
    pending: false,
  };

  const swappedBubbles = replaceOptimisticBubble([pendingBubble], 'cm-1', confirmedBubble);
  assert.equal(swappedBubbles.length, 1);
  assert.equal(swappedBubbles[0].id, 'db-msg-99');
  assert.equal(swappedBubbles[0].pending, false);

  // Deduplicates when polling already delivered confirmed message before swap
  const dedupedBubbles = replaceOptimisticBubble(
    [pendingBubble, confirmedBubble],
    'cm-1',
    confirmedBubble
  );
  assert.deepEqual(
    dedupedBubbles.map((m) => m.id),
    ['db-msg-99']
  );

  // Clean rollback on failure
  assert.deepEqual(removeOptimisticBubble([pendingBubble], 'cm-1'), []);

  const makePost = (id: string, pending = false): ChatMessage => ({
    id,
    nickname: 'Tobi',
    school: 'UNILAG',
    level: '100L',
    isFounding: false,
    text: `Post ${id}`,
    time: 'Just now',
    scope: 'UNILAG',
    likes: 0,
    hasLiked: false,
    replies: [],
    replyCount: 0,
    pending,
  });

  const pendingPost = makePost('temp-yard-1', true);
  const confirmedPost = makePost('post-42', false);
  const replacedPosts = replaceOptimisticPost([pendingPost, makePost('post-1')], 'temp-yard-1', confirmedPost);
  assert.deepEqual(
    replacedPosts.map((p) => p.id),
    ['post-42', 'post-1']
  );
  assert.deepEqual(
    removeOptimisticPost([pendingPost, makePost('post-1')], 'temp-yard-1').map((p) => p.id),
    ['post-1']
  );

  // Reply optimistic append, replace, and rollback update both replies and replyCount
  const baseParent = makePost('parent-1');
  const pendingReply = makePost('temp-reply-1', true);
  const confirmedReply = makePost('reply-77', false);

  const withReply = appendOptimisticReply([baseParent], 'parent-1', pendingReply);
  assert.equal(withReply[0].replyCount, 1);
  assert.equal(withReply[0].replies[0].id, 'temp-reply-1');

  const withConfirmedReply = replaceOptimisticReply(withReply, 'parent-1', 'temp-reply-1', confirmedReply);
  assert.equal(withConfirmedReply[0].replyCount, 1);
  assert.equal(withConfirmedReply[0].replies[0].id, 'reply-77');

  const rolledBackReply = removeOptimisticReply(withReply, 'parent-1', 'temp-reply-1');
  assert.equal(rolledBackReply[0].replyCount, 0);
  assert.equal(rolledBackReply[0].replies.length, 0);
});

test('dmRules classifies scopes, enforces monthly quotas, and sorts students by proximity', () => {
  const viewer = { schoolId: 'unilag', department: 'Computer Science' };

  assert.equal(
    classifyDmScope(viewer, { schoolId: 'unilag', department: '  computer   science ' }),
    'same_department'
  );
  assert.equal(
    classifyDmScope(viewer, { schoolId: 'unilag', department: 'Economics' }),
    'same_school'
  );
  assert.equal(
    classifyDmScope(viewer, { schoolId: 'unilag', department: '' }),
    'same_school'
  );
  assert.equal(
    classifyDmScope(viewer, { schoolId: 'ui', department: 'Computer Science' }),
    'inter_school'
  );

  // Same department is unlimited
  const fullQuota = {
    sameSchoolTargetIds: Array.from({ length: MONTHLY_SAME_SCHOOL_DM_LIMIT }, (_, i) => `s${i}`),
    interSchoolTargetIds: Array.from({ length: MONTHLY_INTER_SCHOOL_DM_LIMIT }, (_, i) => `o${i}`),
  };
  assert.equal(checkMonthlyDmQuota('same_department', fullQuota, 'dept-peer').allowed, true);
  assert.equal(checkMonthlyDmQuota('same_school', fullQuota, 'new-school-peer').allowed, false);
  // Already-counted target does not get double-blocked
  assert.equal(checkMonthlyDmQuota('same_school', fullQuota, 's0').allowed, true);
  assert.equal(checkMonthlyDmQuota('inter_school', fullQuota, 'new-other-peer').allowed, false);
  assert.equal(checkMonthlyDmQuota('inter_school', fullQuota, 'o1').allowed, true);

  // Recording deduplicates and ignores same-department peers
  const fresh = { sameSchoolTargetIds: [] as string[], interSchoolTargetIds: [] as string[] };
  const afterDept = recordTargetInQuota('same_department', fresh, 'd1');
  assert.deepEqual(afterDept, fresh);
  const afterSchool = recordTargetInQuota(
    'same_school',
    recordTargetInQuota('same_school', fresh, 's1'),
    's1'
  );
  assert.deepEqual(afterSchool.sameSchoolTargetIds, ['s1']);

  const sorted = sortPeopleByProximity(
    [
      { schoolId: 'ui', department: 'Computer Science', nickname: 'Zara' },
      { schoolId: 'unilag', department: 'Law', nickname: 'Bola' },
      { schoolId: 'unilag', department: 'computer science', nickname: 'Ada' },
    ],
    viewer
  );
  assert.deepEqual(
    sorted.map((p) => p.nickname),
    ['Ada', 'Bola', 'Zara']
  );
  assert.deepEqual(
    sorted.map((p) => p.dmScope),
    ['same_department', 'same_school', 'inter_school']
  );
});

test('canSendInDmState enforces 1 intro text on pending requests and blocks media/rejected threads', () => {
  const pending = {
    status: 'PENDING' as const,
    requestedById: 'alice',
    recipientId: 'bob',
    updatedAt: '2026-12-24T00:00:00.000Z',
  };
  assert.equal(canSendInDmState({ state: pending, senderId: 'alice', senderMessageCount: 0, kind: 'text' }).allowed, true);
  assert.equal(canSendInDmState({ state: pending, senderId: 'alice', senderMessageCount: 1, kind: 'text' }).allowed, false);
  assert.equal(canSendInDmState({ state: pending, senderId: 'alice', senderMessageCount: 0, kind: 'image' }).allowed, false);
  assert.equal(canSendInDmState({ state: pending, senderId: 'alice', senderMessageCount: 0, kind: 'voice' }).allowed, false);
  assert.equal(canSendInDmState({ state: pending, senderId: 'bob', senderMessageCount: 0, kind: 'text' }).allowed, false);

  const accepted = { ...pending, status: 'ACCEPTED' as const };
  assert.equal(canSendInDmState({ state: accepted, senderId: 'alice', senderMessageCount: 5, kind: 'image' }).allowed, true);
  assert.equal(canSendInDmState({ state: accepted, senderId: 'bob', senderMessageCount: 0, kind: 'voice' }).allowed, true);
  assert.equal(canSendInDmState({ state: null, senderId: 'bob', senderMessageCount: 0, kind: 'text' }).allowed, true);

  const rejected = { ...pending, status: 'REJECTED' as const };
  assert.equal(canSendInDmState({ state: rejected, senderId: 'alice', senderMessageCount: 0, kind: 'text' }).allowed, false);
  assert.equal(canSendInDmState({ state: rejected, senderId: 'bob', senderMessageCount: 0, kind: 'text' }).allowed, false);
});

test('parseProfilePhotoModerationVerdict blocks gore/NSFW and fails closed on unparseable output', () => {
  assert.deepEqual(
    parseProfilePhotoModerationVerdict('{"blocked": true, "reason": "Graphic gore detected"}'),
    { allowed: false, reason: 'Graphic gore detected' }
  );
  assert.deepEqual(
    parseProfilePhotoModerationVerdict('```json\n{"blocked": true, "reason": "Explicit sexual content"}\n```'),
    { allowed: false, reason: 'Explicit sexual content' }
  );
  assert.deepEqual(
    parseProfilePhotoModerationVerdict('{"blocked": false, "reason": ""}'),
    { allowed: true }
  );
  // Malformed response fails closed for profile photos
  assert.equal(parseProfilePhotoModerationVerdict('unexpected error prose').allowed, false);
});

test('formatProfilePhotoModerationError returns actionable reason per AI error code', () => {
  assert.match(
    formatProfilePhotoModerationError(new AiServiceError('QUOTA_EXCEEDED', 'busy', 429)),
    /quota reached/i
  );
  assert.match(
    formatProfilePhotoModerationError(new AiServiceError('INVALID_KEY', 'bad key', 503)),
    /server AI key issue/i
  );
  assert.match(
    formatProfilePhotoModerationError(new AiServiceError('TIMEOUT', 'slow', 504)),
    /timed out/i
  );
  assert.match(
    formatProfilePhotoModerationError(new AiServiceError('EMPTY_RESPONSE', 'empty', 502)),
    /clearer JPEG or PNG/i
  );
  assert.match(
    formatProfilePhotoModerationError(new Error('network blip')),
    /Could not verify this photo right now/i
  );
});

test('mapAdminCourseError translates Prisma errors into actionable HTTP statuses and messages', () => {
  assert.equal(extractPrismaErrorCode({ code: 'P2002' }), 'P2002');
  assert.equal(extractPrismaErrorCode(new Error('plain error')), null);

  assert.equal(
    extractMissingColumnName({
      code: 'P2022',
      meta: { column: 'Course.department' },
    }),
    'Course.department'
  );
  assert.equal(
    extractMissingColumnName(new Error('column "Course"."specialInstructions" does not exist')),
    'specialInstructions'
  );

  assert.deepEqual(mapAdminCourseError({ code: 'P2002' }, 'Could not create the course.'), {
    status: 409,
    error: 'A course with that code already exists.',
    code: 'P2002',
  });
  assert.equal(mapAdminCourseError({ code: 'P2003' }, 'Fallback').status, 400);
  assert.equal(mapAdminCourseError({ code: 'P2025' }, 'Fallback').status, 404);
  const drift = mapAdminCourseError(
    { code: 'P2022', meta: { column: 'Course.department' } },
    'Could not create the course.'
  );
  assert.equal(drift.status, 500);
  assert.ok(drift.error.includes('Course.department'));
  const unknown = mapAdminCourseError({ code: 'P9999' }, 'Could not create the course.');
  assert.equal(unknown.status, 500);
  assert.ok(unknown.error.includes('P9999'));

  // Raw SQL constraint errors (P2010 wrapping Postgres codes)
  assert.deepEqual(
    mapAdminCourseError({ code: 'P2010', meta: { code: '23505' } }, 'Could not create the course.'),
    {
      status: 409,
      error: 'A course with that code already exists.',
      code: 'P2002',
    }
  );
  assert.equal(
    mapAdminCourseError({ code: 'P2010', meta: { code: '23503' } }, 'Fallback').status,
    400
  );

  // Missing Course.department detector
  assert.equal(
    isMissingCourseDepartmentError({ code: 'P2022', meta: { column: 'Course.department' } }),
    true
  );
  assert.equal(
    isMissingCourseDepartmentError({ code: 'P2022', meta: { column: 'Course.otherColumn' } }),
    false
  );
  assert.equal(
    isMissingCourseDepartmentError({ code: 'P2002', meta: { column: 'Course.department' } }),
    false
  );
});

test('collectYardAuthorRefs gathers top-level, reply, and nested reply authors', () => {
  const refs = collectYardAuthorRefs([
    {
      userId: 'u1',
      nickname: 'Tobi',
      replies: [
        {
          userId: null,
          nickname: 'Ada',
          replies: [{ userId: 'u3', nickname: 'Musa' }],
        },
      ],
    },
  ]);
  assert.deepEqual(refs, [
    { userId: 'u1', nickname: 'Tobi' },
    { userId: null, nickname: 'Ada' },
    { userId: 'u3', nickname: 'Musa' },
  ]);
});

test('quotaTracker rotates keys round-robin, skips cooled-down keys, and merges daily stats accurately', () => {
  const keys = [
    { name: 'GEMINI_API_KEY', value: 'k1' },
    { name: 'GEMINI_API_KEY_2', value: 'k2' },
    { name: 'GEMINI_API_KEY_3', value: 'k3' },
  ];
  const emptyCooldowns = new Map<string, KeyCooldownState>();

  // Round-robin rotation starts at offset
  assert.deepEqual(
    orderKeysWithCooldown(keys, 0, emptyCooldowns, 1000).map((k) => k.name),
    ['GEMINI_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3']
  );
  assert.deepEqual(
    orderKeysWithCooldown(keys, 1, emptyCooldowns, 1000).map((k) => k.name),
    ['GEMINI_API_KEY_2', 'GEMINI_API_KEY_3', 'GEMINI_API_KEY']
  );

  // Cooled-down key moves behind healthy keys
  const cooldowns = new Map<string, KeyCooldownState>([
    ['GEMINI_API_KEY', { untilMs: 60_000, reason: 'quota' }],
  ]);
  assert.deepEqual(
    orderKeysWithCooldown(keys, 0, cooldowns, 5_000).map((k) => k.name),
    ['GEMINI_API_KEY_2', 'GEMINI_API_KEY_3', 'GEMINI_API_KEY']
  );

  // When all keys are in cooldown, soonest-expiring key goes first
  const allCooling = new Map<string, KeyCooldownState>([
    ['GEMINI_API_KEY', { untilMs: 90_000, reason: 'quota' }],
    ['GEMINI_API_KEY_2', { untilMs: 30_000, reason: 'quota' }],
    ['GEMINI_API_KEY_3', { untilMs: 60_000, reason: 'quota' }],
  ]);
  assert.deepEqual(
    orderKeysWithCooldown(keys, 0, allCooling, 5_000).map((k) => k.name),
    ['GEMINI_API_KEY_2', 'GEMINI_API_KEY_3', 'GEMINI_API_KEY']
  );

  // Daily stat merge sums key and feature buckets cleanly
  const base = createEmptyDailyStats('2026-12-24');
  base.totalRequests = 5;
  base.totalQuotaHits = 1;
  base.byKey.GEMINI_API_KEY = { requests: 5, quotaHits: 1, authErrors: 0 };
  base.byFeature.vision_mod = { requests: 3, quotaHits: 1 };

  const delta = createEmptyDailyStats('2026-12-24');
  delta.totalRequests = 4;
  delta.totalQuotaHits = 2;
  delta.byKey.GEMINI_API_KEY = { requests: 2, quotaHits: 1, authErrors: 0 };
  delta.byKey.GEMINI_API_KEY_2 = { requests: 2, quotaHits: 1, authErrors: 0 };
  delta.byFeature.vision_mod = { requests: 2, quotaHits: 1 };
  delta.byFeature.profile_photo = { requests: 2, quotaHits: 1 };

  const merged = mergeQuotaStats(base, delta);
  assert.equal(merged.totalRequests, 9);
  assert.equal(merged.totalQuotaHits, 3);
  assert.deepEqual(merged.byKey.GEMINI_API_KEY, { requests: 7, quotaHits: 2, authErrors: 0 });
  assert.deepEqual(merged.byKey.GEMINI_API_KEY_2, { requests: 2, quotaHits: 1, authErrors: 0 });
  assert.deepEqual(merged.byFeature.vision_mod, { requests: 5, quotaHits: 2 });
  assert.deepEqual(merged.byFeature.profile_photo, { requests: 2, quotaHits: 1 });
});

test('aiWriterJobs formats floating pill headlines, completion summaries, and progress percentages cleanly', () => {
  const baseJob: AiWriterJob = {
    id: 'job-1',
    kind: 'batch',
    status: 'running',
    courseId: 'c1',
    courseCode: 'MATH 102',
    courseTitle: 'Further Maths',
    chapter: 'Chapter 1',
    topicTitle: 'Matrices',
    statusText: 'Writing…',
    done: 2,
    total: 5,
    skipped: 1,
    failed: 0,
    partialContent: '',
    gistSummary: '',
    finalContent: '',
    savedTopicId: null,
    provider: null,
    discipline: null,
    error: null,
    createdAt: 1000,
    updatedAt: 2000,
  };

  assert.equal(formatJobPillHeadline(baseJob), 'Writing MATH 102 (3/5)');
  assert.equal(computeBatchJobProgressPercent(baseJob), 40);

  const completedBatch: AiWriterJob = { ...baseJob, status: 'completed', done: 4, failed: 1 };
  assert.equal(formatJobPillHeadline(completedBatch), 'Done: 4/5 drafts saved');
  assert.equal(
    formatBatchCompletionMessage(completedBatch),
    'Batch finished: 4 drafts created, 1 skipped (already existed), 1 failed.'
  );
  assert.equal(computeBatchJobProgressPercent(completedBatch), 100);

  const runningSingle: AiWriterJob = { ...baseJob, kind: 'single', done: 0, total: 1 };
  assert.equal(formatJobPillHeadline(runningSingle), 'Drafting MATH 102');
  const readySingle: AiWriterJob = { ...runningSingle, status: 'completed', done: 1 };
  assert.equal(formatJobPillHeadline(readySingle), 'Draft ready: Matrices');
  assert.equal(isRetryableAiStatus(504), true);
  assert.equal(isRetryableAiStatus(502), true);
  assert.equal(isRetryableAiStatus(429), true);
  assert.equal(isRetryableAiStatus(400), false);
  assert.equal(isRetryableAiStatus(401), false);
});

test('webPush parses flat and wrapped subscriptions and encrypts RFC 8291 payloads cleanly', () => {
  const flat = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token',
    keys: { p256dh: 'pub-key-sample', auth: 'auth-sample' },
  };
  assert.deepEqual(parsePushSubscriptionInput(flat), flat);
  assert.deepEqual(parsePushSubscriptionInput({ subscription: flat }), flat);
  assert.equal(parsePushSubscriptionInput({ endpoint: 'https://fcm.googleapis.com/fcm/send/x' }), null);
  assert.equal(parsePushSubscriptionInput(null), null);

  const toB64Url = (buf: Buffer) =>
    buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

  const serverKeys = createECDH('prime256v1');
  serverKeys.generateKeys();
  const clientKeys = createECDH('prime256v1');
  clientKeys.generateKeys();

  const req = buildWebPushRequest({
    sub: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-123',
      keys: {
        p256dh: toB64Url(clientKeys.getPublicKey()),
        auth: toB64Url(randomBytes(16)),
      },
    },
    payload: { title: 'Test', body: 'Hello from Jotta', url: '/?tab=yard', tag: 'jotta-test' },
    publicKey: toB64Url(serverKeys.getPublicKey()),
    privateKey: toB64Url(serverKeys.getPrivateKey()),
    subject: 'mailto:support@jotta.ng',
  });

  assert.equal(req.url, 'https://fcm.googleapis.com/fcm/send/test-123');
  assert.equal(req.headers['Content-Encoding'], 'aes128gcm');
  assert.ok(req.headers.Authorization.startsWith('vapid t='));
  const parts = req.headers.Authorization.split(',')[0].replace('vapid t=', '').split('.');
  assert.equal(parts.length, 3);
  // RFC 8291 header: 16B salt + 4B rs + 1B idlen(65) + 65B pubkey = 86B, plus ciphertext + 16B tag
  assert.equal(req.body.readUInt32BE(16), 4096);
  assert.equal(req.body.readUInt8(20), 65);
  assert.ok(req.body.length > 86 + 16);
});

test('lectureDepth config scales section count, word budget, SVG requirement, and worked examples cleanly', () => {
  const std = getLectureDepthConfig('STANDARD');
  assert.equal(std.sectionCount, 3);
  assert.equal(std.requireSvg, false);
  assert.equal(getDefaultLectureSections('Derivatives', 'STANDARD').length, 3);

  const deep = getLectureDepthConfig('DEEP');
  assert.equal(deep.sectionCount, 5);
  assert.equal(deep.maxSections, 5);
  assert.equal(deep.requireSvg, true);
  assert.ok(deep.minWords > std.minWords);
  assert.ok(deep.maxWords > std.maxWords);

  const deepSections = getDefaultLectureSections('Derivatives', 'DEEP');
  assert.equal(deepSections.length, 5);
  assert.equal(deepSections.filter((s) => s.includeWorkedSteps).length, 2);
  assert.equal(deepSections.filter((s) => s.includeFadedPractice).length, 1);
  assert.equal(deepSections.filter((s) => s.includeQuickCheck).length, 3);
});

test('dmToast gates banners properly off-Yard and formatCampusTickerMeta computes real rank gaps', () => {
  const sample: UnreadMessagePreview = {
    messageId: 'm-1',
    conversationId: 'c-1',
    conversationType: 'DM',
    conversationTitle: null,
    senderUserId: 'u-2',
    senderNickname: 'Tobi',
    senderSchool: 'UNILAG',
    senderAvatarUrl: null,
    preview: 'Bro did you solve Q4?',
    createdAt: '2026-12-25T02:00:00.000Z',
  };

  assert.equal(
    shouldShowDmToast({
      activeTab: 'home',
      latestUnread: sample,
      baselineInitialized: false,
      seenMessageIds: new Set(),
    }),
    false
  );
  assert.equal(
    shouldShowDmToast({
      activeTab: 'yard',
      latestUnread: sample,
      baselineInitialized: true,
      seenMessageIds: new Set(),
    }),
    false
  );
  assert.equal(
    shouldShowDmToast({
      activeTab: 'courses',
      latestUnread: sample,
      baselineInitialized: true,
      seenMessageIds: new Set(['m-1']),
    }),
    false
  );
  assert.equal(
    shouldShowDmToast({
      activeTab: 'home',
      latestUnread: sample,
      baselineInitialized: true,
      seenMessageIds: new Set(),
    }),
    true
  );

  assert.equal(formatCampusTickerMeta({ rankIndex: 0, points: 0, leaderPoints: 0 }), 'New season');
  assert.equal(formatCampusTickerMeta({ rankIndex: 0, points: 500, leaderPoints: 500 }), 'Leading');
  assert.equal(formatCampusTickerMeta({ rankIndex: 1, points: 500, leaderPoints: 500 }), 'Tied #1');
  assert.equal(formatCampusTickerMeta({ rankIndex: 2, points: 320, leaderPoints: 500 }), '-180 to #1');
});

test('presence helpers track active window, throttle writes, format labels, and unify Yard unread counts', async () => {
  const {
    countInboxUnread,
    formatPresenceLabel,
    isUserOnline,
    LAST_SEEN_THROTTLE_MS,
    ONLINE_WINDOW_MS,
    shouldTouchLastSeen,
  } = await import('./yard/presence');

  const now = Date.UTC(2026, 11, 25, 14, 0, 0);
  assert.equal(isUserOnline(null, now), false);
  assert.equal(isUserOnline(new Date(now - 60_000), now), true);
  assert.equal(isUserOnline(new Date(now - ONLINE_WINDOW_MS - 1_000), now), false);
  assert.equal(isUserOnline(new Date(now + 10 * 60_000), now), false);

  assert.equal(shouldTouchLastSeen(null, now), true);
  assert.equal(shouldTouchLastSeen(new Date(now - LAST_SEEN_THROTTLE_MS + 1_000), now), false);
  assert.equal(shouldTouchLastSeen(new Date(now - LAST_SEEN_THROTTLE_MS - 1_000), now), true);

  assert.equal(formatPresenceLabel(new Date(now - 30_000), false, now), 'Active now');
  assert.equal(formatPresenceLabel(new Date(now - 5 * 60_000), false, now), 'Active 5m ago');
  assert.equal(formatPresenceLabel(new Date(now - 2 * 3600_000), false, now), 'Active 2h ago');
  assert.equal(formatPresenceLabel(new Date(now - 3 * 86400_000), false, now), 'Active 3d ago');
  assert.equal(formatPresenceLabel(new Date(now - 14 * 86400_000), false, now), null);

  assert.equal(
    countInboxUnread([
      { unread: 2, dmStatus: 'accepted' },
      { unread: 0, dmStatus: 'pending_incoming' },
      { unread: 5, muted: true, dmStatus: 'accepted' },
      { unread: 1, muted: true, dmStatus: 'pending_incoming' },
      { unread: 0, dmStatus: 'pending_outgoing' },
    ]),
    3
  );
});





