import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ShieldCheck } from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { MathText } from '../../components/common/MathText';
import { isIndependentAttempt } from '../../engine/mastery';

export const PYQIntelligencePage: React.FC = () => {
  const { questions, subjects, chapters, topics, attempts } = useQForge();
  const navigate = useNavigate();

  const [examFilter, setExamFilter] = useState<'all' | 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad'>('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [sessionFilter, setSessionFilter] = useState('all');
  const [paperFilter, setPaperFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);
  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);

  // Only include genuinely user-tagged official PYQs (questions with an explicit exam_year and exam_type != Practice Set)
  const verifiedPyqs = useMemo(
    () => questions.filter((q) => q.exam_year !== null && q.exam_type !== 'Practice Set'),
    [questions]
  );

  const availableYears = useMemo(
    () =>
      Array.from(new Set(verifiedPyqs.map((q) => q.exam_year).filter((y): y is number => y !== null))).sort(
        (a, b) => b - a
      ),
    [verifiedPyqs]
  );

  const availableSessions = useMemo(
    () =>
      Array.from(
        new Set(verifiedPyqs.map((q) => q.exam_session?.trim()).filter((s): s is string => Boolean(s)))
      ).sort(),
    [verifiedPyqs]
  );

  const availablePapers = useMemo(
    () =>
      Array.from(
        new Set(verifiedPyqs.map((q) => q.exam_paper?.trim()).filter((p): p is string => Boolean(p)))
      ).sort(),
    [verifiedPyqs]
  );

  const filteredPyqs = useMemo(() => {
    return verifiedPyqs.filter((q) => {
      if (examFilter !== 'all' && q.exam_type !== examFilter) return false;
      if (subjectFilter !== 'all' && q.subject_id !== subjectFilter) return false;
      if (yearFilter !== 'all' && String(q.exam_year) !== yearFilter) return false;
      if (sessionFilter !== 'all' && (q.exam_session?.trim() ?? '') !== sessionFilter) return false;
      if (paperFilter !== 'all' && (q.exam_paper?.trim() ?? '') !== paperFilter) return false;
      if (typeFilter !== 'all' && q.question_type !== typeFilter) return false;
      return true;
    });
  }, [verifiedPyqs, examFilter, subjectFilter, yearFilter, sessionFilter, paperFilter, typeFilter]);

  const distinctFilteredYears = useMemo(
    () => new Set(filteredPyqs.map((q) => q.exam_year).filter((y): y is number => y !== null)).size,
    [filteredPyqs]
  );

  const questionsPerYear = useMemo(() => {
    const counts = new Map<number, number>();
    for (const q of filteredPyqs) {
      if (q.exam_year !== null) {
        counts.set(q.exam_year, (counts.get(q.exam_year) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, count]) => ({ year: String(year), count }));
  }, [filteredPyqs]);

  const difficultyDistribution = useMemo(() => {
    const tiers = ['Foundation', 'Moderate', 'Challenging', 'Olympiad'] as const;
    return tiers.map((tier) => ({
      difficulty: tier,
      count: filteredPyqs.filter((q) => q.difficulty === tier).length,
    }));
  }, [filteredPyqs]);

  const chapterDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of filteredPyqs) {
      const name = chapterById.get(q.chapter_id) ?? 'General';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([chapter, count]) => ({ chapter, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [filteredPyqs, chapterById]);

  const topicDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of filteredPyqs) {
      const name = topicById.get(q.topic_id) ?? 'General';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [filteredPyqs, topicById]);

  const multiConceptCombinations = useMemo(() => {
    const pairCounts = new Map<string, number>();
    for (const q of filteredPyqs) {
      const uniqueTags = Array.from(new Set(q.tags.map((t) => t.trim()).filter(Boolean))).sort();
      if (uniqueTags.length < 2) continue;
      for (let i = 0; i < uniqueTags.length; i++) {
        for (let j = i + 1; j < uniqueTags.length; j++) {
          const pair = `${uniqueTags[i]} + ${uniqueTags[j]}`;
          pairCounts.set(pair, (pairCounts.get(pair) ?? 0) + 1);
        }
      }
    }
    return Array.from(pairCounts.entries())
      .map(([pair, count]) => ({ pair, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [filteredPyqs]);

  const pyqHistoricalPerformance = useMemo(() => {
    const ids = new Set(filteredPyqs.map((q) => q.id));
    const pyqAttempts = attempts.filter((a) => ids.has(a.question_id));
    const ind = pyqAttempts.filter((a) => isIndependentAttempt(a));
    const indCorrect = ind.filter((a) => a.is_correct).length;
    return {
      attempts: pyqAttempts.length,
      independentAccuracy: ind.length > 0 ? Math.round((indCorrect / ind.length) * 100) : 0,
    };
  }, [filteredPyqs, attempts]);

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-700 dark:text-[#D8A84E]">
            YODHA · योद्धा Verified PYQ Analytics
          </p>
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#9E1B1B] dark:text-[#D8A84E]" />
            PYQ Intelligence
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            Zero-fabrication guarantee: YODHA never invents examination years, shifts, official question papers, or synthetic PYQ statistics. All frequency charts below are computed strictly from authentic PYQs you verify or import.
          </p>
          <p className="text-xs font-mono text-amber-800 dark:text-[#F2C96B] pt-1">
            Analysing {filteredPyqs.length} verified PYQ{filteredPyqs.length === 1 ? '' : 's'} across {distinctFilteredYears} exam year{distinctFilteredYears === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/book-intelligence')}
            className="min-h-[40px] px-4 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold cursor-pointer"
          >
            Extract &amp; Verify PYQs
          </button>
          <button
            type="button"
            onClick={() => navigate('/bank')}
            className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            Add Verified PYQ
          </button>
        </div>
      </section>

      {/* Filters including Session/Shift and Paper */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div>
          <label htmlFor="pyq-exam" className="block text-xs text-slate-500 mb-1">
            Examination
          </label>
          <select
            id="pyq-exam"
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value as typeof examFilter)}
            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Examinations</option>
            <option value="JEE Main">JEE Main</option>
            <option value="JEE Advanced">JEE Advanced</option>
            <option value="Physics Olympiad">Physics Olympiad</option>
          </select>
        </div>
        <div>
          <label htmlFor="pyq-year" className="block text-xs text-slate-500 mb-1">
            Year
          </label>
          <select
            id="pyq-year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Verified Years</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pyq-session" className="block text-xs text-slate-500 mb-1">
            Session / Shift
          </label>
          <select
            id="pyq-session"
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Sessions/Shifts</option>
            {availableSessions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pyq-paper" className="block text-xs text-slate-500 mb-1">
            Paper (Adv)
          </label>
          <select
            id="pyq-paper"
            value={paperFilter}
            onChange={(e) => setPaperFilter(e.target.value)}
            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Papers</option>
            {availablePapers.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pyq-sub" className="block text-xs text-slate-500 mb-1">
            Subject
          </label>
          <select
            id="pyq-sub"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pyq-type" className="block text-xs text-slate-500 mb-1">
            Question Type
          </label>
          <select
            id="pyq-type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Types</option>
            <option value="mcq_single">MCQ Single</option>
            <option value="mcq_multi">MCQ Multi-Correct</option>
            <option value="numerical">Numerical</option>
            <option value="subjective">Subjective</option>
          </select>
        </div>
      </div>

      {verifiedPyqs.length === 0 ? (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            No Official PYQs Verified Yet
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto">
            Your starter library contains original diagnostic practice problems (so no fake exam papers are shown here). Add or verify any JEE Main, JEE Advanced, or Physics Olympiad question with its official year via Book Intelligence or Question Bank to unlock real year-by-year, chapter, and multi-concept PYQ analytics.
          </p>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">Matched Verified PYQs</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums">{filteredPyqs.length}</p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">PYQ Independent Accuracy</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#9E1B1B] dark:text-[#F2C96B]">
                {pyqHistoricalPerformance.independentAccuracy}%
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">PYQ Attempts Logged</p>
              <p className="mt-1 text-2xl font-mono font-semibold tabular-nums">
                {pyqHistoricalPerformance.attempts}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <h3 className="text-sm font-display font-semibold mb-3">Questions per Exam Year</h3>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={questionsPerYear} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Verified PYQs" fill="#D8A84E" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <h3 className="text-sm font-display font-semibold mb-3">Difficulty Distribution</h3>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={difficultyDistribution} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="difficulty" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Questions" fill="#9E1B1B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <h3 className="text-sm font-display font-semibold mb-3">Chapter-wise PYQ Frequency</h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {chapterDistribution.map((row) => (
                  <li key={row.chapter} className="py-2 flex items-center justify-between gap-2">
                    <span className="truncate">{row.chapter}</span>
                    <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <h3 className="text-sm font-display font-semibold mb-3">Topic Frequencies</h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {topicDistribution.map((row) => (
                  <li key={row.topic} className="py-2 flex items-center justify-between gap-2">
                    <span className="truncate">{row.topic}</span>
                    <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <h3 className="text-sm font-display font-semibold mb-3">Multi-Concept Combinations</h3>
              {multiConceptCombinations.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Tag verified PYQs with 2+ concepts to surface cross-concept exam combinations.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {multiConceptCombinations.map((row) => (
                    <li key={row.pair} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate">{row.pair}</span>
                      <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPyqs.map((q) => (
              <div key={q.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{q.code}</span>
                    {' · '}
                    {q.exam_type} {q.exam_year}
                    {q.exam_session ? ` · ${q.exam_session}` : ''}
                    {q.exam_paper ? ` · ${q.exam_paper}` : ''}
                    {' · '}
                    {subjectById.get(q.subject_id)} · {chapterById.get(q.chapter_id)}
                  </p>
                  <div className="text-sm line-clamp-2">
                    <MathText text={q.question_text} />
                  </div>
                  {q.tags.length > 0 && (
                    <p className="text-[11px] font-mono text-amber-700 dark:text-[#D8A84E]">
                      Concepts: {q.tags.join(' · ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/practice/${q.id}`)}
                  className="min-h-[38px] px-4 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Solve
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
