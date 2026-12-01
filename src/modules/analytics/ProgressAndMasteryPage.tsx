import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Layers,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import {
  computeDetailedAnalytics,
  type DimensionStatRow,
} from '../../engine/analytics';
import {
  aggregateGroupMastery,
  ALL_MANUAL_MASTERY_STAGES,
  masteryStageLabel,
  masteryStageScore,
} from '../../engine/mastery';
import { formatDurationHuman, formatTimerSeconds } from '../../engine/scoring';
import { getQuestionBookName } from '../../engine/sources';
import { toLocalDateKey } from '../../engine/targets';
import {
  db,
  recomputeAndSaveMastery,
  setManualMasteryStage,
} from '../../database/local-db';
import type { MasteryStage } from '../../types/qforge';
import { TargetsManagerPanel } from './TargetsManagerPanel';
import { PerformanceIntelligencePanel } from './PerformanceIntelligencePanel';

type ProgressTab = 'intelligence' | 'analytics' | 'targets' | 'mastery' | 'tests';
type BreakdownTab =
  | 'subject'
  | 'chapter'
  | 'topic'
  | 'difficulty'
  | 'book'
  | 'author'
  | 'exercise'
  | 'question_number';

interface ProgressAndMasteryPageProps {
  initialTab?: ProgressTab;
}

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-slate-100 dark:bg-slate-800/80',
  1: 'bg-blue-200 dark:bg-blue-900/70',
  2: 'bg-blue-400 dark:bg-blue-700',
  3: 'bg-blue-600 dark:bg-blue-500',
  4: 'bg-blue-800 dark:bg-blue-400',
};

const DeltaBadge: React.FC<{ value: number; suffix?: string }> = ({ value, suffix = '' }) => {
  if (value === 0) {
    return <span className="text-[11px] font-mono text-slate-400">0{suffix} vs prev</span>;
  }
  const positive = value > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums ${
        positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
      }`}
    >
      {positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
      {positive ? '+' : ''}
      {value}
      {suffix} vs prev
    </span>
  );
};

export const ProgressAndMasteryPage: React.FC<ProgressAndMasteryPageProps> = ({
  initialTab = 'intelligence',
}) => {
  const {
    questions,
    allQuestionsIncludingDeleted,
    subjects,
    chapters,
    topics,
    sources,
    attempts,
    analytics,
    masteryByQuestionId,
    testAttempts,
    targetProgressList,
    refresh,
  } = useQForge();

  const navigate = useNavigate();
  const [tab, setTab] = useState<ProgressTab>(initialTab);
  const [seriesMode, setSeriesMode] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [breakdownTab, setBreakdownTab] = useState<BreakdownTab>('subject');
  const [masteryLevel, setMasteryLevel] = useState<'question' | 'subject' | 'chapter' | 'topic' | 'book'>('question');

  // Custom date range state (empty = all time)
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);
  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const detailed = useMemo(
    () =>
      computeDetailedAnalytics({
        questions: allQuestionsIncludingDeleted,
        attempts,
        subjects,
        chapters,
        topics,
        sources,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    [allQuestionsIncludingDeleted, attempts, subjects, chapters, topics, sources, startDate, endDate]
  );

  const applyQuickRange = (days: number | 'all') => {
    if (days === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    setStartDate(toLocalDateKey(start));
    setEndDate(toLocalDateKey(end));
  };

  const activeSeries = useMemo(() => {
    if (seriesMode === 'daily') return detailed.dailySeries;
    if (seriesMode === 'weekly') return detailed.weeklySeries;
    if (seriesMode === 'monthly') return detailed.monthlySeries;
    return detailed.yearlySeries;
  }, [detailed, seriesMode]);

  const activeBreakdownRows: DimensionStatRow[] = useMemo(() => {
    switch (breakdownTab) {
      case 'subject':
        return detailed.subjectBreakdown;
      case 'chapter':
        return detailed.chapterBreakdown;
      case 'topic':
        return detailed.topicBreakdown;
      case 'difficulty':
        return detailed.difficultyBreakdown;
      case 'book':
        return detailed.bookBreakdown;
      case 'author':
        return detailed.authorBreakdown;
      case 'exercise':
        return detailed.exerciseBreakdown;
      case 'question_number':
        return detailed.questionNumberBreakdown;
    }
  }, [detailed, breakdownTab]);

  // Mastery groupings
  const subjectMastery = useMemo(
    () => aggregateGroupMastery(questions, masteryByQuestionId, (q) => q.subject_id),
    [questions, masteryByQuestionId]
  );
  const chapterMastery = useMemo(
    () => aggregateGroupMastery(questions, masteryByQuestionId, (q) => q.chapter_id),
    [questions, masteryByQuestionId]
  );
  const topicMastery = useMemo(
    () => aggregateGroupMastery(questions, masteryByQuestionId, (q) => q.topic_id),
    [questions, masteryByQuestionId]
  );
  const bookMastery = useMemo(
    () =>
      aggregateGroupMastery(questions, masteryByQuestionId, (q) =>
        getQuestionBookName(q, sourceById.get(q.source_id))
      ),
    [questions, masteryByQuestionId, sourceById]
  );

  const masteryDistribution = useMemo(() => {
    const counts = {
      notAttempted: 0,
      attempted: 0,
      incorrect: 0,
      underRevision: 0,
      repeatedlySolved: 0,
      mastered: 0,
    };
    for (const q of questions) {
      const st = masteryByQuestionId[q.id]?.mastery_stage ?? 'unseen';
      if (st === 'unseen') counts.notAttempted += 1;
      else if (st === 'incorrect') counts.incorrect += 1;
      else if (st === 'attempted' || st === 'assisted_solved') counts.attempted += 1;
      else if (st === 'under_revision' || st === 'independent_solved') counts.underRevision += 1;
      else if (st === 'retained') counts.repeatedlySolved += 1;
      else if (st === 'mastered') counts.mastered += 1;
    }
    return counts;
  }, [questions, masteryByQuestionId]);

  const handleToggleExplanationVerified = async (questionId: string, currentVal: boolean) => {
    const existing = masteryByQuestionId[questionId];
    if (existing) {
      await db.masteryRecords.update(existing.id, { explanation_recorded: !currentVal });
      await recomputeAndSaveMastery(questionId);
      await refresh();
    }
  };

  const handleManualMasteryChange = async (questionId: string, value: string) => {
    await setManualMasteryStage(questionId, value === 'auto' ? null : (value as MasteryStage));
    await refresh();
  };

  // Test score trend
  const testTrendData = useMemo(
    () =>
      [...testAttempts]
        .reverse()
        .map((ta, idx) => ({
          name: `#${idx + 1} ${ta.title.slice(0, 14)}`,
          accuracy: ta.accuracy,
          scorePct: ta.max_score > 0 ? Math.round((ta.score / ta.max_score) * 100) : 0,
        })),
    [testAttempts]
  );

  const activeTargetsCount = targetProgressList.filter((t) => !t.isHistorical).length;

  return (
    <div className="space-y-6">
      {/* Top Progress Center Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Progress center sections"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start shrink-0"
        >
          {(
            [
              { id: 'intelligence', label: 'Ultra Intelligence', icon: Sparkles },
              { id: 'analytics', label: 'Question Analytics', icon: BarChart3 },
              { id: 'targets', label: `Targets (${activeTargetsCount})`, icon: Target },
              { id: 'mastery', label: 'Mastery Centre', icon: Award },
              { id: 'tests', label: `Tests & History (${testAttempts.length})`, icon: ClipboardCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          100% computed from IndexedDB attempt records · Unique questions &amp; total attempts tracked separately
        </p>
      </div>

      {/* TAB 0: ULTRA PERFORMANCE INTELLIGENCE */}
      {tab === 'intelligence' && <PerformanceIntelligencePanel />}

      {/* TAB 1: COMPLETE QUESTION ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          {/* Custom Date-Range Filter Bar */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Date Range:
              </span>
              {(
                [
                  { label: 'All Time', days: 'all' },
                  { label: 'Today', days: 1 },
                  { label: '7D', days: 7 },
                  { label: '30D', days: 30 },
                  { label: '90D', days: 90 },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyQuickRange(preset.days)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="text-slate-500">From</label>
              <input
                type="date"
                aria-label="Analytics start date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 font-mono text-xs"
              />
              <label className="text-slate-500">To</label>
              <input
                type="date"
                aria-label="Analytics end date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 font-mono text-xs"
              />
            </div>
          </section>

          {/* Primary KPI Cards: Unique vs Total Attempts strictly separated */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-medium text-slate-500">Unique Questions</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                {detailed.uniqueQuestionsAttempted}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {detailed.uniqueQuestionsSolvedCorrect} solved correct
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-medium text-slate-500">Total Attempts</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {detailed.totalAttempts}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Incl. repeats & revisions
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-medium text-slate-500">Accuracy</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {detailed.accuracyPct}%
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Ind: {detailed.independentAccuracyPct}% · Asst: {detailed.assistedAccuracyPct}%
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-medium text-slate-500">Outcomes</p>
              <p className="mt-1 text-base font-mono font-semibold tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400">{detailed.correctAttempts}✓</span>{' '}
                <span className="text-red-700 dark:text-red-400">{detailed.incorrectAttempts}✕</span>
              </p>
              <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                {detailed.unansweredAttempts} unans · {detailed.skippedAttempts} skip
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-medium text-slate-500">Avg Time / Q</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatTimerSeconds(detailed.avgTimePerAttemptSeconds)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Per unique: {formatTimerSeconds(detailed.avgTimePerUniqueQuestionSeconds)}
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-medium text-slate-500">Total Time Spent</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatDurationHuman(detailed.totalTimeSpentSeconds)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Retention: {analytics.revisionRetentionRate}%
              </p>
            </div>
          </div>

          {/* Period Counts (Daily / Weekly / Monthly / Yearly) + Current vs Previous Period Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Daily, Weekly, Monthly & Yearly Counts
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    { label: 'Today', data: detailed.periodCounts.daily },
                    { label: 'This Week', data: detailed.periodCounts.weekly },
                    { label: 'This Month', data: detailed.periodCounts.monthly },
                    { label: 'This Year', data: detailed.periodCounts.yearly },
                  ] as const
                ).map((p) => (
                  <div
                    key={p.label}
                    className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 p-3"
                  >
                    <p className="text-[11px] text-slate-500">{p.label}</p>
                    <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {p.data.unique}
                      <span className="text-[11px] font-normal text-slate-500 ml-1">uniq</span>
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {p.data.attempts} attempts
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Current vs Previous Period
                </h2>
                <span className="text-[11px] font-mono text-slate-500">
                  {detailed.comparison.currentStart}..{detailed.comparison.currentEnd}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-[11px] text-slate-500">Unique Qs</p>
                  <p className="text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {detailed.comparison.currentUnique}
                  </p>
                  <DeltaBadge value={detailed.comparison.uniqueDelta} />
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-[11px] text-slate-500">Total Attempts</p>
                  <p className="text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {detailed.comparison.currentAttempts}
                  </p>
                  <DeltaBadge value={detailed.comparison.attemptsDelta} />
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
                  <p className="text-[11px] text-slate-500">Accuracy</p>
                  <p className="text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {detailed.comparison.currentAccuracy}%
                  </p>
                  <DeltaBadge value={detailed.comparison.accuracyDelta} suffix="%" />
                </div>
              </div>
            </section>
          </div>

          {/* Activity Graphs: Daily / Weekly / Monthly / Yearly + Correct vs Incorrect */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                    Unique Questions vs Total Attempts
                  </h2>
                  <p className="text-xs text-slate-500">Volume trend by timeframe</p>
                </div>
                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                  {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSeriesMode(m)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize cursor-pointer ${
                        seriesMode === m
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activeSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="uniqueQuestions" name="Unique Qs" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="totalAttempts" name="Total Attempts" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Correct vs Incorrect Attempts ({seriesMode})
                </h2>
                <p className="text-xs text-slate-500">Outcome distribution across the selected timeframe</p>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activeSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="correct" name="Correct" stackId="a" fill="#059669" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="incorrect" name="Incorrect" stackId="a" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* 91-Day Daily Activity Calendar & Heatmap + PYQ vs Normal */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                    Daily Activity Calendar & Heatmap (Last 13 Weeks)
                  </h2>
                  <p className="text-xs text-slate-500">Local timezone daily unique questions solved</p>
                </div>
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span>Less</span>
                  {([0, 1, 2, 3, 4] as const).map((lvl) => (
                    <span
                      key={lvl}
                      className={`inline-block w-3 h-3 rounded-xs ${HEATMAP_COLORS[lvl]}`}
                    />
                  ))}
                  <span>More</span>
                </div>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="grid grid-flow-col grid-rows-7 gap-1.5 min-w-[420px]">
                  {detailed.heatmap91Days.map((cell) => (
                    <div
                      key={cell.date}
                      title={`${cell.date}: ${cell.uniqueQuestions} unique Qs (${cell.totalAttempts} attempts, ${cell.correct} correct)`}
                      className={`w-4 h-4 rounded-xs ${HEATMAP_COLORS[cell.intensity]} transition-transform hover:scale-125`}
                    />
                  ))}
                </div>
              </div>
            </section>

            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                PYQ vs Normal Practice
              </h2>
              {[detailed.pyqVsNormal.pyq, detailed.pyqVsNormal.normal].map((row) => (
                <div
                  key={row.key}
                  className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {row.label}
                    </span>
                    <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                      {row.accuracyPct}% acc
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {row.uniqueQuestionsAttempted} unique / {row.totalAttempts} attempts · {row.totalQuestionsInBank} in bank
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {row.correctAttempts}✓ · {row.incorrectAttempts}✕ · Avg {formatTimerSeconds(row.avgTimeSeconds)}
                  </p>
                </div>
              ))}
            </section>
          </div>

          {/* Comprehensive Dimension Breakdown Table (Subject, Chapter, Topic, Difficulty, Book, Author, Exercise, Q#) */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Detailed Performance Breakdowns
                </h2>
                <p className="text-xs text-slate-500">
                  Subject, Chapter, Topic, Difficulty, Book, Author, Exercise, and Question-Number statistics
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'subject', label: 'Subject' },
                    { id: 'chapter', label: 'Chapter' },
                    { id: 'topic', label: 'Topic' },
                    { id: 'difficulty', label: 'Difficulty' },
                    { id: 'book', label: 'Book' },
                    { id: 'author', label: 'Author' },
                    { id: 'exercise', label: 'Exercise' },
                    { id: 'question_number', label: 'Question #' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBreakdownTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      breakdownTab === t.id
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {activeBreakdownRows.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No records found for this breakdown yet. Add questions with book/author/exercise metadata or log attempts to populate this table.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 px-2 font-medium text-right">In Bank</th>
                      <th className="py-2 px-2 font-medium text-right">Unique Attempted</th>
                      <th className="py-2 px-2 font-medium text-right">Total Attempts</th>
                      <th className="py-2 px-2 font-medium text-right">Correct / Wrong</th>
                      <th className="py-2 px-2 font-medium text-right">Accuracy</th>
                      <th className="py-2 pl-2 font-medium text-right">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeBreakdownRows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{row.label}</p>
                          {row.sublabel && (
                            <p className="text-[11px] text-slate-500">{row.sublabel}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.totalQuestionsInBank}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                          {row.uniqueQuestionsAttempted}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.totalAttempts}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          <span className="text-emerald-700 dark:text-emerald-400">{row.correctAttempts}</span>
                          {' / '}
                          <span className="text-red-700 dark:text-red-400">{row.incorrectAttempts}</span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums">
                          {row.accuracyPct}%
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatTimerSeconds(row.avgTimeSeconds)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: TARGET MANAGEMENT */}
      {tab === 'targets' && <TargetsManagerPanel />}

      {/* TAB 3: QUESTION, SUBJECT, CHAPTER, TOPIC & BOOK MASTERY */}
      {tab === 'mastery' && (
        <div className="space-y-5">
          {/* Mastery Status Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Not Attempted', val: masteryDistribution.notAttempted, cls: 'text-slate-600 dark:text-slate-300' },
              { label: 'Attempted', val: masteryDistribution.attempted, cls: 'text-amber-700 dark:text-amber-400' },
              { label: 'Incorrect', val: masteryDistribution.incorrect, cls: 'text-red-700 dark:text-red-400' },
              { label: 'Under Revision', val: masteryDistribution.underRevision, cls: 'text-blue-700 dark:text-blue-400' },
              { label: 'Repeatedly Solved', val: masteryDistribution.repeatedlySolved, cls: 'text-indigo-700 dark:text-indigo-400' },
              { label: 'Mastered', val: masteryDistribution.mastered, cls: 'text-emerald-700 dark:text-emerald-400' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5"
              >
                <p className="text-[11px] text-slate-500">{item.label}</p>
                <p className={`mt-1 text-xl font-mono font-semibold tabular-nums ${item.cls}`}>
                  {item.val}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
              {(['question', 'subject', 'chapter', 'topic', 'book'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setMasteryLevel(lvl)}
                  className={`px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium capitalize cursor-pointer ${
                    masteryLevel === lvl
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lvl} Mastery
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatic mastery requires repeated independent solves across ≥24h delay — manual status override also supported.
            </p>
          </div>

          {masteryLevel === 'question' && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {questions.map((q) => {
                const m = masteryByQuestionId[q.id];
                const stage = m?.mastery_stage ?? 'unseen';
                const pct = masteryStageScore(stage);
                return (
                  <div key={q.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">{q.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{subjectById.get(q.subject_id)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{topicById.get(q.topic_id)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-blue-700 dark:text-blue-400">
                          {masteryStageLabel(stage)} ({pct}%)
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {m?.audit_note ?? 'Not attempted yet.'}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                        Indep: {m?.independent_successes ?? 0} · Assisted: {m?.assisted_attempts ?? 0} · Delayed: {m?.delayed_successes ?? 0} · Variations: {m?.variation_successes ?? 0}
                        {m?.history && m.history.length > 0 ? ` · ${m.history.length} history event(s)` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`Manual mastery status for ${q.code}`}
                        value={m?.manual_override_stage ?? 'auto'}
                        onChange={(e) => void handleManualMasteryChange(q.id, e.target.value)}
                        className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs"
                      >
                        <option value="auto">Auto (Evidence-Based)</option>
                        {ALL_MANUAL_MASTERY_STAGES.map((opt) => (
                          <option key={opt.stage} value={opt.stage}>
                            Manual: {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleToggleExplanationVerified(q.id, Boolean(m?.explanation_recorded))}
                        className={`inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border text-xs font-medium cursor-pointer ${
                          m?.explanation_recorded
                            ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {m?.explanation_recorded ? 'Explained' : 'Log Explanation'}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/practice/${q.id}`)}
                        className="min-h-[38px] px-3 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                      >
                        Practice
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {masteryLevel !== 'question' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.values(
                masteryLevel === 'subject'
                  ? subjectMastery
                  : masteryLevel === 'chapter'
                    ? chapterMastery
                    : masteryLevel === 'topic'
                      ? topicMastery
                      : bookMastery
              ).map((gm) => {
                const label =
                  masteryLevel === 'subject'
                    ? subjectById.get(gm.groupId) ?? gm.groupId
                    : masteryLevel === 'chapter'
                      ? chapterById.get(gm.groupId) ?? gm.groupId
                      : masteryLevel === 'topic'
                        ? topicById.get(gm.groupId) ?? gm.groupId
                        : gm.groupId;
                return (
                  <div
                    key={gm.groupId}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                        {masteryLevel === 'book' ? (
                          <BookOpen className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <Layers className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="truncate">{label}</span>
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                        {gm.masteryPercent}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {gm.masteredCount} mastered · {gm.repeatedlySolvedCount} repeated · {gm.underRevisionCount} revision · {gm.incorrectCount} incorrect · {gm.totalQuestions} total
                    </p>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-blue-700 dark:bg-blue-500 rounded-full"
                        style={{ width: `${gm.masteryPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TESTS & HISTORICAL TRENDS */}
      {tab === 'tests' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Mock & Custom Test Performance History
              </h2>
              <p className="text-xs text-slate-500">
                Historical test scores, accuracy trends, and examination review links
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/mock-tests')}
              className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
            >
              Open Test Center
            </button>
          </div>

          {testTrendData.length > 0 && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Score % & Accuracy Trend
              </h3>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={testTrendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="scorePct" name="Score %" stroke="#1D4ED8" strokeWidth={2} />
                    <Line type="monotone" dataKey="accuracy" name="Accuracy %" stroke="#059669" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            {testAttempts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No completed tests yet. Build and submit a custom or mock test in the Test Center to view historical comparisons here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {testAttempts.map((ta) => (
                  <div key={ta.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{ta.title}</p>
                      <p className="text-slate-500 font-mono">
                        {new Date(ta.submitted_at).toLocaleString()} ·{' '}
                        {ta.correct_count ?? ta.responses.filter((r) => r.is_correct).length}✓{' '}
                        {ta.incorrect_count ?? ta.responses.filter((r) => r.answer_submitted && !r.is_correct && !r.is_partial).length}✕{' '}
                        {ta.unattempted_count ?? ta.responses.filter((r) => !r.answer_submitted).length} unans ·{' '}
                        {ta.accuracy}% acc · {formatTimerSeconds(ta.time_taken)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-sm text-blue-700 dark:text-blue-400">
                        {ta.score}/{ta.max_score}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/mock-tests?attempt=${ta.id}`)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Review
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
