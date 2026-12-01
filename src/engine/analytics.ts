import type {
  AttemptRecord,
  Chapter,
  DifficultyLevel,
  MasteryRecord,
  MistakeCategory,
  MistakeRecord,
  Question,
  RevisionScheduleRecord,
  SourceRecord,
  Subject,
  Topic,
} from '../types/qforge';
import { isIndependentAttempt } from './mastery';
import { isRevisionDue } from './revision';
import {
  getQuestionAuthor,
  getQuestionBookName,
  getQuestionExercise,
  getQuestionNumberLabel,
  isPYQQuestion,
} from './sources';
import { getPeriodDateBounds, parseLocalDateEnd, parseLocalDateStart, toLocalDateKey } from './targets';

export interface DimensionStatRow {
  key: string;
  label: string;
  sublabel?: string;
  totalQuestionsInBank: number;
  uniqueQuestionsAttempted: number;
  uniqueQuestionsSolvedCorrect: number;
  totalAttempts: number;
  correctAttempts: number;
  incorrectAttempts: number;
  accuracyPct: number;
  avgTimeSeconds: number;
  totalTimeSeconds: number;
}

export interface TimeSeriesPoint {
  label: string;
  key: string;
  uniqueQuestions: number;
  totalAttempts: number;
  correct: number;
  incorrect: number;
  accuracyPct: number;
  timeMinutes: number;
}

export interface HeatmapCell {
  date: string; // YYYY-MM-DD local
  uniqueQuestions: number;
  totalAttempts: number;
  correct: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface PeriodComparisonSummary {
  currentStart: string;
  currentEnd: string;
  previousStart: string;
  previousEnd: string;
  currentUnique: number;
  previousUnique: number;
  uniqueDelta: number;
  currentAttempts: number;
  previousAttempts: number;
  attemptsDelta: number;
  currentAccuracy: number;
  previousAccuracy: number;
  accuracyDelta: number;
  currentTimeSeconds: number;
  previousTimeSeconds: number;
  timeDeltaSeconds: number;
}

export interface DetailedQuestionAnalytics {
  // Unique vs Total Attempts — strictly separated!
  uniqueQuestionsAttempted: number;
  uniqueQuestionsSolvedCorrect: number;
  totalAttempts: number;
  correctAttempts: number;
  incorrectAttempts: number;
  unansweredAttempts: number;
  skippedAttempts: number;
  accuracyPct: number;
  independentAccuracyPct: number;
  assistedAccuracyPct: number;
  totalTimeSpentSeconds: number;
  avgTimePerAttemptSeconds: number;
  avgTimePerUniqueQuestionSeconds: number;

  // Period counts (always relative to `now`, local timezone)
  periodCounts: {
    daily: { unique: number; attempts: number };
    weekly: { unique: number; attempts: number };
    monthly: { unique: number; attempts: number };
    yearly: { unique: number; attempts: number };
  };

  // Current vs previous period comparison for selected date range
  comparison: PeriodComparisonSummary;

  // Time-series & calendar heatmap
  dailySeries: TimeSeriesPoint[];
  weeklySeries: TimeSeriesPoint[];
  monthlySeries: TimeSeriesPoint[];
  yearlySeries: TimeSeriesPoint[];
  heatmap91Days: HeatmapCell[];

  // Breakdowns
  subjectBreakdown: DimensionStatRow[];
  chapterBreakdown: DimensionStatRow[];
  topicBreakdown: DimensionStatRow[];
  difficultyBreakdown: DimensionStatRow[];
  pyqVsNormal: {
    pyq: DimensionStatRow;
    normal: DimensionStatRow;
  };
  bookBreakdown: DimensionStatRow[];
  authorBreakdown: DimensionStatRow[];
  exerciseBreakdown: DimensionStatRow[];
  questionNumberBreakdown: DimensionStatRow[];
}

export interface PerformanceAnalyticsSummary {
  totalAttempts: number;
  uniqueQuestionsAttempted: number;
  uniqueQuestionsToday: number;
  attemptsToday: number;
  independentAttempts: number;
  independentCorrect: number;
  independentAccuracy: number; // 0..100
  assistedAttempts: number;
  assistedCorrect: number;
  assistedAccuracy: number; // 0..100
  avgSolvingTimeSeconds: number;
  totalTimeSpentSeconds: number;
  revisionRetentionRate: number; // 0..100
  dueRevisionsCount: number;
  difficultyStats: {
    difficulty: DifficultyLevel;
    attempts: number;
    uniqueQuestions: number;
    independentAccuracy: number;
    avgTimeSeconds: number;
  }[];
  subjectStats: {
    subjectId: string;
    subjectName: string;
    totalQuestions: number;
    attemptedQuestions: number;
    masteredQuestions: number;
    independentAccuracy: number;
    avgTimeSeconds: number;
  }[];
  weakTopics: {
    topicId: string;
    topicName: string;
    subjectName: string;
    independentAccuracy: number;
    mistakeCount: number;
    attempts: number;
  }[];
  mistakeBreakdown: {
    category: MistakeCategory;
    count: number;
    unresolved: number;
  }[];
}

const ALL_DIFFICULTIES: DifficultyLevel[] = ['Foundation', 'Moderate', 'Challenging', 'Olympiad'];

export const CANONICAL_MISTAKE_CATEGORIES: MistakeCategory[] = [
  'Conceptual mistake',
  'Calculation mistake',
  'Formula mistake',
  'Misreading',
  'Silly mistake',
  'Time-management issue',
  'Guessing error',
  'Unresolved doubt',
];

export function normalizeMistakeCategory(cat: MistakeCategory): MistakeCategory {
  switch (cat) {
    case 'Conceptual error':
      return 'Conceptual mistake';
    case 'Calculation error':
      return 'Calculation mistake';
    case 'Formula error':
      return 'Formula mistake';
    case 'Interpretation error':
      return 'Misreading';
    case 'Time-management error':
      return 'Time-management issue';
    case 'Logical error':
    case 'Strategy error':
      return 'Conceptual mistake';
    default:
      return cat;
  }
}

function getAttemptOutcome(att: AttemptRecord): 'correct' | 'incorrect' | 'unanswered' | 'skipped' {
  if (att.status) return att.status;
  if (!att.answer_submitted?.trim()) return 'unanswered';
  return att.is_correct ? 'correct' : 'incorrect';
}

function buildDimensionRows(params: {
  questions: Question[];
  attempts: AttemptRecord[];
  getKey: (q: Question) => { key: string; label: string; sublabel?: string } | null;
}): DimensionStatRow[] {
  const { questions, attempts, getKey } = params;
  const qById = new Map(questions.map((q) => [q.id, q]));

  const buckets = new Map<
    string,
    {
      label: string;
      sublabel?: string;
      bankQIds: Set<string>;
      uniqueAttempted: Set<string>;
      uniqueCorrect: Set<string>;
      totalAttempts: number;
      correctAttempts: number;
      incorrectAttempts: number;
      totalTimeSeconds: number;
    }
  >();

  const ensureBucket = (key: string, label: string, sublabel?: string) => {
    let b = buckets.get(key);
    if (!b) {
      b = {
        label,
        sublabel,
        bankQIds: new Set(),
        uniqueAttempted: new Set(),
        uniqueCorrect: new Set(),
        totalAttempts: 0,
        correctAttempts: 0,
        incorrectAttempts: 0,
        totalTimeSeconds: 0,
      };
      buckets.set(key, b);
    }
    return b;
  };

  for (const q of questions) {
    if (q.deleted_at) continue;
    const info = getKey(q);
    if (!info) continue;
    ensureBucket(info.key, info.label, info.sublabel).bankQIds.add(q.id);
  }

  for (const att of attempts) {
    const q = qById.get(att.question_id);
    if (!q) continue;
    const info = getKey(q);
    if (!info) continue;
    const b = ensureBucket(info.key, info.label, info.sublabel);
    const outcome = getAttemptOutcome(att);
    b.totalAttempts += 1;
    b.totalTimeSeconds += att.time_spent;
    if (outcome !== 'skipped' && outcome !== 'unanswered') {
      b.uniqueAttempted.add(att.question_id);
      if (outcome === 'correct') {
        b.correctAttempts += 1;
        b.uniqueCorrect.add(att.question_id);
      } else {
        b.incorrectAttempts += 1;
      }
    }
  }

  return Array.from(buckets.entries()).map(([key, b]) => {
    const graded = b.correctAttempts + b.incorrectAttempts;
    return {
      key,
      label: b.label,
      sublabel: b.sublabel,
      totalQuestionsInBank: b.bankQIds.size,
      uniqueQuestionsAttempted: b.uniqueAttempted.size,
      uniqueQuestionsSolvedCorrect: b.uniqueCorrect.size,
      totalAttempts: b.totalAttempts,
      correctAttempts: b.correctAttempts,
      incorrectAttempts: b.incorrectAttempts,
      accuracyPct: graded > 0 ? Math.round((b.correctAttempts / graded) * 100) : 0,
      avgTimeSeconds: b.totalAttempts > 0 ? Math.round(b.totalTimeSeconds / b.totalAttempts) : 0,
      totalTimeSeconds: b.totalTimeSeconds,
    };
  });
}

function summarizeAttemptSlice(atts: AttemptRecord[]) {
  const uniqueSet = new Set<string>();
  let correct = 0;
  let incorrect = 0;
  let totalTime = 0;

  for (const a of atts) {
    totalTime += a.time_spent;
    const outcome = getAttemptOutcome(a);
    if (outcome !== 'skipped' && outcome !== 'unanswered') {
      uniqueSet.add(a.question_id);
      if (outcome === 'correct') correct += 1;
      else incorrect += 1;
    }
  }
  const graded = correct + incorrect;
  return {
    unique: uniqueSet.size,
    attempts: atts.length,
    accuracy: graded > 0 ? Math.round((correct / graded) * 100) : 0,
    totalTime,
  };
}

/**
 * Full Question Analytics engine supporting custom date ranges, period comparisons,
 * heatmaps, time-series graphs, PYQ vs Normal, and Book/Author/Exercise/Q-number analytics.
 */
export function computeDetailedAnalytics(params: {
  questions: Question[];
  attempts: AttemptRecord[];
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  sources: SourceRecord[];
  startDate?: string; // YYYY-MM-DD local
  endDate?: string; // YYYY-MM-DD local
  now?: Date;
}): DetailedQuestionAnalytics {
  const { questions, attempts, subjects, chapters, topics, sources } = params;
  const now = params.now ?? new Date();
  const activeQuestions = questions.filter((q) => !q.deleted_at);
  const allQuestionsMap = new Map(questions.map((q) => [q.id, q]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  // Default custom range: last 30 days inclusive
  const defaultEnd = toLocalDateKey(now);
  const d30 = new Date(now);
  d30.setDate(d30.getDate() - 29);
  const defaultStart = toLocalDateKey(d30);

  const rangeStart = params.startDate || defaultStart;
  const rangeEnd = params.endDate || defaultEnd;
  const startMs = parseLocalDateStart(rangeStart).getTime();
  const endMs = parseLocalDateEnd(rangeEnd).getTime();

  // Filter attempts within chosen date range
  const rangeAttempts = attempts.filter((a) => {
    const ms = new Date(a.submitted_at).getTime();
    return !Number.isNaN(ms) && ms >= startMs && ms <= endMs;
  });

  // Compute equal-length previous period for comparison
  const spanDays = Math.max(1, Math.round((endMs - startMs) / (24 * 3600 * 1000)));
  const prevEndDate = new Date(parseLocalDateStart(rangeStart).getTime() - 24 * 3600 * 1000);
  const prevStartDate = new Date(prevEndDate.getTime() - (spanDays - 1) * 24 * 3600 * 1000);
  const prevStartKey = toLocalDateKey(prevStartDate);
  const prevEndKey = toLocalDateKey(prevEndDate);
  const prevStartMs = parseLocalDateStart(prevStartKey).getTime();
  const prevEndMs = parseLocalDateEnd(prevEndKey).getTime();

  const previousAttempts = attempts.filter((a) => {
    const ms = new Date(a.submitted_at).getTime();
    return !Number.isNaN(ms) && ms >= prevStartMs && ms <= prevEndMs;
  });

  const curSum = summarizeAttemptSlice(rangeAttempts);
  const prevSum = summarizeAttemptSlice(previousAttempts);

  const comparison: PeriodComparisonSummary = {
    currentStart: rangeStart,
    currentEnd: rangeEnd,
    previousStart: prevStartKey,
    previousEnd: prevEndKey,
    currentUnique: curSum.unique,
    previousUnique: prevSum.unique,
    uniqueDelta: curSum.unique - prevSum.unique,
    currentAttempts: curSum.attempts,
    previousAttempts: prevSum.attempts,
    attemptsDelta: curSum.attempts - prevSum.attempts,
    currentAccuracy: curSum.accuracy,
    previousAccuracy: prevSum.accuracy,
    accuracyDelta: curSum.accuracy - prevSum.accuracy,
    currentTimeSeconds: curSum.totalTime,
    previousTimeSeconds: prevSum.totalTime,
    timeDeltaSeconds: curSum.totalTime - prevSum.totalTime,
  };

  // Core counts inside selected range (Unique vs Attempts strictly separated)
  const uniqueAttemptedSet = new Set<string>();
  const uniqueCorrectSet = new Set<string>();
  let correctAttempts = 0;
  let incorrectAttempts = 0;
  let unansweredAttempts = 0;
  let skippedAttempts = 0;
  let indAttempts = 0;
  let indCorrect = 0;
  let assAttempts = 0;
  let assCorrect = 0;
  let totalTimeSpentSeconds = 0;

  for (const att of rangeAttempts) {
    totalTimeSpentSeconds += att.time_spent;
    const outcome = getAttemptOutcome(att);
    if (outcome === 'skipped') {
      skippedAttempts += 1;
      continue;
    }
    if (outcome === 'unanswered') {
      unansweredAttempts += 1;
      continue;
    }
    uniqueAttemptedSet.add(att.question_id);
    if (outcome === 'correct') {
      correctAttempts += 1;
      uniqueCorrectSet.add(att.question_id);
    } else {
      incorrectAttempts += 1;
    }

    if (isIndependentAttempt(att)) {
      indAttempts += 1;
      if (outcome === 'correct') indCorrect += 1;
    } else {
      assAttempts += 1;
      if (outcome === 'correct') assCorrect += 1;
    }
  }

  const graded = correctAttempts + incorrectAttempts;
  const accuracyPct = graded > 0 ? Math.round((correctAttempts / graded) * 100) : 0;
  const independentAccuracyPct = indAttempts > 0 ? Math.round((indCorrect / indAttempts) * 100) : 0;
  const assistedAccuracyPct = assAttempts > 0 ? Math.round((assCorrect / assAttempts) * 100) : 0;
  const avgTimePerAttemptSeconds =
    rangeAttempts.length > 0 ? Math.round(totalTimeSpentSeconds / rangeAttempts.length) : 0;
  const avgTimePerUniqueQuestionSeconds =
    uniqueAttemptedSet.size > 0 ? Math.round(totalTimeSpentSeconds / uniqueAttemptedSet.size) : 0;

  // Daily / Weekly / Monthly / Yearly counts relative to `now`
  const countInBounds = (bounds: { startDate: string; endDate: string }) => {
    const sMs = parseLocalDateStart(bounds.startDate).getTime();
    const eMs = parseLocalDateEnd(bounds.endDate).getTime();
    const uniq = new Set<string>();
    let count = 0;
    for (const a of attempts) {
      const outcome = getAttemptOutcome(a);
      if (outcome === 'skipped' || outcome === 'unanswered') continue;
      const ms = new Date(a.submitted_at).getTime();
      if (ms >= sMs && ms <= eMs) {
        count += 1;
        uniq.add(a.question_id);
      }
    }
    return { unique: uniq.size, attempts: count };
  };

  const periodCounts = {
    daily: countInBounds(getPeriodDateBounds('daily', now)),
    weekly: countInBounds(getPeriodDateBounds('weekly', now)),
    monthly: countInBounds(getPeriodDateBounds('monthly', now)),
    yearly: countInBounds(getPeriodDateBounds('yearly', now)),
  };

  // Daily series over selected range (up to 31 days; if longer, last 31 days of range)
  const dailySeries: TimeSeriesPoint[] = [];
  const dailyBuckets = new Map<string, AttemptRecord[]>();
  for (const a of rangeAttempts) {
    const k = toLocalDateKey(new Date(a.submitted_at));
    const arr = dailyBuckets.get(k) ?? [];
    arr.push(a);
    dailyBuckets.set(k, arr);
  }
  const endCursor = parseLocalDateStart(rangeEnd);
  const startCursor = parseLocalDateStart(rangeStart);
  const effectiveDays = Math.min(31, Math.max(1, Math.round((endCursor.getTime() - startCursor.getTime()) / 86400000) + 1));
  const seriesStart = new Date(endCursor);
  seriesStart.setDate(endCursor.getDate() - (effectiveDays - 1));

  for (let i = 0; i < effectiveDays; i++) {
    const d = new Date(seriesStart);
    d.setDate(seriesStart.getDate() + i);
    const key = toLocalDateKey(d);
    const list = dailyBuckets.get(key) ?? [];
    const uniq = new Set<string>();
    let cor = 0;
    let inc = 0;
    let sec = 0;
    for (const a of list) {
      sec += a.time_spent;
      const out = getAttemptOutcome(a);
      if (out === 'correct') {
        cor += 1;
        uniq.add(a.question_id);
      } else if (out === 'incorrect') {
        inc += 1;
        uniq.add(a.question_id);
      }
    }
    dailySeries.push({
      key,
      label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      uniqueQuestions: uniq.size,
      totalAttempts: list.length,
      correct: cor,
      incorrect: inc,
      accuracyPct: cor + inc > 0 ? Math.round((cor / (cor + inc)) * 100) : 0,
      timeMinutes: Math.round((sec / 60) * 10) / 10,
    });
  }

  // Weekly series (last 8 weeks)
  const weeklySeries: TimeSeriesPoint[] = [];
  for (let w = 7; w >= 0; w--) {
    const ref = new Date(now);
    ref.setDate(ref.getDate() - w * 7);
    const bounds = getPeriodDateBounds('weekly', ref);
    const sMs = parseLocalDateStart(bounds.startDate).getTime();
    const eMs = parseLocalDateEnd(bounds.endDate).getTime();
    const list = attempts.filter((a) => {
      const ms = new Date(a.submitted_at).getTime();
      return ms >= sMs && ms <= eMs;
    });
    const uniq = new Set<string>();
    let cor = 0;
    let inc = 0;
    let sec = 0;
    for (const a of list) {
      sec += a.time_spent;
      const out = getAttemptOutcome(a);
      if (out === 'correct') {
        cor += 1;
        uniq.add(a.question_id);
      } else if (out === 'incorrect') {
        inc += 1;
        uniq.add(a.question_id);
      }
    }
    const startObj = parseLocalDateStart(bounds.startDate);
    weeklySeries.push({
      key: bounds.startDate,
      label: `Wk ${startObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
      uniqueQuestions: uniq.size,
      totalAttempts: list.length,
      correct: cor,
      incorrect: inc,
      accuracyPct: cor + inc > 0 ? Math.round((cor / (cor + inc)) * 100) : 0,
      timeMinutes: Math.round((sec / 60) * 10) / 10,
    });
  }

  // Monthly series (last 6 months)
  const monthlySeries: TimeSeriesPoint[] = [];
  for (let m = 5; m >= 0; m--) {
    const ref = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const bounds = getPeriodDateBounds('monthly', ref);
    const sMs = parseLocalDateStart(bounds.startDate).getTime();
    const eMs = parseLocalDateEnd(bounds.endDate).getTime();
    const list = attempts.filter((a) => {
      const ms = new Date(a.submitted_at).getTime();
      return ms >= sMs && ms <= eMs;
    });
    const uniq = new Set<string>();
    let cor = 0;
    let inc = 0;
    let sec = 0;
    for (const a of list) {
      sec += a.time_spent;
      const out = getAttemptOutcome(a);
      if (out === 'correct') {
        cor += 1;
        uniq.add(a.question_id);
      } else if (out === 'incorrect') {
        inc += 1;
        uniq.add(a.question_id);
      }
    }
    monthlySeries.push({
      key: `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}`,
      label: ref.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }),
      uniqueQuestions: uniq.size,
      totalAttempts: list.length,
      correct: cor,
      incorrect: inc,
      accuracyPct: cor + inc > 0 ? Math.round((cor / (cor + inc)) * 100) : 0,
      timeMinutes: Math.round((sec / 60) * 10) / 10,
    });
  }

  // Yearly series (last 3 years including current)
  const yearlySeries: TimeSeriesPoint[] = [];
  const currentYear = now.getFullYear();
  for (let y = currentYear - 2; y <= currentYear; y++) {
    const sMs = parseLocalDateStart(`${y}-01-01`).getTime();
    const eMs = parseLocalDateEnd(`${y}-12-31`).getTime();
    const list = attempts.filter((a) => {
      const ms = new Date(a.submitted_at).getTime();
      return ms >= sMs && ms <= eMs;
    });
    const uniq = new Set<string>();
    let cor = 0;
    let inc = 0;
    let sec = 0;
    for (const a of list) {
      sec += a.time_spent;
      const out = getAttemptOutcome(a);
      if (out === 'correct') {
        cor += 1;
        uniq.add(a.question_id);
      } else if (out === 'incorrect') {
        inc += 1;
        uniq.add(a.question_id);
      }
    }
    yearlySeries.push({
      key: String(y),
      label: String(y),
      uniqueQuestions: uniq.size,
      totalAttempts: list.length,
      correct: cor,
      incorrect: inc,
      accuracyPct: cor + inc > 0 ? Math.round((cor / (cor + inc)) * 100) : 0,
      timeMinutes: Math.round((sec / 60) * 10) / 10,
    });
  }

  // 91-Day (13-week) Local Activity Calendar Heatmap
  const allDailyBuckets = new Map<string, AttemptRecord[]>();
  for (const a of attempts) {
    const k = toLocalDateKey(new Date(a.submitted_at));
    const arr = allDailyBuckets.get(k) ?? [];
    arr.push(a);
    allDailyBuckets.set(k, arr);
  }
  const heatmap91Days: HeatmapCell[] = [];
  for (let i = 90; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = toLocalDateKey(d);
    const list = allDailyBuckets.get(key) ?? [];
    const uniq = new Set<string>();
    let cor = 0;
    for (const a of list) {
      const out = getAttemptOutcome(a);
      if (out !== 'skipped' && out !== 'unanswered') {
        uniq.add(a.question_id);
        if (out === 'correct') cor += 1;
      }
    }
    const count = uniq.size;
    const intensity: HeatmapCell['intensity'] =
      count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
    heatmap91Days.push({
      date: key,
      uniqueQuestions: count,
      totalAttempts: list.length,
      correct: cor,
      intensity,
    });
  }

  // Granular Breakdowns (using allQuestionsMap for historical integrity + activeQuestions for bank totals)
  const combinedForBreakdowns = Array.from(allQuestionsMap.values());

  const subjectBreakdown = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const s = subjectById.get(q.subject_id);
      return s ? { key: s.id, label: s.name } : null;
    },
  }).sort((a, b) => b.totalAttempts - a.totalAttempts || a.label.localeCompare(b.label));

  const chapterBreakdown = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const ch = chapterById.get(q.chapter_id);
      const s = subjectById.get(q.subject_id);
      return ch ? { key: ch.id, label: ch.name, sublabel: s?.name } : null;
    },
  }).sort((a, b) => b.totalAttempts - a.totalAttempts || b.totalQuestionsInBank - a.totalQuestionsInBank);

  const topicBreakdown = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const tp = topicById.get(q.topic_id);
      const ch = chapterById.get(q.chapter_id);
      return tp ? { key: tp.id, label: tp.name, sublabel: ch?.name } : null;
    },
  }).sort((a, b) => b.totalAttempts - a.totalAttempts || b.totalQuestionsInBank - a.totalQuestionsInBank);

  const difficultyBreakdown = ALL_DIFFICULTIES.map((diff) => {
    const row = buildDimensionRows({
      questions: combinedForBreakdowns.filter((q) => q.difficulty === diff),
      attempts: rangeAttempts.filter((a) => allQuestionsMap.get(a.question_id)?.difficulty === diff),
      getKey: () => ({ key: diff, label: diff }),
    })[0];
    return (
      row ?? {
        key: diff,
        label: diff,
        totalQuestionsInBank: activeQuestions.filter((q) => q.difficulty === diff).length,
        uniqueQuestionsAttempted: 0,
        uniqueQuestionsSolvedCorrect: 0,
        totalAttempts: 0,
        correctAttempts: 0,
        incorrectAttempts: 0,
        accuracyPct: 0,
        avgTimeSeconds: 0,
        totalTimeSeconds: 0,
      }
    );
  });

  // PYQ vs Normal Practice
  const pyqNormalRows = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const pyq = isPYQQuestion(q, sourceById.get(q.source_id));
      return pyq
        ? { key: 'pyq', label: 'PYQ Questions' }
        : { key: 'normal', label: 'Normal Practice & Books' };
    },
  });
  const emptyDim = (key: string, label: string): DimensionStatRow => ({
    key,
    label,
    totalQuestionsInBank: 0,
    uniqueQuestionsAttempted: 0,
    uniqueQuestionsSolvedCorrect: 0,
    totalAttempts: 0,
    correctAttempts: 0,
    incorrectAttempts: 0,
    accuracyPct: 0,
    avgTimeSeconds: 0,
    totalTimeSeconds: 0,
  });

  const pyqVsNormal = {
    pyq: pyqNormalRows.find((r) => r.key === 'pyq') ?? emptyDim('pyq', 'PYQ Questions'),
    normal: pyqNormalRows.find((r) => r.key === 'normal') ?? emptyDim('normal', 'Normal Practice & Books'),
  };

  // Book-wise, Author-wise, Exercise-wise, Question-number-wise
  const bookBreakdown = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const src = sourceById.get(q.source_id);
      const book = getQuestionBookName(q, src);
      if (!book) return null;
      const author = getQuestionAuthor(q, src);
      return { key: book.toLowerCase(), label: book, sublabel: author || undefined };
    },
  }).sort((a, b) => b.totalAttempts - a.totalAttempts || b.totalQuestionsInBank - a.totalQuestionsInBank);

  const authorBreakdown = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const author = getQuestionAuthor(q, sourceById.get(q.source_id));
      if (!author) return null;
      return { key: author.toLowerCase(), label: author };
    },
  }).sort((a, b) => b.totalAttempts - a.totalAttempts || b.totalQuestionsInBank - a.totalQuestionsInBank);

  const exerciseBreakdown = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const src = sourceById.get(q.source_id);
      const ex = getQuestionExercise(q, src);
      if (!ex) return null;
      const book = getQuestionBookName(q, src);
      return { key: `${book.toLowerCase()}::${ex.toLowerCase()}`, label: ex, sublabel: book || src?.name };
    },
  }).sort((a, b) => b.totalAttempts - a.totalAttempts || b.totalQuestionsInBank - a.totalQuestionsInBank);

  const questionNumberBreakdown = buildDimensionRows({
    questions: combinedForBreakdowns,
    attempts: rangeAttempts,
    getKey: (q) => {
      const src = sourceById.get(q.source_id);
      const qNum = getQuestionNumberLabel(q, src);
      if (!qNum) return null;
      const book = getQuestionBookName(q, src);
      const ex = getQuestionExercise(q, src);
      const ctx = [book || q.exam_type, ex].filter(Boolean).join(' · ');
      return {
        key: `${q.id}`,
        label: `Q.${qNum} (${q.code})`,
        sublabel: ctx || undefined,
      };
    },
  }).sort((a, b) => b.totalAttempts - a.totalAttempts || a.label.localeCompare(b.label));

  return {
    uniqueQuestionsAttempted: uniqueAttemptedSet.size,
    uniqueQuestionsSolvedCorrect: uniqueCorrectSet.size,
    totalAttempts: rangeAttempts.length,
    correctAttempts,
    incorrectAttempts,
    unansweredAttempts,
    skippedAttempts,
    accuracyPct,
    independentAccuracyPct,
    assistedAccuracyPct,
    totalTimeSpentSeconds,
    avgTimePerAttemptSeconds,
    avgTimePerUniqueQuestionSeconds,
    periodCounts,
    comparison,
    dailySeries,
    weeklySeries,
    monthlySeries,
    yearlySeries,
    heatmap91Days,
    subjectBreakdown,
    chapterBreakdown,
    topicBreakdown,
    difficultyBreakdown,
    pyqVsNormal,
    bookBreakdown,
    authorBreakdown,
    exerciseBreakdown,
    questionNumberBreakdown,
  };
}

export function computePerformanceAnalytics(params: {
  questions: Question[];
  attempts: AttemptRecord[];
  mistakes: MistakeRecord[];
  revisions: RevisionScheduleRecord[];
  masteryMap: Record<string, MasteryRecord>;
  subjects: Subject[];
  topics: Topic[];
  now?: Date;
}): PerformanceAnalyticsSummary {
  const { questions, attempts, mistakes, revisions, masteryMap, subjects, topics } = params;
  const now = params.now ?? new Date();
  const activeQuestions = questions.filter((q) => !q.deleted_at);
  const questionById = new Map(activeQuestions.map((q) => [q.id, q]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  let attemptsToday = 0;
  const uniqueTodaySet = new Set<string>();
  const uniqueAllSet = new Set<string>();
  let independentAttempts = 0;
  let independentCorrect = 0;
  let assistedAttempts = 0;
  let assistedCorrect = 0;
  let totalTime = 0;

  let revisionAttempts = 0;
  let revisionIndependentCorrect = 0;

  for (const att of attempts) {
    totalTime += att.time_spent;
    const outcome = getAttemptOutcome(att);
    const isGraded = outcome !== 'skipped' && outcome !== 'unanswered';
    if (isGraded) {
      uniqueAllSet.add(att.question_id);
    }
    if (new Date(att.submitted_at).getTime() >= startOfToday.getTime()) {
      attemptsToday += 1;
      if (isGraded) uniqueTodaySet.add(att.question_id);
    }
    if (!isGraded) continue;

    const ind = isIndependentAttempt(att);
    if (ind) {
      independentAttempts += 1;
      if (att.is_correct) independentCorrect += 1;
    } else {
      assistedAttempts += 1;
      if (att.is_correct) assistedCorrect += 1;
    }
    if (att.attempt_mode === 'revision') {
      revisionAttempts += 1;
      if (ind && att.is_correct) revisionIndependentCorrect += 1;
    }
  }

  const independentAccuracy =
    independentAttempts > 0 ? Math.round((independentCorrect / independentAttempts) * 100) : 0;
  const assistedAccuracy =
    assistedAttempts > 0 ? Math.round((assistedCorrect / assistedAttempts) * 100) : 0;
  const avgSolvingTimeSeconds = attempts.length > 0 ? Math.round(totalTime / attempts.length) : 0;
  const revisionRetentionRate =
    revisionAttempts > 0 ? Math.round((revisionIndependentCorrect / revisionAttempts) * 100) : independentAccuracy;

  const dueRevisionsCount = revisions.filter(
    (r) => questionById.has(r.question_id) && isRevisionDue(r, now)
  ).length;

  const difficultyStats = ALL_DIFFICULTIES.map((difficulty) => {
    const matching = attempts.filter((a) => questionById.get(a.question_id)?.difficulty === difficulty);
    const uniq = new Set(matching.map((a) => a.question_id));
    const ind = matching.filter((a) => isIndependentAttempt(a));
    const indCorrect = ind.filter((a) => a.is_correct).length;
    const sumTime = matching.reduce((acc, a) => acc + a.time_spent, 0);
    return {
      difficulty,
      attempts: matching.length,
      uniqueQuestions: uniq.size,
      independentAccuracy: ind.length > 0 ? Math.round((indCorrect / ind.length) * 100) : 0,
      avgTimeSeconds: matching.length > 0 ? Math.round(sumTime / matching.length) : 0,
    };
  });

  const subjectStats = subjects
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((subj) => {
      const subjQuestions = activeQuestions.filter((q) => q.subject_id === subj.id);
      const subjQIds = new Set(subjQuestions.map((q) => q.id));
      const subjAttempts = attempts.filter((a) => subjQIds.has(a.question_id));
      const ind = subjAttempts.filter((a) => isIndependentAttempt(a));
      const indCorrect = ind.filter((a) => a.is_correct).length;
      const attemptedQSet = new Set(subjAttempts.map((a) => a.question_id));
      const masteredCount = subjQuestions.filter(
        (q) => masteryMap[q.id]?.mastery_stage === 'mastered'
      ).length;
      const sumTime = subjAttempts.reduce((acc, a) => acc + a.time_spent, 0);

      return {
        subjectId: subj.id,
        subjectName: subj.name,
        totalQuestions: subjQuestions.length,
        attemptedQuestions: attemptedQSet.size,
        masteredQuestions: masteredCount,
        independentAccuracy: ind.length > 0 ? Math.round((indCorrect / ind.length) * 100) : 0,
        avgTimeSeconds: subjAttempts.length > 0 ? Math.round(sumTime / subjAttempts.length) : 0,
      };
    });

  const topicPerfMap = new Map<
    string,
    { attempts: number; indAttempts: number; indCorrect: number; mistakes: number; subjectId: string }
  >();

  for (const att of attempts) {
    const q = questionById.get(att.question_id);
    if (!q) continue;
    const entry = topicPerfMap.get(q.topic_id) ?? {
      attempts: 0,
      indAttempts: 0,
      indCorrect: 0,
      mistakes: 0,
      subjectId: q.subject_id,
    };
    entry.attempts += 1;
    if (isIndependentAttempt(att)) {
      entry.indAttempts += 1;
      if (att.is_correct) entry.indCorrect += 1;
    }
    topicPerfMap.set(q.topic_id, entry);
  }

  for (const m of mistakes) {
    const q = questionById.get(m.question_id);
    if (!q) continue;
    const entry = topicPerfMap.get(q.topic_id) ?? {
      attempts: 0,
      indAttempts: 0,
      indCorrect: 0,
      mistakes: 0,
      subjectId: q.subject_id,
    };
    if (!m.resolved) entry.mistakes += 1;
    topicPerfMap.set(q.topic_id, entry);
  }

  const topicById = new Map(topics.map((t) => [t.id, t]));
  const weakTopics = Array.from(topicPerfMap.entries())
    .map(([topicId, stat]) => {
      const indAcc = stat.indAttempts > 0 ? Math.round((stat.indCorrect / stat.indAttempts) * 100) : 0;
      const topic = topicById.get(topicId);
      const subject = subjectById.get(stat.subjectId);
      return {
        topicId,
        topicName: topic?.name ?? 'General Topic',
        subjectName: subject?.name ?? 'Physics',
        independentAccuracy: indAcc,
        mistakeCount: stat.mistakes,
        attempts: stat.attempts,
      };
    })
    .filter((t) => t.attempts > 0 && (t.independentAccuracy < 75 || t.mistakeCount > 0))
    .sort((a, b) => a.independentAccuracy - b.independentAccuracy || b.mistakeCount - a.mistakeCount)
    .slice(0, 6);

  const mistakeBreakdown = CANONICAL_MISTAKE_CATEGORIES.map((category) => {
    const matching = mistakes.filter((m) => normalizeMistakeCategory(m.mistake_category) === category);
    return {
      category,
      count: matching.length,
      unresolved: matching.filter((m) => !m.resolved).length,
    };
  });

  return {
    totalAttempts: attempts.length,
    uniqueQuestionsAttempted: uniqueAllSet.size,
    uniqueQuestionsToday: uniqueTodaySet.size,
    attemptsToday,
    independentAttempts,
    independentCorrect,
    independentAccuracy,
    assistedAttempts,
    assistedCorrect,
    assistedAccuracy,
    avgSolvingTimeSeconds,
    totalTimeSpentSeconds: totalTime,
    revisionRetentionRate,
    dueRevisionsCount,
    difficultyStats,
    subjectStats,
    weakTopics,
    mistakeBreakdown,
  };
}

export interface RecommendedQuestion {
  question: Question;
  reason: string;
  priority: number;
}

export function recommendNextQuestions(params: {
  questions: Question[];
  revisions: RevisionScheduleRecord[];
  masteryMap: Record<string, MasteryRecord>;
  mistakes: MistakeRecord[];
  now?: Date;
  limit?: number;
}): RecommendedQuestion[] {
  const { questions, revisions, masteryMap, mistakes, limit = 5 } = params;
  const now = params.now ?? new Date();
  const revByQ = new Map(revisions.map((r) => [r.question_id, r]));
  const unresolvedMistakeQIds = new Set(mistakes.filter((m) => !m.resolved).map((m) => m.question_id));

  const scored: RecommendedQuestion[] = [];

  for (const q of questions) {
    if (q.deleted_at) continue;
    const rev = revByQ.get(q.id);
    const mastery = masteryMap[q.id];
    const stage = mastery?.mastery_stage ?? 'unseen';

    if (unresolvedMistakeQIds.has(q.id)) {
      scored.push({
        question: q,
        reason: 'Unresolved mistake logged — reattempt independently',
        priority: 100,
      });
    } else if (rev && isRevisionDue(rev, now)) {
      scored.push({
        question: q,
        reason: `Revision due (${rev.review_status}) — verify delayed retrieval`,
        priority: 90,
      });
    } else if (stage === 'assisted_solved') {
      scored.push({
        question: q,
        reason: 'Previously solved with hints — prove independent mastery',
        priority: 80,
      });
    } else if (stage === 'incorrect' || stage === 'attempted') {
      scored.push({
        question: q,
        reason: 'Attempted earlier without correct solution',
        priority: 75,
      });
    } else if (stage === 'unseen') {
      scored.push({
        question: q,
        reason: `Unseen ${q.difficulty} problem to expand coverage`,
        priority: 60,
      });
    } else if (stage === 'independent_solved' || stage === 'under_revision') {
      scored.push({
        question: q,
        reason: 'Ready for delayed retrieval check',
        priority: 40,
      });
    }
  }

  return scored.sort((a, b) => b.priority - a.priority).slice(0, limit);
}
