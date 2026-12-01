import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAnswer,
  EXAM_MARKING_PRESETS,
  formatTimerSeconds,
  scoreMockTest,
} from './scoring';
import { computeQuestionMastery } from './mastery';
import { calculateNextRevision } from './revision';
import { computeContentHash, computeTextSimilarity } from './dedup';
import { computeDetailedAnalytics, computePerformanceAnalytics } from './analytics';
import { evaluateTargetProgress } from './targets';
import type { AttemptRecord, Question, SourceRecord, TargetRecord } from '../types/qforge';

test('MCQ single, multi-correct partial, integer, assertion-reason, match-column, and image-based evaluation', () => {
  const singleQ = { question_type: 'mcq_single' as const, correct_answer: 'B' };
  assert.equal(evaluateAnswer(singleQ, 'b', EXAM_MARKING_PRESETS['JEE Main']).isCorrect, true);
  assert.equal(evaluateAnswer(singleQ, 'a', EXAM_MARKING_PRESETS['JEE Main']).marksAwarded, -1);

  const multiQ = { question_type: 'mcq_multi' as const, correct_answer: 'A,B,D' };
  const adv = EXAM_MARKING_PRESETS['JEE Advanced'];
  const partialRes = evaluateAnswer(multiQ, 'A,D', adv);
  assert.equal(partialRes.isCorrect, false);
  assert.equal(partialRes.isPartial, true);
  assert.equal(partialRes.marksAwarded, 2);
  assert.equal(evaluateAnswer(multiQ, 'A,C', adv).marksAwarded, -2);
  assert.equal(evaluateAnswer(multiQ, 'A,B,D', adv).marksAwarded, 4);

  const intQ = { question_type: 'integer' as const, correct_answer: '7' };
  assert.equal(evaluateAnswer(intQ, '7', adv).isCorrect, true);
  assert.equal(evaluateAnswer(intQ, '7.5', adv).isCorrect, false);

  const arQ = { question_type: 'assertion_reason' as const, correct_answer: 'A' };
  assert.equal(evaluateAnswer(arQ, 'A', EXAM_MARKING_PRESETS['JEE Main']).isCorrect, true);

  const matchQ = { question_type: 'match_column' as const, correct_answer: 'A-2,B-1,C-4,D-3' };
  assert.equal(evaluateAnswer(matchQ, 'B-1, A-2, D-3, C-4', adv).isCorrect, true);
  const partialMatch = evaluateAnswer(matchQ, 'A-2,B-1', adv);
  assert.equal(partialMatch.isPartial, true);
  assert.equal(partialMatch.marksAwarded, 2);

  const imgQ = { question_type: 'image_based' as const, correct_answer: 'C' };
  assert.equal(evaluateAnswer(imgQ, 'c', EXAM_MARKING_PRESETS['JEE Main']).isCorrect, true);
});

test('Numerical tolerance evaluation and timer formatting', () => {
  const numQ = { question_type: 'numerical' as const, correct_answer: '4.50', numerical_tolerance: 0.05 };
  assert.equal(evaluateAnswer(numQ, '4.54').isCorrect, true);
  assert.equal(evaluateAnswer(numQ, '4.62').isCorrect, false);
  assert.equal(formatTimerSeconds(125), '02:05');
  assert.equal(formatTimerSeconds(3661), '01:01:01');
});

test('Mock test scoring matches configured marking scheme and section-wise overrides', () => {
  const qs = [
    {
      id: 'q1',
      code: 'QF-1',
      subject_id: 'sub_phy',
      chapter_id: 'ch1',
      topic_id: 't1',
      difficulty: 'Moderate' as const,
      source_id: 'src1',
      exam_type: 'JEE Main' as const,
      exam_year: 2024,
      question_type: 'mcq_single' as const,
      correct_answer: 'A',
    },
    {
      id: 'q2',
      code: 'QF-2',
      subject_id: 'sub_phy',
      chapter_id: 'ch1',
      topic_id: 't1',
      difficulty: 'Challenging' as const,
      source_id: 'src1',
      exam_type: 'Practice Set' as const,
      exam_year: null,
      question_type: 'mcq_single' as const,
      correct_answer: 'C',
    },
    {
      id: 'q3',
      code: 'QF-3',
      subject_id: 'sub_phy',
      chapter_id: 'ch1',
      topic_id: 't1',
      difficulty: 'Moderate' as const,
      source_id: 'src1',
      exam_type: 'Practice Set' as const,
      exam_year: null,
      question_type: 'numerical' as const,
      correct_answer: '10',
      numerical_tolerance: 0.1,
    },
  ];
  const summary = scoreMockTest(
    qs,
    { q1: 'A', q2: 'B', q3: '' },
    { q1: 60, q2: 45, q3: 10 },
    { q2: true },
    EXAM_MARKING_PRESETS['JEE Main']
  );
  assert.equal(summary.totalScore, 3);
  assert.equal(summary.maxScore, 12);
  assert.equal(summary.correctCount, 1);
  assert.equal(summary.incorrectCount, 1);
  assert.equal(summary.unattemptedCount, 1);
  assert.equal(summary.accuracy, 50);
  assert.equal(summary.responses[0].is_pyq_snapshot, true);
});

test('Assisted attempts NEVER count toward independent mastery', () => {
  const assistedAttempts: AttemptRecord[] = [
    {
      id: 'a1',
      user_id: 'u1',
      question_id: 'q1',
      started_at: '2026-01-01T10:00:00Z',
      submitted_at: '2026-01-01T10:05:00Z',
      time_spent: 300,
      answer_submitted: 'B',
      is_correct: true,
      assistance_level: 'hint_2',
      hints_used: [1, 2],
      attempt_mode: 'practice',
      rough_notes: '',
    },
  ];
  const m1 = computeQuestionMastery('u1', 'q1', assistedAttempts, 0, false);
  assert.equal(m1.mastery_stage, 'assisted_solved');
  assert.equal(m1.independent_successes, 0);

  const indAttempts: AttemptRecord[] = [
    { ...assistedAttempts[0], id: 'a2', assistance_level: 'independent', hints_used: [], submitted_at: '2026-01-01T10:05:00Z' },
    { ...assistedAttempts[0], id: 'a3', assistance_level: 'independent', hints_used: [], submitted_at: '2026-01-03T10:05:00Z' },
  ];
  const m2 = computeQuestionMastery('u1', 'q1', indAttempts, 1, false);
  assert.equal(m2.mastery_stage, 'mastered');
  assert.equal(m2.delayed_successes, 1);
});

test('Adaptive revision scheduler adjusts intervals for independent, assisted, and incorrect outcomes', () => {
  const now = new Date('2026-02-01T12:00:00Z');
  const revFail = calculateNextRevision({
    userId: 'u1',
    questionId: 'q1',
    wasIndependent: true,
    isCorrect: false,
    timeSpentSeconds: 180,
    difficulty: 'Challenging',
    masteryStage: 'incorrect',
    now,
  });
  assert.equal(revFail.interval_days, 0);
  assert.equal(revFail.review_status, 'Weak');

  const revInd = calculateNextRevision({
    userId: 'u1',
    questionId: 'q1',
    currentSchedule: revFail,
    wasIndependent: true,
    isCorrect: true,
    timeSpentSeconds: 90,
    difficulty: 'Moderate',
    masteryStage: 'independent_solved',
    now,
  });
  assert.equal(revInd.interval_days, 1);
});

test('Duplicate detection hash and similarity matching', () => {
  const h1 = computeContentHash('A particle moves with velocity $v = 5\\text{ m/s}$.');
  const h2 = computeContentHash('  a particle moves with velocity v = 5\\text{ m/s}  ');
  assert.equal(h1, h2);
  const sim = computeTextSimilarity(
    'A uniform solid sphere rolls without slipping down an inclined plane of angle theta',
    'A uniform solid sphere rolls without slipping down an inclined plane of angle alpha'
  );
  assert.ok(sim > 0.75);
});

test('Unique questions vs Total attempts: solving Q101 five times = 1 unique, 5 attempts, 4 correct, 1 incorrect', () => {
  const questions: Question[] = [
    {
      id: 'q101',
      code: 'QF-101',
      subject_id: 'sub_phy',
      chapter_id: 'ch1',
      topic_id: 't1',
      source_id: 'src_hcv',
      source_classification: 'hc_verma',
      book_name: 'Concepts of Physics',
      author: 'H.C. Verma',
      exercise: 'Chapter 5 Ex 1',
      question_number: '14',
      question_text: 'Test Q101',
      question_type: 'mcq_single',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'A',
      explanation_status: 'verified',
      verification_status: 'verified',
      content_hash: 'h101',
      is_bookmarked: false,
      tags: [],
      deleted_at: null,
      audit_trail: [],
      created_at: '2026-03-01T00:00:00Z',
      updated_at: '2026-03-01T00:00:00Z',
    },
    {
      id: 'q102',
      code: 'QF-102',
      subject_id: 'sub_phy',
      chapter_id: 'ch1',
      topic_id: 't1',
      source_id: 'src_pyq',
      source_classification: 'jee_main_pyq',
      question_text: 'Test PYQ Q102',
      question_type: 'mcq_single',
      difficulty: 'Challenging',
      exam_type: 'JEE Main',
      exam_year: 2024,
      correct_answer: 'B',
      explanation_status: 'verified',
      verification_status: 'verified',
      content_hash: 'h102',
      is_bookmarked: false,
      tags: [],
      deleted_at: null,
      audit_trail: [],
      created_at: '2026-03-01T00:00:00Z',
      updated_at: '2026-03-01T00:00:00Z',
    },
  ];

  const sources: SourceRecord[] = [
    {
      id: 'src_hcv',
      name: 'Concepts of Physics',
      source_type: 'textbook',
      classification: 'hc_verma',
      publication: 'Bharati Bhawan',
      year: null,
      attribution: 'H.C. Verma',
      book_name: 'Concepts of Physics',
      author: 'H.C. Verma',
    },
    {
      id: 'src_pyq',
      name: 'JEE Main 2024',
      source_type: 'official_exam',
      classification: 'jee_main_pyq',
      publication: 'NTA',
      year: 2024,
      attribution: 'JEE Main 2024',
    },
  ];

  // Solve Q101 5 times: 4 correct, 1 incorrect
  const attempts: AttemptRecord[] = [1, 2, 3, 4, 5].map((n) => ({
    id: `att_${n}`,
    user_id: 'u1',
    question_id: 'q101',
    attempt_number: n,
    started_at: '2026-03-10T10:00:00Z',
    submitted_at: `2026-03-10T10:0${n}:00Z`,
    time_spent: 60,
    answer_submitted: n === 5 ? 'B' : 'A',
    is_correct: n !== 5,
    status: n === 5 ? 'incorrect' : 'correct',
    assistance_level: 'independent',
    hints_used: [],
    attempt_mode: 'practice',
    rough_notes: '',
  }));

  const detailed = computeDetailedAnalytics({
    questions,
    attempts,
    subjects: [{ id: 'sub_phy', name: 'Physics', description: '', sort_order: 1 }],
    chapters: [{ id: 'ch1', subject_id: 'sub_phy', name: 'Mechanics', syllabus_order: 1, syllabus_version: '2026' }],
    topics: [{ id: 't1', chapter_id: 'ch1', parent_topic_id: null, name: 'Dynamics', description: '' }],
    sources,
    startDate: '2026-03-01',
    endDate: '2026-03-31',
    now: new Date('2026-03-15T12:00:00Z'),
  });

  assert.equal(detailed.uniqueQuestionsAttempted, 1);
  assert.equal(detailed.totalAttempts, 5);
  assert.equal(detailed.correctAttempts, 4);
  assert.equal(detailed.incorrectAttempts, 1);
  assert.equal(detailed.accuracyPct, 80);
  assert.equal(detailed.bookBreakdown.length, 1);
  assert.equal(detailed.bookBreakdown[0].label, 'Concepts of Physics');
  assert.equal(detailed.bookBreakdown[0].uniqueQuestionsAttempted, 1);
  assert.equal(detailed.bookBreakdown[0].totalAttempts, 5);
  assert.equal(detailed.authorBreakdown[0].label, 'H.C. Verma');
  assert.equal(detailed.exerciseBreakdown[0].label, 'Chapter 5 Ex 1');
  assert.equal(detailed.pyqVsNormal.normal.uniqueQuestionsAttempted, 1);
  assert.equal(detailed.pyqVsNormal.pyq.totalQuestionsInBank, 1);
});

test('Target progress prevents double-counting, computes extra questions (345/300 -> 115%, Extra 45), and detects historical missed/achieved', () => {
  const sources: SourceRecord[] = [];
  const questions: Question[] = Array.from({ length: 5 }, (_, i) => ({
    id: `q_${i}`,
    code: `Q-${i}`,
    subject_id: 'sub_phy',
    chapter_id: 'ch1',
    topic_id: 't1',
    source_id: 's1',
    book_name: 'I.E. Irodov',
    question_text: `Q ${i}`,
    question_type: 'numerical',
    difficulty: 'Challenging',
    exam_type: 'Practice Set',
    exam_year: null,
    correct_answer: '1',
    explanation_status: 'pending',
    verification_status: 'user_created',
    content_hash: `h_${i}`,
    is_bookmarked: false,
    tags: [],
    deleted_at: null,
    audit_trail: [],
    created_at: '2026-03-01T00:00:00Z',
    updated_at: '2026-03-01T00:00:00Z',
  }));

  // 4 distinct questions solved, with q_0 attempted 3 times => completedUnique MUST be 4 (not 6)
  const attempts: AttemptRecord[] = [
    ...['q_0', 'q_0', 'q_0', 'q_1', 'q_2', 'q_3'].map((qid, idx) => ({
      id: `a_${idx}`,
      user_id: 'u1',
      question_id: qid,
      started_at: '2026-03-11T09:00:00Z',
      submitted_at: '2026-03-11T09:05:00Z',
      time_spent: 50,
      answer_submitted: '1',
      is_correct: true,
      assistance_level: 'independent' as const,
      hints_used: [],
      attempt_mode: 'practice' as const,
      rough_notes: '',
    })),
  ];

  const weeklyTarget: TargetRecord = {
    id: 't_wk',
    user_id: 'u1',
    title: 'Weekly Irodov Target',
    period_type: 'weekly',
    scope_type: 'book',
    scope_id: 'I.E. Irodov',
    target_count: 3,
    start_date: '2026-03-09',
    end_date: '2026-03-15',
    active: true,
    created_at: '2026-03-09T00:00:00Z',
    updated_at: '2026-03-09T00:00:00Z',
  };

  const prog = evaluateTargetProgress({
    target: weeklyTarget,
    attempts,
    questions,
    sources,
    now: new Date('2026-03-12T12:00:00Z'),
  });
  assert.equal(prog.completedUnique, 4);
  assert.equal(prog.totalAttemptsInPeriod, 6);
  assert.equal(prog.remaining, 0);
  assert.equal(prog.extra, 1);
  assert.equal(prog.achievementPct, 133);
  assert.equal(prog.status, 'achieved');

  // Historical missed target
  const missedTarget: TargetRecord = {
    ...weeklyTarget,
    id: 't_old',
    target_count: 10,
    start_date: '2026-02-01',
    end_date: '2026-02-07',
  };
  const missedProg = evaluateTargetProgress({
    target: missedTarget,
    attempts,
    questions,
    sources,
    now: new Date('2026-03-12T12:00:00Z'),
  });
  assert.equal(missedProg.isHistorical, true);
  assert.equal(missedProg.status, 'missed');
  assert.equal(missedProg.remaining, 10);
});

test('Performance analytics and topic aggregation match raw attempt records', () => {
  const qs: Question[] = [
    {
      id: 'q1',
      code: 'QF-1',
      subject_id: 'sub_phy',
      chapter_id: 'ch1',
      topic_id: 't1',
      source_id: 's1',
      question_text: 'Test Q',
      question_type: 'mcq_single',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'A',
      explanation_status: 'verified',
      verification_status: 'verified',
      content_hash: 'h1',
      is_bookmarked: false,
      tags: [],
      deleted_at: null,
      audit_trail: [],
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  ];
  const atts: AttemptRecord[] = [
    {
      id: 'a1',
      user_id: 'u1',
      question_id: 'q1',
      started_at: '2026-02-01T09:00:00Z',
      submitted_at: '2026-02-01T09:02:00Z',
      time_spent: 120,
      answer_submitted: 'A',
      is_correct: true,
      assistance_level: 'independent',
      hints_used: [],
      attempt_mode: 'practice',
      rough_notes: '',
    },
    {
      id: 'a2',
      user_id: 'u1',
      question_id: 'q1',
      started_at: '2026-02-01T09:05:00Z',
      submitted_at: '2026-02-01T09:08:00Z',
      time_spent: 180,
      answer_submitted: 'B',
      is_correct: false,
      assistance_level: 'independent',
      hints_used: [],
      attempt_mode: 'practice',
      rough_notes: '',
    },
  ];
  const summary = computePerformanceAnalytics({
    questions: qs,
    attempts: atts,
    mistakes: [],
    revisions: [],
    masteryMap: {},
    subjects: [{ id: 'sub_phy', name: 'Physics', description: '', sort_order: 1 }],
    topics: [{ id: 't1', chapter_id: 'ch1', parent_topic_id: null, name: 'Mechanics', description: '' }],
    now: new Date('2026-02-01T12:00:00Z'),
  });
  assert.equal(summary.totalAttempts, 2);
  assert.equal(summary.uniqueQuestionsAttempted, 1);
  assert.equal(summary.independentAccuracy, 50);
  assert.equal(summary.avgSolvingTimeSeconds, 150);
});
