import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPerformanceReportMarkdown,
  computeUltraAnalytics,
  evaluateChapterStrength,
} from './ultraAnalytics';
import type { AttemptRecord, Chapter, Question, SourceRecord, Subject, Topic } from '../types/qforge';

const SUBJECTS: Subject[] = [
  { id: 'sub_phy', name: 'Physics', description: 'Physics', sort_order: 1 },
];
const CHAPTERS: Chapter[] = [
  { id: 'ch_rot', subject_id: 'sub_phy', name: 'Rotational Motion', syllabus_order: 1, syllabus_version: 'JEE' },
];
const TOPICS: Topic[] = [
  { id: 'top_1', chapter_id: 'ch_rot', parent_topic_id: null, name: 'Rolling', description: '' },
  { id: 'top_2', chapter_id: 'ch_rot', parent_topic_id: null, name: 'Torque', description: '' },
];
const SOURCES: SourceRecord[] = [
  { id: 'src_hcv', name: 'H.C. Verma', source_type: 'textbook', book_name: 'H.C. Verma', publication: 'Bharati', year: 2022, attribution: '' },
];

function makeQuestion(id: string, overrides: Partial<Question> = {}): Question {
  return {
    id,
    code: id.toUpperCase(),
    subject_id: 'sub_phy',
    chapter_id: 'ch_rot',
    topic_id: 'top_1',
    source_id: 'src_hcv',
    book_name: 'H.C. Verma',
    question_text: 'Sample physics question',
    question_type: 'numerical',
    difficulty: 'Moderate',
    exam_type: 'JEE Advanced',
    exam_year: 2023,
    correct_answer: '4',
    explanation_status: 'verified',
    verification_status: 'verified',
    content_hash: id,
    is_bookmarked: false,
    tags: ['Rolling', 'Friction'],
    deleted_at: null,
    audit_trail: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeAttempt(id: string, question_id: string, overrides: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    id,
    user_id: 'u1',
    question_id,
    started_at: '2026-10-01T10:00:00Z',
    submitted_at: '2026-10-01T10:02:00Z',
    time_spent: 120,
    answer_submitted: '4',
    is_correct: true,
    assistance_level: 'independent',
    hints_used: [],
    attempt_mode: 'practice',
    rough_notes: '',
    ...overrides,
  };
}

test('computeUltraAnalytics tracks unique vs total attempts, delayed recall, and excludes unverified AI PYQs', () => {
  const questions = [
    makeQuestion('q1', { difficulty: 'Challenging', verification_status: 'verified', exam_type: 'JEE Advanced', exam_year: 2023 }),
    makeQuestion('q2', { difficulty: 'Foundation', verification_status: 'ai_unverified', exam_type: 'JEE Main', exam_year: 2024 }),
  ];

  const attempts = [
    makeAttempt('a1', 'q1', { submitted_at: '2026-10-01T10:00:00Z', is_correct: false }),
    makeAttempt('a2', 'q1', { submitted_at: '2026-10-06T10:00:00Z', is_correct: true, assistance_level: 'independent' }),
    makeAttempt('a3', 'q2', { submitted_at: '2026-10-02T10:00:00Z', is_correct: true, assistance_level: 'hint_1', hints_used: [1] }),
  ];

  const report = computeUltraAnalytics({
    questions,
    attempts,
    mistakes: [],
    subjects: SUBJECTS,
    chapters: CHAPTERS,
    topics: TOPICS,
    sources: SOURCES,
    now: new Date('2026-10-08T00:00:00Z'),
  });

  assert.equal(report.overview.uniqueQuestionsAttempted, 2);
  assert.equal(report.overview.totalAttempts, 3);
  assert.equal(report.overview.independentSolves, 1);
  assert.equal(report.overview.hintAssistedSolves, 1);
  assert.equal(report.overview.delayedRecallCount, 1);
  assert.equal(report.overview.delayedRecallAccuracy, 100);
  // Verified-only PYQ filter must exclude q2 (ai_unverified)
  assert.equal(report.pyqIntelligence.totalVerifiedPYQs, 1);
  assert.equal(report.pyqIntelligence.excludedUnverifiedPYQs, 1);

  const md = buildPerformanceReportMarkdown(report);
  assert.ok(md.includes('YODHA Performance Intelligence Report'));
  assert.ok(md.includes('Difficulty-Wise Performance Matrix'));
});

test('evaluateChapterStrength refuses to mark Mastered on volume alone without Hard evidence & delayed recall', () => {
  const highVolumeEasyOnly = evaluateChapterStrength({
    chapterId: 'ch_rot',
    chapterName: 'Rotational Motion',
    subjectId: 'sub_phy',
    subjectName: 'Physics',
    metrics: {
      uniqueAttempted: 25,
      independentSolves: 22,
      firstAttemptAccuracy: 90,
      hardVeryHardAttempted: 0,
      hardVeryHardAccuracy: null,
      easyModerateAccuracy: 90,
      avgSolveTimeSec: 95,
      mistakeRatePct: 8,
      delayedRecallAccuracy: null,
      topicCoveragePct: 80,
      pyqAccuracy: null,
    },
  });

  assert.notEqual(highVolumeEasyOnly.tier, 'Mastered');
  assert.notEqual(highVolumeEasyOnly.tier, 'Very Strong');

  const genuineMastery = evaluateChapterStrength({
    chapterId: 'ch_rot',
    chapterName: 'Rotational Motion',
    subjectId: 'sub_phy',
    subjectName: 'Physics',
    metrics: {
      uniqueAttempted: 12,
      independentSolves: 11,
      firstAttemptAccuracy: 92,
      hardVeryHardAttempted: 5,
      hardVeryHardAccuracy: 85,
      easyModerateAccuracy: 95,
      avgSolveTimeSec: 110,
      mistakeRatePct: 5,
      delayedRecallAccuracy: 90,
      topicCoveragePct: 85,
      pyqAccuracy: 88,
    },
  });

  assert.equal(genuineMastery.tier, 'Mastered');
});
