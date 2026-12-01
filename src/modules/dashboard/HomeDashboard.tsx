import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Flame,
  GraduationCap,
  Network,
  RotateCcw,
  Target,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { useQIE } from '../../hooks/useQIEStore';
import { formatTimerSeconds } from '../../engine/scoring';
import { masteryStageLabel } from '../../engine/mastery';
import { MathText } from '../../components/common/MathText';
import { CinematicWarriorBackdrop } from '../../components/yodha/CinematicWarriorBackdrop';
import { YODHA_BRAND } from '../../theme/yodhaMotion';

/**
 * Computes consecutive daily study streak strictly from actual IndexedDB attempt timestamps.
 */
function computeStudyStreakDays(attemptTimestamps: string[]): number {
  if (attemptTimestamps.length === 0) return 0;
  const dayKeys = new Set<string>();
  for (const ts of attemptTimestamps) {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      dayKeys.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
  }
  if (dayKeys.size === 0) return 0;

  const cursor = new Date();
  const formatKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (!dayKeys.has(formatKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!dayKeys.has(formatKey(cursor))) return 0;
  }

  let streak = 0;
  while (dayKeys.has(formatKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export const HomeDashboard: React.FC = () => {
  const {
    questions,
    attempts,
    subjects,
    topics,
    drafts,
    analytics,
    detailedAnalytics,
    targetProgressList,
    recommendations,
    testAttempts,
    settings,
    effectiveMotion,
    masteryByQuestionId,
  } = useQForge();
  const { concepts, resources, agents, studioFiles, aiTools, datasetRecords, benchmarkRuns } = useQIE();
  const navigate = useNavigate();

  const subjectById = new Map(subjects.map((s) => [s.id, s.name]));
  const topicById = new Map(topics.map((t) => [t.id, t.name]));
  const questionById = new Map(questions.map((q) => [q.id, q]));

  const latestDraft = drafts.find((d) => questionById.has(d.question_id));
  const draftQuestion = latestDraft ? questionById.get(latestDraft.question_id) : undefined;
  const topRecommendation = recommendations[0];

  const activeTargets = targetProgressList.filter((tp) => !tp.isHistorical).slice(0, 3);
  const dailyTargetProgress = targetProgressList.find(
    (tp) => !tp.isHistorical && tp.target.period_type === 'daily' && tp.target.scope_type === 'all'
  );
  const dailyTargetCount = dailyTargetProgress?.target.target_count ?? settings?.daily_question_target ?? 8;
  const dailyUniqueDone = dailyTargetProgress?.completedUnique ?? detailedAnalytics.periodCounts.daily.unique;
  const dailyPct = Math.min(100, Math.round((dailyUniqueDone / Math.max(1, dailyTargetCount)) * 100));

  const studyStreakDays = useMemo(
    () => computeStudyStreakDays(attempts.map((a) => a.submitted_at)),
    [attempts]
  );

  const primaryActionQuestion = draftQuestion ?? topRecommendation?.question ?? questions[0];

  return (
    <div className="space-y-6">
      {/* CINEMATIC WARRIOR HERO (Official IMAGE 1 Artwork + IMAGE 2 Emblem) */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0B0708] border border-[#D8A84E]/30 p-6 md:p-8 shadow-xl shadow-black/30">
        <CinematicWarriorBackdrop effectiveMotion={effectiveMotion} />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-4 max-w-2xl">
            {/* Official YODHA Identity Lockup */}
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-black/80 border border-[#D8A84E]/40 flex items-center justify-center p-1 shrink-0">
                <img
                  src={YODHA_BRAND.assets.logoLockupSm}
                  alt="Official YODHA (योद्धा) Emblem"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-display text-lg sm:text-xl font-bold tracking-[0.2em] text-[#F4EFE6]">
                    {YODHA_BRAND.name}
                  </span>
                  <span className="font-hindi text-base sm:text-lg font-semibold text-[#F2C96B]">
                    {YODHA_BRAND.hindi}
                  </span>
                </div>
                <p className="text-xs tracking-[0.18em] text-[#D8A84E] mt-0.5">
                  {YODHA_BRAND.tagline}
                </p>
              </div>
            </div>

            {/* Next Priority Action */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#D8A84E]/90">
                {settings?.selected_exam ?? 'JEE Advanced'} ·{' '}
                {draftQuestion ? 'Draft in Progress' : 'Next Recommended Question'}
              </p>
              <h2 className="text-xl md:text-3xl font-display font-bold text-[#F4EFE6] tracking-tight leading-snug">
                {draftQuestion
                  ? `Resume ${draftQuestion.code} (${formatTimerSeconds(latestDraft!.elapsed_seconds)} elapsed)`
                  : topRecommendation
                    ? `${topRecommendation.question.code} — ${topicById.get(topRecommendation.question.topic_id) ?? 'Core Concept'}`
                    : 'Select a Question to Begin Practice'}
              </h2>
              {primaryActionQuestion && (
                <div className="text-sm text-[#E7DFD3] line-clamp-2 max-w-xl">
                  <MathText text={primaryActionQuestion.question_text} />
                </div>
              )}
              <p className="text-xs text-[#C4B8A8]">
                {draftQuestion
                  ? 'Draft response and timer saved offline.'
                  : topRecommendation?.reason ?? 'Open the Question Bank to pick a topic or PYQ.'}
              </p>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                navigate(primaryActionQuestion ? `/practice/${primaryActionQuestion.id}` : '/practice')
              }
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] border border-[#D8A84E]/45 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer shadow-lg shadow-black/40"
            >
              <span>{draftQuestion ? 'Resume Session' : 'Start Practice'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/ai-chat')}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-black/55 hover:bg-black/75 border border-[#D8A84E]/35 text-[#F4EFE6] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>AI Chat</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/revision')}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-black/55 hover:bg-black/75 border border-[#D8A84E]/35 text-[#F4EFE6] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-[#D8A84E]" />
              <span>Due Revisions ({analytics.dueRevisionsCount})</span>
            </button>
          </div>
        </div>
      </section>

      {/* Core Metric Row (4-column desktop, 2-column mobile) */}
      <section aria-label="Daily Study Progress" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => navigate('/targets')}
          className="text-left rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 hover:border-[#9E1B1B] dark:hover:border-[#D8A84E]/45 p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">Today’s Target</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
            {dailyUniqueDone}
            <span className="text-sm font-normal text-slate-400"> / {dailyTargetCount}</span>
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#251D1E] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#9E1B1B] to-[#D8A84E] transition-all"
              style={{ width: `${dailyPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#B6ACA0] tabular-nums">
            {detailedAnalytics.periodCounts.daily.attempts} attempt{detailedAnalytics.periodCounts.daily.attempts === 1 ? '' : 's'} today
            {dailyUniqueDone > dailyTargetCount ? ` · +${dailyUniqueDone - dailyTargetCount} extra` : ''}
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/progress')}
          className="text-left rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 hover:border-[#9E1B1B] dark:hover:border-[#D8A84E]/45 p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">Questions Solved</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
            {detailedAnalytics.uniqueQuestionsAttempted}
            <span className="text-sm font-normal text-slate-400"> unique</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#B6ACA0] tabular-nums">
            {detailedAnalytics.totalAttempts} total attempts · {detailedAnalytics.accuracyPct}% acc
          </p>
        </button>

        <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 p-4">
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">Independent Accuracy</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F2C96B]">
            {analytics.independentAccuracy}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#B6ACA0] tabular-nums">
            {analytics.independentCorrect}/{analytics.independentAttempts} unassisted solves
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 p-4">
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0] flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-[#D9531E]" />
            Study Streak &amp; Pace
          </p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
            {studyStreakDays}
            <span className="text-sm font-normal text-slate-400"> day{studyStreakDays === 1 ? '' : 's'}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#B6ACA0] tabular-nums">
            Avg {formatTimerSeconds(detailedAnalytics.avgTimePerAttemptSeconds)} / solve
          </p>
        </div>
      </section>

      {/* Active Study Targets Strip */}
      {activeTargets.length > 0 && (
        <section className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 p-4 md:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#9E1B1B] dark:text-[#D8A84E]" />
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Active Study Targets
              </h3>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/progress')}
                className="text-xs font-medium text-slate-600 dark:text-[#B6ACA0] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Analytics
              </button>
              <button
                type="button"
                onClick={() => navigate('/targets')}
                className="text-xs font-medium text-[#9E1B1B] dark:text-[#F2C96B] hover:underline cursor-pointer"
              >
                Manage Targets
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {activeTargets.map((tp) => (
              <div
                key={tp.target.id}
                className="rounded-lg border border-slate-200 dark:border-[#2B2224] bg-slate-50/50 dark:bg-[#1A1416] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-[#F4EFE6] truncate">
                    {tp.target.title}
                  </span>
                  <span className="text-xs font-mono font-semibold tabular-nums text-[#9E1B1B] dark:text-[#F2C96B] shrink-0">
                    {tp.achievementPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#2B2224] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      tp.completedUnique >= tp.target.target_count
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-gradient-to-r from-[#9E1B1B] to-[#D8A84E]'
                    }`}
                    style={{ width: `${Math.min(100, tp.achievementPct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#B6ACA0] font-mono tabular-nums">
                  <span>
                    {tp.completedUnique}/{tp.target.target_count} unique
                  </span>
                  <span>
                    {tp.extra > 0 ? `+${tp.extra} extra` : `${tp.remaining} left`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main 2-Column Workbench Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 cols: Recommended Queue + JEE Subject Progress */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-[#251D1E] flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                  Priority Solving Queue
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">
                  Ranked by unresolved mistakes, due revisions, and unverified independent mastery
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/bank')}
                className="text-xs font-medium text-[#9E1B1B] dark:text-[#F2C96B] hover:underline whitespace-nowrap cursor-pointer"
              >
                View all ({questions.length})
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#251D1E]">
              {recommendations.map((rec) => {
                const q = rec.question;
                const stage = masteryByQuestionId[q.id]?.mastery_stage ?? 'unseen';
                return (
                  <div
                    key={q.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#1B1517] transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-[#B6ACA0]">
                        <span className="font-mono font-semibold text-slate-800 dark:text-[#F2C96B]">{q.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{subjectById.get(q.subject_id)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{topicById.get(q.topic_id)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{q.difficulty}</span>
                        <span aria-hidden="true">·</span>
                        <span>{masteryStageLabel(stage)}</span>
                      </div>
                      <div className="text-sm text-slate-800 dark:text-[#F4EFE6] line-clamp-1">
                        <MathText text={q.question_text} />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">{rec.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/practice/${q.id}`)}
                      className="self-start sm:self-center min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-[#D8A84E]/30 hover:bg-[#9E1B1B] hover:text-[#F4EFE6] hover:border-[#9E1B1B] text-xs font-medium text-slate-700 dark:text-[#F4EFE6] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      Solve
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* JEE Preparation Progress by Subject */}
          <section className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                JEE Preparation Progress
              </h3>
              <button
                type="button"
                onClick={() => navigate('/progress')}
                className="text-xs font-medium text-[#9E1B1B] dark:text-[#F2C96B] hover:underline whitespace-nowrap cursor-pointer"
              >
                Full analytics
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {analytics.subjectStats.map((stat) => (
                <button
                  key={stat.subjectId}
                  type="button"
                  onClick={() => navigate(`/bank?subject=${stat.subjectId}`)}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-[#2B2224] bg-slate-50/40 dark:bg-[#1A1416] hover:border-[#9E1B1B] dark:hover:border-[#D8A84E]/45 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
                      {stat.subjectName}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#9E1B1B] dark:text-[#F2C96B]">
                      {stat.independentAccuracy}%
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-[#B6ACA0] tabular-nums">
                    {stat.attemptedQuestions}/{stat.totalQuestions} attempted · {stat.masteredQuestions} mastered
                  </p>
                  <div className="mt-3 h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#2B2224] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#9E1B1B] to-[#D8A84E] rounded-full"
                      style={{ width: `${stat.independentAccuracy}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Weak Topics + Recent Activity / Tests */}
        <div className="space-y-6">
          <section className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Weak Topics Detected
              </h3>
              <button
                type="button"
                onClick={() => navigate('/mistakes')}
                className="text-xs font-medium text-[#9E1B1B] dark:text-[#F2C96B] hover:underline cursor-pointer"
              >
                Mistakes
              </button>
            </div>
            {analytics.weakTopics.length === 0 ? (
              <div className="py-4 text-sm text-slate-500 dark:text-[#B6ACA0] flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>No weak topics flagged yet. Solve independently to build diagnostic depth.</span>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#251D1E]">
                {analytics.weakTopics.map((wt) => (
                  <li key={wt.topicId} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-[#F4EFE6] truncate">
                        {wt.topicName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">
                        {wt.subjectName} · {wt.attempts} attempt{wt.attempts === 1 ? '' : 's'} · {wt.mistakeCount} open mistake{wt.mistakeCount === 1 ? '' : 's'}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#D9531E] dark:text-[#F2C96B] shrink-0">
                      {wt.independentAccuracy}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Recent Mock Tests
              </h3>
              <button
                type="button"
                onClick={() => navigate('/mock-tests')}
                className="text-xs font-medium text-[#9E1B1B] dark:text-[#F2C96B] hover:underline cursor-pointer"
              >
                Open Test Centre
              </button>
            </div>
            {testAttempts.length === 0 ? (
              <div className="space-y-3 py-2">
                <p className="text-sm text-slate-500 dark:text-[#B6ACA0]">
                  No mock exams submitted yet. Simulate JEE Main, JEE Advanced, or Physics Olympiad timing and negative marking.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/mock-tests')}
                  className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#D8A84E]/30 text-xs font-medium text-slate-700 dark:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#1D1618] cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-[#D8A84E]" />
                  Launch Mock Test
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#251D1E]">
                {testAttempts.slice(0, 4).map((ta) => (
                  <li key={ta.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-[#F4EFE6] truncate">
                        {ta.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">
                        {ta.exam_type} · {ta.accuracy}% accuracy · {formatTimerSeconds(ta.time_taken)}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-[#F2C96B] shrink-0">
                      {ta.score}/{ta.max_score}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 p-5">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6] mb-2 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#9E1B1B] dark:text-[#D8A84E]" />
              Warrior Mastery Standard
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#B6ACA0] leading-relaxed">
              Hints and AI insights build clarity, but only independent solves, delayed retrieval after 24+ hours, and fresh variations earn true mastery.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate('/import')}
                className="text-xs font-medium text-[#9E1B1B] dark:text-[#F2C96B] hover:underline cursor-pointer flex items-center gap-1"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Import Image / OCR
              </button>
              <button
                type="button"
                onClick={() => navigate('/mock-tests')}
                className="text-xs font-medium text-[#9E1B1B] dark:text-[#F2C96B] hover:underline cursor-pointer flex items-center gap-1"
              >
                <Clock className="w-3.5 h-3.5" />
                Test Centre
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* YODHA Intelligence Ecosystem Quick Navigation */}
      <section aria-label="YODHA Intelligence Ecosystem" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => navigate('/professor')}
          className="text-left rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 hover:border-[#9E1B1B] dark:hover:border-[#D8A84E]/50 p-5 transition-colors cursor-pointer space-y-1.5"
        >
          <p className="text-xs font-mono text-[#9E1B1B] dark:text-[#D8A84E] flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5" />
            Offline Intelligence
          </p>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
            YODHA AI Professor
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0] leading-relaxed">
            7-stage derivations, KaTeX math, function plots &amp; zero-hallucination abstention guard.
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/knowledge')}
          className="text-left rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 hover:border-[#9E1B1B] dark:hover:border-[#D8A84E]/50 p-5 transition-colors cursor-pointer space-y-1.5"
        >
          <p className="text-xs font-mono text-[#9E1B1B] dark:text-[#D8A84E] flex items-center gap-1.5">
            <Network className="w-3.5 h-3.5" />
            {concepts.length} Nodes · {resources.length} Docs
          </p>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
            Knowledge Library
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0] leading-relaxed">
            Priority-weighted JEE Knowledge Graph, formula sheets, page-cited RAG &amp; personal notes.
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/ai-studio')}
          className="text-left rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 hover:border-[#9E1B1B] dark:hover:border-[#D8A84E]/50 p-5 transition-colors cursor-pointer space-y-1.5"
        >
          <p className="text-xs font-mono text-[#9E1B1B] dark:text-[#D8A84E] flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            {studioFiles.length} Scripts · {aiTools.length} Tools · {agents.length} Agents
          </p>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
            YODHA AI Studio
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0] leading-relaxed">
            Control Centre, Web Worker Code Lab, Tool Builder &amp; {benchmarkRuns.length} benchmark run(s).
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/datasets')}
          className="text-left rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/18 hover:border-[#9E1B1B] dark:hover:border-[#D8A84E]/50 p-5 transition-colors cursor-pointer space-y-1.5"
        >
          <p className="text-xs font-mono text-[#9E1B1B] dark:text-[#D8A84E] flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5" />
            {datasetRecords.length} JSONL Records
          </p>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
            Dataset Manager
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0] leading-relaxed">
            Syllabus hierarchy, 15-field concept cards, 10-stage teaching dataset &amp; QC auditor.
          </p>
        </button>
      </section>
    </div>
  );
};
