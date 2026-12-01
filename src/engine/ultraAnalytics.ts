import type {
  AttemptRecord,
  Chapter,
  DifficultyLevel,
  MistakeRecord,
  Question,
  SourceRecord,
  Subject,
  Topic,
} from '../types/qforge';
import { getQuestionBookName } from './sources';

export type UltraDifficultyTier = 'Easy' | 'Moderate' | 'Hard' | 'Very Hard';
export type DifficultyOrigin = 'source_provided' | 'ai_estimated' | 'user_assessed';

export type ChapterStrengthTier =
  | 'Not Started'
  | 'Insufficient Evidence'
  | 'Developing'
  | 'Moderate'
  | 'Strong'
  | 'Very Strong'
  | 'Mastered';

export interface DifficultyMatrixRow {
  tier: UltraDifficultyTier;
  attempted: number;
  uniqueAttempted: number;
  correct: number;
  accuracy: number;
  independentSolves: number;
  avgTimeSec: number;
  sourceProvidedCount: number;
  aiEstimatedCount: number;
  userAssessedCount: number;
}

export interface BookAnalyticsRow {
  bookName: string;
  uniqueAttempted: number;
  totalAttempts: number;
  correct: number;
  accuracy: number;
  independentSolves: number;
  hardVeryHardCount: number;
  avgTimeSec: number;
}

export interface VerifiedPYQYearRow {
  exam: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';
  year: number;
  sessionOrPaper: string;
  verifiedQuestions: number;
  attemptedUnique: number;
  correctUnique: number;
  accuracy: number;
}

export interface ChapterStrengthRow {
  chapterId: string;
  chapterName: string;
  subjectId: string;
  subjectName: string;
  tier: ChapterStrengthTier;
  compositeScore: number; // 0..100 evidence-weighted score
  honestReason: string;
  metrics: {
    uniqueAttempted: number;
    independentSolves: number;
    firstAttemptAccuracy: number;
    hardVeryHardAttempted: number;
    hardVeryHardAccuracy: number | null;
    easyModerateAccuracy: number | null;
    avgSolveTimeSec: number;
    mistakeRatePct: number;
    delayedRecallAccuracy: number | null;
    topicCoveragePct: number;
    pyqAccuracy: number | null;
  };
}

export interface ComparativeMetric {
  label: string;
  leftLabel: string;
  leftValue: string;
  rightLabel: string;
  rightValue: string;
  deltaSummary: string;
  positive: boolean | null;
}

export interface UltraAnalyticsInput {
  questions: Question[];
  attempts: AttemptRecord[];
  mistakes: MistakeRecord[];
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  sources: SourceRecord[];
  now?: Date;
  filterSubjectId?: string;
  filterChapterId?: string;
  filterTopicId?: string;
  filterSubtopic?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
}

export interface UltraAnalyticsReport {
  generatedAt: string;
  overview: {
    totalQuestionsInScope: number;
    uniqueQuestionsAttempted: number;
    totalAttempts: number;
    correctAttempts: number;
    overallAccuracy: number;
    independentSolves: number;
    hintAssistedSolves: number;
    solutionAssistedSolves: number;
    firstAttemptCount: number;
    firstAttemptAccuracy: number;
    reattemptCount: number;
    reattemptAccuracy: number | null;
    delayedRecallCount: number;
    delayedRecallAccuracy: number | null;
    avgTimeSec: number;
  };
  difficultyOriginBreakdown: Record<DifficultyOrigin, number>;
  difficultyMatrix: DifficultyMatrixRow[];
  bookAnalytics: BookAnalyticsRow[];
  pyqIntelligence: {
    totalVerifiedPYQs: number;
    excludedUnverifiedPYQs: number;
    jeeMainCount: number;
    jeeAdvancedCount: number;
    olympiadCount: number;
    yearBreakdown: VerifiedPYQYearRow[];
    topFrequencyChapters: { chapterName: string; subjectName: string; pyqCount: number; accuracy: number }[];
    multiConceptPatterns: { label: string; count: number }[];
  };
  chapterStrengths: ChapterStrengthRow[];
  comparatives: ComparativeMetric[];
  localDiagnosticSummary: string[];
}

export const ALL_ULTRA_DIFFICULTIES: UltraDifficultyTier[] = [
  'Easy',
  'Moderate',
  'Hard',
  'Very Hard',
];

export function mapDifficultyToUltraTier(level: DifficultyLevel): UltraDifficultyTier {
  switch (level) {
    case 'Foundation':
      return 'Easy';
    case 'Moderate':
      return 'Moderate';
    case 'Challenging':
      return 'Hard';
    case 'Olympiad':
      return 'Very Hard';
  }
}

export function classifyDifficultyOrigin(q: Question): DifficultyOrigin {
  if (q.verification_status === 'ai_unverified' || q.explanation_status === 'ai_only') {
    return 'ai_estimated';
  }
  if (q.verification_status === 'user_created' || q.verification_status === 'ocr_draft') {
    return 'user_assessed';
  }
  return 'source_provided';
}

function isAttemptIndependent(a: AttemptRecord): boolean {
  return a.assistance_level === 'independent' && (a.hints_used?.length ?? 0) === 0;
}

function isAttemptHintAssisted(a: AttemptRecord): boolean {
  return (
    a.assistance_level === 'hint_1' ||
    a.assistance_level === 'hint_2' ||
    a.assistance_level === 'hint_3' ||
    a.assistance_level === 'hint_4' ||
    (a.hints_used?.length ?? 0) > 0
  );
}

function pct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 100);
}

function isVerifiedOfficialPYQ(q: Question): boolean {
  const isOfficialExam =
    q.exam_type === 'JEE Main' ||
    q.exam_type === 'JEE Advanced' ||
    q.exam_type === 'Physics Olympiad' ||
    q.source_classification === 'jee_main_pyq' ||
    q.source_classification === 'jee_advanced_pyq' ||
    q.source_classification === 'physics_olympiad';
  if (!isOfficialExam) return false;
  return q.verification_status === 'verified' || q.verification_status === 'user_created';
}

function inDateRange(iso: string, startDate?: string, endDate?: string): boolean {
  if (!startDate && !endDate) return true;
  const day = iso.slice(0, 10);
  if (startDate && day < startDate) return false;
  if (endDate && day > endDate) return false;
  return true;
}

/**
 * Evaluates a chapter across all 10 academic criteria (never question count alone).
 */
export function evaluateChapterStrength(params: {
  chapterId: string;
  chapterName: string;
  subjectId: string;
  subjectName: string;
  metrics: ChapterStrengthRow['metrics'];
}): ChapterStrengthRow {
  const { metrics } = params;

  if (metrics.uniqueAttempted === 0) {
    return {
      ...params,
      tier: 'Not Started',
      compositeScore: 0,
      honestReason: 'No unique questions attempted in this chapter yet.',
    };
  }

  if (metrics.uniqueAttempted < 3) {
    return {
      ...params,
      tier: 'Insufficient Evidence',
      compositeScore: Math.min(35, Math.round(metrics.firstAttemptAccuracy * 0.35)),
      honestReason: `Only ${metrics.uniqueAttempted} unique question(s) attempted — at least 3 unique questions are required before assigning a strength rating.`,
    };
  }

  // Weighted 10-criteria evidence score (0..100)
  const independentRate = pct(metrics.independentSolves, metrics.uniqueAttempted);
  const hardScore = metrics.hardVeryHardAccuracy ?? Math.min(metrics.firstAttemptAccuracy, 55);
  const easyModScore = metrics.easyModerateAccuracy ?? metrics.firstAttemptAccuracy;
  const recallScore = metrics.delayedRecallAccuracy ?? Math.min(metrics.firstAttemptAccuracy, 65);
  const pyqScore = metrics.pyqAccuracy ?? Math.min(metrics.firstAttemptAccuracy, 65);
  const timeEfficiencyScore =
    metrics.avgSolveTimeSec <= 0
      ? 60
      : metrics.avgSolveTimeSec <= 120
        ? 100
        : metrics.avgSolveTimeSec <= 240
          ? 80
          : metrics.avgSolveTimeSec <= 360
            ? 60
            : 40;
  const mistakeControlScore = Math.max(0, 100 - metrics.mistakeRatePct);
  const breadthScore = Math.min(100, metrics.topicCoveragePct);
  const volumeAdequacy = Math.min(100, Math.round((metrics.uniqueAttempted / 10) * 100));

  const compositeScore = Math.round(
    metrics.firstAttemptAccuracy * 0.18 +
      independentRate * 0.16 +
      hardScore * 0.16 +
      easyModScore * 0.08 +
      recallScore * 0.10 +
      pyqScore * 0.08 +
      timeEfficiencyScore * 0.06 +
      mistakeControlScore * 0.06 +
      breadthScore * 0.06 +
      volumeAdequacy * 0.06
  );

  // Strict anti-inflation gates: high volume alone NEVER grants Strong / Very Strong / Mastered
  let tier: ChapterStrengthTier;
  let honestReason: string;

  const hasHardEvidence =
    metrics.hardVeryHardAttempted >= 2 && (metrics.hardVeryHardAccuracy ?? 0) >= 75;
  const hasStrongIndependent = independentRate >= 75 && metrics.firstAttemptAccuracy >= 75;
  const hasRetention = metrics.delayedRecallAccuracy !== null && metrics.delayedRecallAccuracy >= 75;

  if (
    compositeScore >= 86 &&
    metrics.uniqueAttempted >= 8 &&
    hasHardEvidence &&
    hasStrongIndependent &&
    hasRetention &&
    metrics.topicCoveragePct >= 60
  ) {
    tier = 'Mastered';
    honestReason =
      'Sustained high first-attempt accuracy, independent Hard/Very Hard solves, broad topic coverage, and verified delayed recall.';
  } else if (
    compositeScore >= 76 &&
    metrics.uniqueAttempted >= 6 &&
    hasHardEvidence &&
    independentRate >= 65
  ) {
    tier = 'Very Strong';
    honestReason =
      'Strong independent accuracy across Moderate and Hard questions; add delayed-recall verification across remaining subtopics for Mastered.';
  } else if (
    compositeScore >= 64 &&
    metrics.firstAttemptAccuracy >= 65 &&
    independentRate >= 55
  ) {
    tier = 'Strong';
    honestReason =
      metrics.hardVeryHardAttempted < 2
        ? 'Solid core accuracy, though Hard/Very Hard JEE evidence is still limited.'
        : 'Consistent independent solving with manageable mistake frequency.';
  } else if (compositeScore >= 46 && metrics.firstAttemptAccuracy >= 45) {
    tier = 'Moderate';
    honestReason =
      'Mixed accuracy or reliance on hints/solutions; focus on independent first attempts and reviewing mistake categories.';
  } else {
    tier = 'Developing';
    honestReason =
      'High mistake rate or low independent accuracy — prioritize concept revision and Foundation/Moderate drills first.';
  }

  return {
    ...params,
    tier,
    compositeScore,
    honestReason,
  };
}

export function computeUltraAnalytics(input: UltraAnalyticsInput): UltraAnalyticsReport {
  const now = input.now ?? new Date();
  const subjectById = new Map(input.subjects.map((s) => [s.id, s]));
  const chapterById = new Map(input.chapters.map((c) => [c.id, c]));
  const sourceById = new Map(input.sources.map((s) => [s.id, s]));

  // Scope questions (exclude soft-deleted for active inventory unless attempted)
  const scopedQuestions = input.questions.filter((q) => {
    if (q.deleted_at) return false;
    if (input.filterSubjectId && q.subject_id !== input.filterSubjectId) return false;
    if (input.filterChapterId && q.chapter_id !== input.filterChapterId) return false;
    if (input.filterTopicId && q.topic_id !== input.filterTopicId) return false;
    if (
      input.filterSubtopic &&
      (q.subtopic ?? '').toLowerCase() !== input.filterSubtopic.toLowerCase()
    ) {
      return false;
    }
    return true;
  });

  const questionById = new Map(scopedQuestions.map((q) => [q.id, q]));

  // Scope attempts strictly to scoped questions and date range, sorted chronologically
  const scopedAttempts = input.attempts
    .filter(
      (a) =>
        questionById.has(a.question_id) &&
        inDateRange(a.submitted_at, input.startDate, input.endDate)
    )
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));

  // Group attempts per question chronologically for First Attempt vs Reattempt vs Delayed Recall (>= 3 days)
  const attemptsByQuestion = new Map<string, AttemptRecord[]>();
  for (const a of scopedAttempts) {
    const list = attemptsByQuestion.get(a.question_id) ?? [];
    list.push(a);
    attemptsByQuestion.set(a.question_id, list);
  }

  let firstAttemptCount = 0;
  let firstAttemptCorrect = 0;
  let reattemptCount = 0;
  let reattemptCorrect = 0;
  let delayedRecallCount = 0;
  let delayedRecallCorrect = 0;

  let independentSolves = 0;
  let hintAssistedSolves = 0;
  let solutionAssistedSolves = 0;
  let correctAttempts = 0;
  let totalTimeSec = 0;

  for (const [, list] of attemptsByQuestion.entries()) {
    list.forEach((a, idx) => {
      if (a.is_correct) correctAttempts += 1;
      totalTimeSec += Math.max(0, a.time_spent || 0);

      if (a.is_correct) {
        if (isAttemptIndependent(a)) independentSolves += 1;
        else if (isAttemptHintAssisted(a)) hintAssistedSolves += 1;
        else solutionAssistedSolves += 1;
      }

      if (idx === 0) {
        firstAttemptCount += 1;
        if (a.is_correct) firstAttemptCorrect += 1;
      } else {
        reattemptCount += 1;
        if (a.is_correct) reattemptCorrect += 1;
        const prevMs = new Date(list[idx - 1].submitted_at).getTime();
        const currMs = new Date(a.submitted_at).getTime();
        const daysGap = (currMs - prevMs) / (1000 * 60 * 60 * 24);
        if (daysGap >= 3) {
          delayedRecallCount += 1;
          if (a.is_correct) delayedRecallCorrect += 1;
        }
      }
    });
  }

  // Difficulty origin breakdown across scoped questions
  const difficultyOriginBreakdown: Record<DifficultyOrigin, number> = {
    source_provided: 0,
    ai_estimated: 0,
    user_assessed: 0,
  };
  for (const q of scopedQuestions) {
    difficultyOriginBreakdown[classifyDifficultyOrigin(q)] += 1;
  }

  // Difficulty Matrix (4-tier)
  const diffBuckets = new Map<
    UltraDifficultyTier,
    {
      attempted: number;
      uniqueIds: Set<string>;
      correct: number;
      independentSolves: number;
      timeSec: number;
      sourceProvided: number;
      aiEstimated: number;
      userAssessed: number;
    }
  >();
  for (const tier of ALL_ULTRA_DIFFICULTIES) {
    diffBuckets.set(tier, {
      attempted: 0,
      uniqueIds: new Set(),
      correct: 0,
      independentSolves: 0,
      timeSec: 0,
      sourceProvided: 0,
      aiEstimated: 0,
      userAssessed: 0,
    });
  }

  for (const q of scopedQuestions) {
    const tier = mapDifficultyToUltraTier(q.difficulty);
    const b = diffBuckets.get(tier)!;
    const origin = classifyDifficultyOrigin(q);
    if (origin === 'source_provided') b.sourceProvided += 1;
    else if (origin === 'ai_estimated') b.aiEstimated += 1;
    else b.userAssessed += 1;
  }

  for (const a of scopedAttempts) {
    const q = questionById.get(a.question_id);
    if (!q) continue;
    const tier = mapDifficultyToUltraTier(q.difficulty);
    const b = diffBuckets.get(tier)!;
    b.attempted += 1;
    b.uniqueIds.add(q.id);
    if (a.is_correct) {
      b.correct += 1;
      if (isAttemptIndependent(a)) b.independentSolves += 1;
    }
    b.timeSec += Math.max(0, a.time_spent || 0);
  }

  const difficultyMatrix: DifficultyMatrixRow[] = ALL_ULTRA_DIFFICULTIES.map((tier) => {
    const b = diffBuckets.get(tier)!;
    return {
      tier,
      attempted: b.attempted,
      uniqueAttempted: b.uniqueIds.size,
      correct: b.correct,
      accuracy: pct(b.correct, b.attempted),
      independentSolves: b.independentSolves,
      avgTimeSec: b.attempted > 0 ? Math.round(b.timeSec / b.attempted) : 0,
      sourceProvidedCount: b.sourceProvided,
      aiEstimatedCount: b.aiEstimated,
      userAssessedCount: b.userAssessed,
    };
  });

  // Dynamic Book-wise Analytics
  const bookMap = new Map<
    string,
    {
      uniqueIds: Set<string>;
      totalAttempts: number;
      correct: number;
      independentSolves: number;
      hardIds: Set<string>;
      timeSec: number;
    }
  >();

  for (const a of scopedAttempts) {
    const q = questionById.get(a.question_id);
    if (!q) continue;
    const bookName = getQuestionBookName(q, sourceById.get(q.source_id));
    const entry = bookMap.get(bookName) ?? {
      uniqueIds: new Set(),
      totalAttempts: 0,
      correct: 0,
      independentSolves: 0,
      hardIds: new Set(),
      timeSec: 0,
    };
    entry.uniqueIds.add(q.id);
    entry.totalAttempts += 1;
    if (a.is_correct) {
      entry.correct += 1;
      if (isAttemptIndependent(a)) entry.independentSolves += 1;
    }
    const tier = mapDifficultyToUltraTier(q.difficulty);
    if (tier === 'Hard' || tier === 'Very Hard') entry.hardIds.add(q.id);
    entry.timeSec += Math.max(0, a.time_spent || 0);
    bookMap.set(bookName, entry);
  }

  const bookAnalytics: BookAnalyticsRow[] = Array.from(bookMap.entries())
    .map(([bookName, v]) => ({
      bookName,
      uniqueAttempted: v.uniqueIds.size,
      totalAttempts: v.totalAttempts,
      correct: v.correct,
      accuracy: pct(v.correct, v.totalAttempts),
      independentSolves: v.independentSolves,
      hardVeryHardCount: v.hardIds.size,
      avgTimeSec: v.totalAttempts > 0 ? Math.round(v.timeSec / v.totalAttempts) : 0,
    }))
    .sort((a, b) => b.totalAttempts - a.totalAttempts);

  // Verified-Only PYQ Intelligence (strictly excludes ai_unverified / ocr_draft)
  let excludedUnverifiedPYQs = 0;
  const verifiedPYQs: Question[] = [];
  for (const q of scopedQuestions) {
    const looksLikePYQ =
      q.exam_type === 'JEE Main' ||
      q.exam_type === 'JEE Advanced' ||
      q.exam_type === 'Physics Olympiad' ||
      q.source_classification === 'jee_main_pyq' ||
      q.source_classification === 'jee_advanced_pyq' ||
      q.source_classification === 'physics_olympiad';
    if (!looksLikePYQ) continue;
    if (isVerifiedOfficialPYQ(q)) verifiedPYQs.push(q);
    else excludedUnverifiedPYQs += 1;
  }

  const pyqYearMap = new Map<
    string,
    {
      exam: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';
      year: number;
      sessionOrPaper: string;
      verifiedQuestions: number;
      attemptedUnique: number;
      correctUnique: number;
    }
  >();
  const pyqChapterFreq = new Map<
    string,
    { chapterName: string; subjectName: string; pyqCount: number; attempted: number; correct: number }
  >();
  const multiConceptMap = new Map<string, number>();

  for (const q of verifiedPYQs) {
    const exam: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad' =
      q.exam_type === 'JEE Advanced' || q.source_classification === 'jee_advanced_pyq'
        ? 'JEE Advanced'
        : q.exam_type === 'Physics Olympiad' || q.source_classification === 'physics_olympiad'
          ? 'Physics Olympiad'
          : 'JEE Main';
    const year = q.exam_year ?? sourceById.get(q.source_id)?.year ?? 0;
    const sessionOrPaper = q.exam_paper || q.exam_session || 'General Paper';
    const yKey = `${exam}|${year}|${sessionOrPaper}`;
    const yRow = pyqYearMap.get(yKey) ?? {
      exam,
      year,
      sessionOrPaper,
      verifiedQuestions: 0,
      attemptedUnique: 0,
      correctUnique: 0,
    };
    yRow.verifiedQuestions += 1;
    const qAtts = attemptsByQuestion.get(q.id) ?? [];
    if (qAtts.length > 0) {
      yRow.attemptedUnique += 1;
      if (qAtts.some((a) => a.is_correct)) yRow.correctUnique += 1;
    }
    pyqYearMap.set(yKey, yRow);

    const chName = chapterById.get(q.chapter_id)?.name ?? 'General';
    const subName = subjectById.get(q.subject_id)?.name ?? 'JEE';
    const chEntry = pyqChapterFreq.get(q.chapter_id) ?? {
      chapterName: chName,
      subjectName: subName,
      pyqCount: 0,
      attempted: 0,
      correct: 0,
    };
    chEntry.pyqCount += 1;
    if (qAtts.length > 0) {
      chEntry.attempted += qAtts.length;
      chEntry.correct += qAtts.filter((a) => a.is_correct).length;
    }
    pyqChapterFreq.set(q.chapter_id, chEntry);

    if ((q.tags?.length ?? 0) >= 2) {
      const pair = q.tags.slice(0, 2).sort().join(' + ');
      multiConceptMap.set(pair, (multiConceptMap.get(pair) ?? 0) + 1);
    }
  }

  const pyqYearBreakdown: VerifiedPYQYearRow[] = Array.from(pyqYearMap.values())
    .map((r) => ({
      ...r,
      accuracy: pct(r.correctUnique, r.attemptedUnique),
    }))
    .sort((a, b) => b.year - a.year || a.exam.localeCompare(b.exam));

  // 10-Criteria 7-Tier Chapter Strength
  const mistakesByQuestion = new Map<string, number>();
  for (const m of input.mistakes) {
    mistakesByQuestion.set(m.question_id, (mistakesByQuestion.get(m.question_id) ?? 0) + 1);
  }

  const chaptersInScope = input.chapters.filter(
    (c) =>
      (!input.filterSubjectId || c.subject_id === input.filterSubjectId) &&
      (!input.filterChapterId || c.id === input.filterChapterId)
  );

  const chapterStrengths: ChapterStrengthRow[] = chaptersInScope
    .map((chapter) => {
      const chQuestions = scopedQuestions.filter((q) => q.chapter_id === chapter.id);
      const chTopicsTotal = Math.max(
        1,
        input.topics.filter((t) => t.chapter_id === chapter.id).length
      );
      const attemptedTopicIds = new Set<string>();
      let uniqueAttempted = 0;
      let independentUnique = 0;
      let firstAttTotal = 0;
      let firstAttCorrect = 0;
      let hardAtt = 0;
      let hardCorr = 0;
      let easyModAtt = 0;
      let easyModCorr = 0;
      let chTimeSum = 0;
      let chAttCount = 0;
      let chMistakeCount = 0;
      let chDelayedTotal = 0;
      let chDelayedCorrect = 0;
      let chPyqAtt = 0;
      let chPyqCorr = 0;

      for (const q of chQuestions) {
        const list = attemptsByQuestion.get(q.id);
        if (!list || list.length === 0) continue;
        uniqueAttempted += 1;
        attemptedTopicIds.add(q.topic_id);
        if (list.some((a) => a.is_correct && isAttemptIndependent(a))) {
          independentUnique += 1;
        }
        const tier = mapDifficultyToUltraTier(q.difficulty);
        const verifiedPyq = isVerifiedOfficialPYQ(q);
        chMistakeCount += mistakesByQuestion.get(q.id) ?? 0;

        list.forEach((a, idx) => {
          chAttCount += 1;
          chTimeSum += Math.max(0, a.time_spent || 0);
          if (idx === 0) {
            firstAttTotal += 1;
            if (a.is_correct) firstAttCorrect += 1;
          } else {
            const gapDays =
              (new Date(a.submitted_at).getTime() - new Date(list[idx - 1].submitted_at).getTime()) /
              (1000 * 60 * 60 * 24);
            if (gapDays >= 3) {
              chDelayedTotal += 1;
              if (a.is_correct) chDelayedCorrect += 1;
            }
          }
          if (tier === 'Hard' || tier === 'Very Hard') {
            hardAtt += 1;
            if (a.is_correct) hardCorr += 1;
          } else {
            easyModAtt += 1;
            if (a.is_correct) easyModCorr += 1;
          }
          if (verifiedPyq) {
            chPyqAtt += 1;
            if (a.is_correct) chPyqCorr += 1;
          }
        });
      }

      return evaluateChapterStrength({
        chapterId: chapter.id,
        chapterName: chapter.name,
        subjectId: chapter.subject_id,
        subjectName: subjectById.get(chapter.subject_id)?.name ?? 'JEE',
        metrics: {
          uniqueAttempted,
          independentSolves: independentUnique,
          firstAttemptAccuracy: pct(firstAttCorrect, firstAttTotal),
          hardVeryHardAttempted: hardAtt,
          hardVeryHardAccuracy: hardAtt > 0 ? pct(hardCorr, hardAtt) : null,
          easyModerateAccuracy: easyModAtt > 0 ? pct(easyModCorr, easyModAtt) : null,
          avgSolveTimeSec: chAttCount > 0 ? Math.round(chTimeSum / chAttCount) : 0,
          mistakeRatePct: chAttCount > 0 ? Math.min(100, pct(chMistakeCount, chAttCount)) : 0,
          delayedRecallAccuracy: chDelayedTotal > 0 ? pct(chDelayedCorrect, chDelayedTotal) : null,
          topicCoveragePct: Math.min(100, pct(attemptedTopicIds.size, chTopicsTotal)),
          pyqAccuracy: chPyqAtt > 0 ? pct(chPyqCorr, chPyqAtt) : null,
        },
      });
    })
    .filter((row) => row.metrics.uniqueAttempted > 0 || !input.filterChapterId)
    .sort((a, b) => b.metrics.uniqueAttempted - a.metrics.uniqueAttempted || b.compositeScore - a.compositeScore);

  // Comparative Analytics (This Week vs Last Week, This Month vs Last Month, First vs Reattempt, Independent vs Assisted, Easy vs Hard)
  const dayMs = 1000 * 60 * 60 * 24;
  const nowMs = now.getTime();
  const thisWeekAtts = scopedAttempts.filter((a) => nowMs - new Date(a.submitted_at).getTime() <= 7 * dayMs);
  const lastWeekAtts = scopedAttempts.filter((a) => {
    const age = nowMs - new Date(a.submitted_at).getTime();
    return age > 7 * dayMs && age <= 14 * dayMs;
  });
  const thisMonthAtts = scopedAttempts.filter((a) => nowMs - new Date(a.submitted_at).getTime() <= 30 * dayMs);
  const lastMonthAtts = scopedAttempts.filter((a) => {
    const age = nowMs - new Date(a.submitted_at).getTime();
    return age > 30 * dayMs && age <= 60 * dayMs;
  });

  const easyModRow = difficultyMatrix.filter((d) => d.tier === 'Easy' || d.tier === 'Moderate');
  const hardVeryHardRow = difficultyMatrix.filter((d) => d.tier === 'Hard' || d.tier === 'Very Hard');
  const emAtt = easyModRow.reduce((s, r) => s + r.attempted, 0);
  const emCor = easyModRow.reduce((s, r) => s + r.correct, 0);
  const hvAtt = hardVeryHardRow.reduce((s, r) => s + r.attempted, 0);
  const hvCor = hardVeryHardRow.reduce((s, r) => s + r.correct, 0);

  const assistedTotal = hintAssistedSolves + solutionAssistedSolves;

  const comparatives: ComparativeMetric[] = [
    {
      label: 'This Week vs Last Week',
      leftLabel: 'Last 7 Days',
      leftValue: `${thisWeekAtts.length} att · ${pct(thisWeekAtts.filter((a) => a.is_correct).length, thisWeekAtts.length)}%`,
      rightLabel: 'Prior 7 Days',
      rightValue: `${lastWeekAtts.length} att · ${pct(lastWeekAtts.filter((a) => a.is_correct).length, lastWeekAtts.length)}%`,
      deltaSummary: `${thisWeekAtts.length - lastWeekAtts.length >= 0 ? '+' : ''}${thisWeekAtts.length - lastWeekAtts.length} attempts`,
      positive: thisWeekAtts.length >= lastWeekAtts.length,
    },
    {
      label: 'This Month vs Last Month',
      leftLabel: 'Last 30 Days',
      leftValue: `${thisMonthAtts.length} att · ${pct(thisMonthAtts.filter((a) => a.is_correct).length, thisMonthAtts.length)}%`,
      rightLabel: 'Prior 30 Days',
      rightValue: `${lastMonthAtts.length} att · ${pct(lastMonthAtts.filter((a) => a.is_correct).length, lastMonthAtts.length)}%`,
      deltaSummary: `${thisMonthAtts.length - lastMonthAtts.length >= 0 ? '+' : ''}${thisMonthAtts.length - lastMonthAtts.length} attempts`,
      positive: thisMonthAtts.length >= lastMonthAtts.length,
    },
    {
      label: 'First Attempt vs Reattempt',
      leftLabel: 'First Attempt',
      leftValue: `${pct(firstAttemptCorrect, firstAttemptCount)}% (${firstAttemptCount})`,
      rightLabel: 'Reattempts',
      rightValue: reattemptCount > 0 ? `${pct(reattemptCorrect, reattemptCount)}% (${reattemptCount})` : 'No reattempts yet',
      deltaSummary:
        reattemptCount > 0
          ? `${pct(reattemptCorrect, reattemptCount) - pct(firstAttemptCorrect, firstAttemptCount) >= 0 ? '+' : ''}${pct(reattemptCorrect, reattemptCount) - pct(firstAttemptCorrect, firstAttemptCount)}% on reattempt`
          : 'Schedule revisions to measure recall',
      positive: reattemptCount > 0 ? pct(reattemptCorrect, reattemptCount) >= pct(firstAttemptCorrect, firstAttemptCount) : null,
    },
    {
      label: 'Independent vs Assisted Solves',
      leftLabel: 'Independent',
      leftValue: `${independentSolves} solves`,
      rightLabel: 'Hint / Solution Assisted',
      rightValue: `${assistedTotal} solves`,
      deltaSummary: `${pct(independentSolves, Math.max(1, independentSolves + assistedTotal))}% self-solved`,
      positive: independentSolves >= assistedTotal,
    },
    {
      label: 'Easy / Moderate vs Hard / Very Hard',
      leftLabel: 'Easy + Moderate',
      leftValue: emAtt > 0 ? `${pct(emCor, emAtt)}% (${emAtt})` : '0 attempts',
      rightLabel: 'Hard + Very Hard',
      rightValue: hvAtt > 0 ? `${pct(hvCor, hvAtt)}% (${hvAtt})` : '0 attempts',
      deltaSummary: hvAtt > 0 ? `${pct(emCor, emAtt) - pct(hvCor, hvAtt)}% difficulty gap` : 'Attempt Hard/Olympiad sets to benchmark',
      positive: hvAtt > 0 ? pct(hvCor, hvAtt) >= 60 : null,
    },
  ];

  // Data-backed local diagnostic summary (strictly grounded in computed numbers)
  const localDiagnosticSummary: string[] = [];
  if (scopedAttempts.length === 0) {
    localDiagnosticSummary.push(
      'No attempt records exist in the current filter scope yet. Complete practice or mock questions to unlock difficulty-weighted chapter strength and comparative insights.'
    );
  } else {
    localDiagnosticSummary.push(
      `Across ${attemptsByQuestion.size} unique questions (${scopedAttempts.length} total attempts), overall accuracy is ${pct(correctAttempts, scopedAttempts.length)}% with ${pct(firstAttemptCorrect, firstAttemptCount)}% first-attempt accuracy and ${independentSolves} independent solve(s).`
    );
    const weakChapters = chapterStrengths
      .filter((c) => c.tier === 'Developing' || c.tier === 'Moderate')
      .slice(0, 3);
    if (weakChapters.length > 0) {
      localDiagnosticSummary.push(
        `Priority improvement chapters (based on independent accuracy, Hard-tier performance, and mistake rate): ${weakChapters
          .map((c) => `${c.chapterName} (${c.tier}, ${c.metrics.firstAttemptAccuracy}% first-try)`)
          .join('; ')}.`
      );
    }
    const strongChapters = chapterStrengths
      .filter((c) => c.tier === 'Strong' || c.tier === 'Very Strong' || c.tier === 'Mastered')
      .slice(0, 3);
    if (strongChapters.length > 0) {
      localDiagnosticSummary.push(
        `Verified strong chapters: ${strongChapters
          .map((c) => `${c.chapterName} (${c.tier}, score ${c.compositeScore}/100)`)
          .join('; ')}.`
      );
    }
    if (delayedRecallCount === 0) {
      localDiagnosticSummary.push(
        'Delayed-recall evidence (reattempting >= 3 days later) is currently 0 — revisit solved Hard questions after 3+ days to validate true mastery.'
      );
    } else {
      localDiagnosticSummary.push(
        `Delayed-recall accuracy (>= 3 days gap): ${pct(delayedRecallCorrect, delayedRecallCount)}% across ${delayedRecallCount} retention check(s).`
      );
    }
  }

  return {
    generatedAt: now.toISOString(),
    overview: {
      totalQuestionsInScope: scopedQuestions.length,
      uniqueQuestionsAttempted: attemptsByQuestion.size,
      totalAttempts: scopedAttempts.length,
      correctAttempts,
      overallAccuracy: pct(correctAttempts, scopedAttempts.length),
      independentSolves,
      hintAssistedSolves,
      solutionAssistedSolves,
      firstAttemptCount,
      firstAttemptAccuracy: pct(firstAttemptCorrect, firstAttemptCount),
      reattemptCount,
      reattemptAccuracy: reattemptCount > 0 ? pct(reattemptCorrect, reattemptCount) : null,
      delayedRecallCount,
      delayedRecallAccuracy: delayedRecallCount > 0 ? pct(delayedRecallCorrect, delayedRecallCount) : null,
      avgTimeSec: scopedAttempts.length > 0 ? Math.round(totalTimeSec / scopedAttempts.length) : 0,
    },
    difficultyOriginBreakdown,
    difficultyMatrix,
    bookAnalytics,
    pyqIntelligence: {
      totalVerifiedPYQs: verifiedPYQs.length,
      excludedUnverifiedPYQs,
      jeeMainCount: verifiedPYQs.filter(
        (q) => q.exam_type === 'JEE Main' || q.source_classification === 'jee_main_pyq'
      ).length,
      jeeAdvancedCount: verifiedPYQs.filter(
        (q) => q.exam_type === 'JEE Advanced' || q.source_classification === 'jee_advanced_pyq'
      ).length,
      olympiadCount: verifiedPYQs.filter(
        (q) => q.exam_type === 'Physics Olympiad' || q.source_classification === 'physics_olympiad'
      ).length,
      yearBreakdown: pyqYearBreakdown,
      topFrequencyChapters: Array.from(pyqChapterFreq.values())
        .map((r) => ({
          chapterName: r.chapterName,
          subjectName: r.subjectName,
          pyqCount: r.pyqCount,
          accuracy: pct(r.correct, r.attempted),
        }))
        .sort((a, b) => b.pyqCount - a.pyqCount)
        .slice(0, 8),
      multiConceptPatterns: Array.from(multiConceptMap.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
    },
    chapterStrengths,
    comparatives,
    localDiagnosticSummary,
  };
}

export function buildPerformanceReportMarkdown(report: UltraAnalyticsReport): string {
  const lines: string[] = [
    '# YODHA Performance Intelligence Report',
    `Generated: ${new Date(report.generatedAt).toLocaleString()}`,
    '',
    '## Overview (Non-Inflated Database Records)',
    `- Unique Questions Attempted: ${report.overview.uniqueQuestionsAttempted} / ${report.overview.totalQuestionsInScope}`,
    `- Total Attempts: ${report.overview.totalAttempts}`,
    `- Overall Accuracy: ${report.overview.overallAccuracy}%`,
    `- First-Attempt Accuracy: ${report.overview.firstAttemptAccuracy}% (${report.overview.firstAttemptCount} questions)`,
    `- Independent Solves: ${report.overview.independentSolves} | Hint-Assisted: ${report.overview.hintAssistedSolves} | Solution-Assisted: ${report.overview.solutionAssistedSolves}`,
    `- Delayed Recall Accuracy (>=3d): ${report.overview.delayedRecallAccuracy !== null ? `${report.overview.delayedRecallAccuracy}%` : 'No delayed recall attempts yet'}`,
    '',
    '## Difficulty-Wise Performance Matrix',
    '| Difficulty | Attempted | Correct | Accuracy | Independent Solves | Avg Time (s) |',
    '|---|---:|---:|---:|---:|---:|',
    ...report.difficultyMatrix.map(
      (r) => `| ${r.tier} | ${r.attempted} | ${r.correct} | ${r.accuracy}% | ${r.independentSolves} | ${r.avgTimeSec}s |`
    ),
    '',
    '## Evidence-Based Chapter Strength (10-Criteria Evaluation)',
    ...report.chapterStrengths
      .filter((c) => c.tier !== 'Not Started')
      .slice(0, 15)
      .map(
        (c) =>
          `- **${c.chapterName}** (${c.subjectName}): **${c.tier}** (Score ${c.compositeScore}/100 · ${c.metrics.uniqueAttempted} unique · First-try ${c.metrics.firstAttemptAccuracy}%) — ${c.honestReason}`
      ),
    '',
    '## Data-Backed Diagnostic Notes',
    ...report.localDiagnosticSummary.map((s) => `- ${s}`),
  ];
  return lines.join('\n');
}
