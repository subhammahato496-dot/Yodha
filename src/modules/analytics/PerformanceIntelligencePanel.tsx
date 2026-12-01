import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import {
  buildPerformanceReportMarkdown,
  computeUltraAnalytics,
  type ChapterStrengthTier,
} from '../../engine/ultraAnalytics';
import {
  fetchExternalProviders,
  streamExternalProviderChat,
} from '../../services/providerClient';
import type { ExternalProviderRecord } from '../../types/qie';
import { MathText } from '../../components/common/MathText';

const TIER_STYLES: Record<ChapterStrengthTier, string> = {
  'Not Started': 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400',
  'Insufficient Evidence': 'border-slate-400/50 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/60',
  Developing: 'border-red-500/40 text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30',
  Moderate: 'border-amber-500/40 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/25',
  Strong: 'border-sky-500/40 text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/25',
  'Very Strong': 'border-emerald-500/45 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/25',
  Mastered: 'border-[#D8A84E] text-amber-900 dark:text-[#F2CE82] bg-[#D8A84E]/15',
};

export const PerformanceIntelligencePanel: React.FC = () => {
  const {
    allQuestionsIncludingDeleted,
    attempts,
    mistakes,
    subjects,
    chapters,
    topics,
    sources,
  } = useQForge();

  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedChapterId, setExpandedChapterId] = useState<string | null>(null);

  // Optional external AI performance coach (strictly aggregate metrics only)
  const [providers, setProviders] = useState<ExternalProviderRecord[]>([]);
  const [coachProviderId, setCoachProviderId] = useState('');
  const [externalCoachReply, setExternalCoachReply] = useState<string | null>(null);
  const [externalCoachSource, setExternalCoachSource] = useState<string | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);

  useEffect(() => {
    fetchExternalProviders()
      .then((list) => {
        const enabled = list.filter((p) => p.enabled);
        setProviders(enabled);
        if (enabled[0]) setCoachProviderId(enabled[0].id);
      })
      .catch(() => setProviders([]));
  }, []);

  const filteredChapters = useMemo(
    () => (subjectId ? chapters.filter((c) => c.subject_id === subjectId) : chapters),
    [chapters, subjectId]
  );

  const filteredTopics = useMemo(
    () => (chapterId ? topics.filter((t) => t.chapter_id === chapterId) : []),
    [topics, chapterId]
  );

  const report = useMemo(
    () =>
      computeUltraAnalytics({
        questions: allQuestionsIncludingDeleted,
        attempts,
        mistakes,
        subjects,
        chapters,
        topics,
        sources,
        filterSubjectId: subjectId || undefined,
        filterChapterId: chapterId || undefined,
        filterTopicId: topicId || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    [
      allQuestionsIncludingDeleted,
      attempts,
      mistakes,
      subjects,
      chapters,
      topics,
      sources,
      subjectId,
      chapterId,
      topicId,
      startDate,
      endDate,
    ]
  );

  const handleDownloadMarkdown = () => {
    const md = buildPerformanceReportMarkdown(report);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yodha-performance-report-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yodha-analytics-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunExternalCoach = async () => {
    const provider = providers.find((p) => p.id === coachProviderId);
    if (!provider) return;
    setCoachLoading(true);
    setCoachError(null);
    setExternalCoachReply('');

    const aggregatePayload = {
      overview: report.overview,
      difficultyMatrix: report.difficultyMatrix,
      topChapters: report.chapterStrengths
        .filter((c) => c.tier !== 'Not Started')
        .slice(0, 8)
        .map((c) => ({
          chapter: c.chapterName,
          subject: c.subjectName,
          tier: c.tier,
          score: c.compositeScore,
          unique: c.metrics.uniqueAttempted,
          firstAcc: c.metrics.firstAttemptAccuracy,
          hardAcc: c.metrics.hardVeryHardAccuracy,
        })),
    };

    try {
      let acc = '';
      const result = await streamExternalProviderChat(
        {
          providerId: provider.id,
          model: provider.defaultModel,
          systemPrompt:
            'You are a strict JEE academic performance analyst. Only cite numbers present in the JSON snapshot provided by the user. Never invent scores or chapters. Provide 4 concise, actionable study adjustments.',
          messages: [
            {
              role: 'user',
              content: `Analyze my YODHA JEE performance metrics:\n${JSON.stringify(aggregatePayload, null, 2)}`,
            },
          ],
        },
        {
          onChunk: (delta) => {
            acc += delta;
            setExternalCoachReply(acc);
          },
        }
      );
      setExternalCoachReply(result.text || acc);
      setExternalCoachSource(`${result.providerLabel} · ${result.modelUsed} (External AI)`);
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'External AI coaching failed.');
      setExternalCoachReply(null);
    } finally {
      setCoachLoading(false);
    }
  };

  const difficultyChartData = report.difficultyMatrix.map((row) => ({
    tier: row.tier,
    Attempted: row.attempted,
    Correct: row.correct,
    Independent: row.independentSolves,
    Accuracy: row.accuracy,
  }));

  return (
    <div className="space-y-6">
      {/* Scope Filter & Export Toolbar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#D8A84E]" />
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
              YODHA Performance Intelligence Filters
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D8A84E]/45 text-slate-900 dark:text-[#F4EFE6] hover:border-[#D8A84E]"
            >
              <Download className="w-3.5 h-3.5 text-[#D8A84E]" />
              Export Report (.md)
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <Download className="w-3.5 h-3.5" />
              JSON Snapshot
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            aria-label="Filter analytics by subject"
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setChapterId('');
              setTopicId('');
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter analytics by chapter"
            value={chapterId}
            onChange={(e) => {
              setChapterId(e.target.value);
              setTopicId('');
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
          >
            <option value="">All Chapters</option>
            {filteredChapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter analytics by topic"
            value={topicId}
            disabled={!chapterId}
            onChange={(e) => setTopicId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs disabled:opacity-50"
          >
            <option value="">All Topics</option>
            {filteredTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Analytics start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
          />

          <input
            type="date"
            aria-label="Analytics end date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
          />
        </div>
      </section>

      {/* Non-Inflated Core Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            label: 'Unique Solved / Attempted',
            value: `${report.overview.uniqueQuestionsAttempted}`,
            sub: `${report.overview.totalAttempts} total attempts`,
          },
          {
            label: 'First-Attempt Accuracy',
            value: `${report.overview.firstAttemptAccuracy}%`,
            sub: `Overall: ${report.overview.overallAccuracy}%`,
          },
          {
            label: 'Independent Solves',
            value: `${report.overview.independentSolves}`,
            sub: `Hint: ${report.overview.hintAssistedSolves} · Sol: ${report.overview.solutionAssistedSolves}`,
          },
          {
            label: 'Delayed Recall (>=3d)',
            value:
              report.overview.delayedRecallAccuracy !== null
                ? `${report.overview.delayedRecallAccuracy}%`
                : 'N/A',
            sub: `${report.overview.delayedRecallCount} recall check(s)`,
          },
          {
            label: 'Avg Solve Speed',
            value: `${report.overview.avgTimeSec}s`,
            sub: `Reattempt: ${report.overview.reattemptAccuracy !== null ? `${report.overview.reattemptAccuracy}%` : '—'}`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#B9AD9F]">
              {card.label}
            </p>
            <p className="text-2xl font-mono font-bold text-slate-900 dark:text-[#F4EFE6] mt-1 tabular-nums">
              {card.value}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Difficulty-Wise Matrix + Visual Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Difficulty-Wise Performance Matrix (4-Tier JEE Scale)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Origin mix: {report.difficultyOriginBreakdown.source_provided} Source-Provided ·{' '}
                {report.difficultyOriginBreakdown.user_assessed} User-Assessed ·{' '}
                {report.difficultyOriginBreakdown.ai_estimated} AI-Estimated
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase text-slate-500 dark:text-[#B9AD9F]">
                  <th className="py-2 pr-3">Difficulty</th>
                  <th className="py-2 px-2 text-right">Attempted</th>
                  <th className="py-2 px-2 text-right">Correct</th>
                  <th className="py-2 px-2 text-right">Accuracy</th>
                  <th className="py-2 px-2 text-right">Independent Solves</th>
                  <th className="py-2 pl-2 text-right">Avg Time</th>
                </tr>
              </thead>
              <tbody>
                {report.difficultyMatrix.map((row) => (
                  <tr
                    key={row.tier}
                    className="border-b border-slate-100 dark:border-slate-800/70 last:border-0"
                  >
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-[#F4EFE6]">
                      {row.tier}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.attempted}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {row.correct}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold">
                      {row.accuracy}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#D8A84E]">
                      {row.independentSolves}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-500">
                      {row.avgTimeSec}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6] mb-3">
            Attempted vs Correct vs Independent
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={difficultyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="tier" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#161214',
                    borderColor: 'rgba(216,168,78,0.35)',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#F4EFE6',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar isAnimationActive={false} dataKey="Attempted" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="Correct" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="Independent" fill="#D8A84E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* 7-Tier Evidence-Based Chapter Strength (10 Criteria) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#D8A84E]" />
              Evidence-Based Chapter Strength (10-Criteria · 7-Tier Scale)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Evaluated on unique count, independent solves, first-attempt accuracy, Hard/Very Hard accuracy, speed, mistake rate, delayed recall, topic breadth, and verified PYQs — never volume alone.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {report.chapterStrengths.slice(0, 14).map((ch) => {
            const expanded = expandedChapterId === ch.chapterId;
            return (
              <div
                key={ch.chapterId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
                      {ch.chapterName}{' '}
                      <span className="text-xs font-normal text-slate-500">· {ch.subjectName}</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {ch.honestReason}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${TIER_STYLES[ch.tier]}`}>
                      {ch.tier}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-700 dark:text-[#F2CE82] w-14 text-right tabular-nums">
                      {ch.compositeScore}/100
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedChapterId(expanded ? null : ch.chapterId)}
                      aria-label={`Inspect 10 criteria for ${ch.chapterName}`}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#D8A84E]"
                    >
                      {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Unique Attempted</span>
                      <span className="font-mono font-semibold">{ch.metrics.uniqueAttempted}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Independent Solves</span>
                      <span className="font-mono font-semibold">{ch.metrics.independentSolves}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">First-Try Acc</span>
                      <span className="font-mono font-semibold">{ch.metrics.firstAttemptAccuracy}%</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Hard/Very Hard Acc</span>
                      <span className="font-mono font-semibold">
                        {ch.metrics.hardVeryHardAccuracy !== null ? `${ch.metrics.hardVeryHardAccuracy}%` : 'No Hard att'}
                      </span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Delayed Recall</span>
                      <span className="font-mono font-semibold">
                        {ch.metrics.delayedRecallAccuracy !== null ? `${ch.metrics.delayedRecallAccuracy}%` : 'None yet'}
                      </span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Easy/Mod Acc</span>
                      <span className="font-mono font-semibold">
                        {ch.metrics.easyModerateAccuracy !== null ? `${ch.metrics.easyModerateAccuracy}%` : '—'}
                      </span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Avg Time</span>
                      <span className="font-mono font-semibold">{ch.metrics.avgSolveTimeSec}s</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Mistake Rate</span>
                      <span className="font-mono font-semibold">{ch.metrics.mistakeRatePct}%</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Topic Breadth</span>
                      <span className="font-mono font-semibold">{ch.metrics.topicCoveragePct}%</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                      <span className="text-slate-500 block">Verified PYQ Acc</span>
                      <span className="font-mono font-semibold">
                        {ch.metrics.pyqAccuracy !== null ? `${ch.metrics.pyqAccuracy}%` : 'No PYQ att'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Comparative Analytics */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#D8A84E]" />
          Comparative Performance Benchmarks
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {report.comparatives.map((comp) => (
            <div
              key={comp.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-1.5"
            >
              <p className="text-xs font-bold text-slate-900 dark:text-[#F4EFE6]">{comp.label}</p>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">{comp.leftLabel}:</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {comp.leftValue}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">{comp.rightLabel}:</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">{comp.rightValue}</span>
              </div>
              <p
                className={`text-[11px] font-mono pt-1 ${
                  comp.positive === true
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : comp.positive === false
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500'
                }`}
              >
                {comp.deltaSummary}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Book-Wise & Verified-Only PYQ Intelligence */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Dynamic Book-Wise Analytics */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#D8A84E]" />
            Dynamic Book-Wise Analytics
          </h3>
          {report.bookAnalytics.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Attempt questions from NCERT, H.C. Verma, Cengage, ALLEN, Irodov, or any custom book to compare accuracy by source.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase text-slate-500">
                    <th className="py-2 pr-2">Book / Source</th>
                    <th className="py-2 px-2 text-right">Unique</th>
                    <th className="py-2 px-2 text-right">Acc</th>
                    <th className="py-2 pl-2 text-right">Indep.</th>
                  </tr>
                </thead>
                <tbody>
                  {report.bookAnalytics.slice(0, 10).map((b) => (
                    <tr key={b.bookName} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-2 pr-2 font-medium text-slate-900 dark:text-slate-100">
                        {b.bookName}
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{b.uniqueAttempted}</td>
                      <td className="py-2 px-2 text-right font-mono font-semibold">{b.accuracy}%</td>
                      <td className="py-2 pl-2 text-right font-mono text-[#D8A84E]">
                        {b.independentSolves}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Verified-Only PYQ Intelligence */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              Verified PYQ Intelligence
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {report.pyqIntelligence.totalVerifiedPYQs} verified ({report.pyqIntelligence.excludedUnverifiedPYQs} unverified excluded)
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950">
              <p className="text-[10px] font-mono text-slate-500">JEE Main</p>
              <p className="text-lg font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">
                {report.pyqIntelligence.jeeMainCount}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950">
              <p className="text-[10px] font-mono text-slate-500">JEE Advanced</p>
              <p className="text-lg font-mono font-bold text-[#D8A84E]">
                {report.pyqIntelligence.jeeAdvancedCount}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950">
              <p className="text-[10px] font-mono text-slate-500">Olympiad</p>
              <p className="text-lg font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">
                {report.pyqIntelligence.olympiadCount}
              </p>
            </div>
          </div>

          {report.pyqIntelligence.yearBreakdown.length > 0 && (
            <div className="max-h-44 overflow-y-auto space-y-1.5">
              {report.pyqIntelligence.yearBreakdown.slice(0, 8).map((yr) => (
                <div
                  key={`${yr.exam}-${yr.year}-${yr.sessionOrPaper}`}
                  className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {yr.exam} {yr.year > 0 ? yr.year : ''} · {yr.sessionOrPaper}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {yr.attemptedUnique}/{yr.verifiedQuestions} att · {yr.accuracy}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Data-Backed Local + Optional External AI Performance Diagnosis */}
      <section className="rounded-2xl border border-[#D8A84E]/40 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
              <Brain className="w-4 h-4 text-[#D8A84E]" />
              Data-Backed Performance Analysis
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded strictly in your database records — never fabricated statistics.
            </p>
          </div>

          {providers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Select external AI provider for coaching narrative"
                value={coachProviderId}
                onChange={(e) => setCoachProviderId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.defaultModel})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={coachLoading}
                onClick={() => void handleRunExternalCoach()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {coachLoading ? 'Analyzing...' : 'Generate External AI Coaching'}
              </button>
            </div>
          )}
        </div>

        <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200 list-disc pl-5">
          {report.localDiagnosticSummary.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>

        {coachError && (
          <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">
            {coachError}
          </p>
        )}

        {externalCoachReply && (
          <div className="rounded-xl border border-[#D8A84E]/40 bg-slate-50 dark:bg-[#141113] p-4 space-y-2">
            <p className="text-[11px] font-mono text-[#D8A84E]">
              Source: {externalCoachSource ?? 'External AI Provider'}
            </p>
            <div className="text-xs leading-relaxed whitespace-pre-wrap text-slate-800 dark:text-slate-200">
              <MathText text={externalCoachReply} />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
