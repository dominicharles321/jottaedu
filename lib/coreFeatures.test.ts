import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeStoragePointer,
  encodeStoragePointer,
  isExternalPointer,
} from './objectStorage';
import {
  buildTtsCacheKey,
  checkNonPassDailyQuota,
  normalizeSpeechTextForCache,
} from './ttsCache';
import { evaluateBlitzEligibility } from './blitzRules';
import { checkTextModeration, shouldAutoHideByReports } from './moderation';
import { buildCourseAssessments } from './reader/assessments';
import { buildTopicSpeechChunks, stripMarkdownForSpeech } from './reader/speechPages';
import { encodeVoiceContent, formatReplyPreview } from './yard/chatFormat';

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

test('formatReplyPreview handles text, truncation, voice notes, and deleted messages', () => {
  assert.deepEqual(formatReplyPreview('See you at Main Lib 4pm'), {
    text: 'See you at Main Lib 4pm',
    isVoice: false,
    isDeleted: false,
  });

  const voice = encodeVoiceContent('media_12345678', 18);
  assert.deepEqual(formatReplyPreview(voice), {
    text: 'Voice note (0:18)',
    isVoice: true,
    isDeleted: false,
  });

  assert.deepEqual(formatReplyPreview('secret', true), {
    text: 'Message deleted',
    isVoice: false,
    isDeleted: true,
  });

  const long = formatReplyPreview('A'.repeat(140));
  assert.equal(long.text.endsWith('…'), true);
  assert.ok(long.text.length <= 98);
});
