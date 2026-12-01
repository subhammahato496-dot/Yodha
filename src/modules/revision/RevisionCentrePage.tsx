import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, RotateCcw } from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { getEffectiveRevisionCategory, SPACED_INTERVALS_DAYS } from '../../engine/revision';
import { MathText } from '../../components/common/MathText';
import { db } from '../../database/local-db';
import { LOCAL_USER_ID } from '../../database/seed';
import type { RevisionStatus } from '../../types/qforge';

const STATUS_TABS: ('All' | RevisionStatus)[] = ['All', 'Due', 'Weak', 'Learning', 'Reattempted', 'New', 'Mastered'];

export const RevisionCentrePage: React.FC = () => {
  const { questions, revisions, masteryByQuestionId, subjects, topics, refresh } = useQForge();
  const navigate = useNavigate();
  const [selectedStatus, setSelectedStatus] = useState<'All' | RevisionStatus>('All');

  const revByQ = useMemo(() => new Map(revisions.map((r) => [r.question_id, r])), [revisions]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);

  const enriched = useMemo(() => {
    const now = new Date();
    return questions.map((q) => {
      const schedule = revByQ.get(q.id);
      const stage = masteryByQuestionId[q.id]?.mastery_stage ?? 'unseen';
      const category = getEffectiveRevisionCategory(schedule, stage, now);
      return { question: q, schedule, stage, category };
    });
  }, [questions, revByQ, masteryByQuestionId]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: enriched.length };
    for (const st of STATUS_TABS) {
      if (st !== 'All') map[st] = enriched.filter((e) => e.category === st).length;
    }
    return map;
  }, [enriched]);

  const visibleItems = useMemo(() => {
    const list = selectedStatus === 'All' ? enriched : enriched.filter((e) => e.category === selectedStatus);
    const rank: Record<RevisionStatus, number> = {
      Weak: 0,
      Due: 1,
      Learning: 2,
      Reattempted: 3,
      New: 4,
      Mastered: 5,
    };
    return [...list].sort((a, b) => rank[a.category] - rank[b.category]);
  }, [enriched, selectedStatus]);

  const handleScheduleInterval = async (questionId: string, days: number) => {
    const now = new Date();
    const nextDate = new Date(now.getTime() + days * 86400_000);
    const existing = revByQ.get(questionId);
    await db.revisionSchedule.put({
      id: existing?.id ?? `rev_${questionId}`,
      user_id: LOCAL_USER_ID,
      question_id: questionId,
      next_review_at: nextDate.toISOString(),
      interval_days: days,
      review_status: days === 0 ? 'Due' : 'Learning',
      previous_performance: existing?.previous_performance ?? 'new',
      review_count: existing?.review_count ?? 0,
      updated_at: now.toISOString(),
    });
    await refresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
            Revision Centre
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Adaptive retrieval schedule (0d → 1d → 3d → 7d → 21d → 30d), dynamically adjusted by actual independent performance.
          </p>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setSelectedStatus(tab)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              selectedStatus === tab
                ? 'bg-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {tab} ({counts[tab] ?? 0})
          </button>
        ))}
      </div>

      {/* Revision Queue List */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {visibleItems.map(({ question, schedule, category }) => (
          <div key={question.id} className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {question.code}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-semibold ${
                    category === 'Weak'
                      ? 'text-red-700 dark:text-red-400'
                      : category === 'Due'
                        ? 'text-amber-700 dark:text-amber-400'
                        : category === 'Mastered'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {category}
                </span>
                <span aria-hidden="true">·</span>
                <span>{subjectById.get(question.subject_id)}</span>
                <span aria-hidden="true">·</span>
                <span>{topicById.get(question.topic_id)}</span>
              </div>
              <div className="text-sm text-slate-800 dark:text-slate-200 line-clamp-1">
                <MathText text={question.question_text} />
              </div>
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                {schedule
                  ? `Next review: ${new Date(schedule.next_review_at).toLocaleDateString()} · Interval: ${schedule.interval_days}d · Reviews: ${schedule.review_count}`
                  : 'Unscheduled — solve once to enter adaptive spaced repetition'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label={`Reschedule interval for ${question.code}`}
                value={schedule?.interval_days ?? ''}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isNaN(val)) void handleScheduleInterval(question.id, val);
                }}
                className="min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="" disabled>
                  Set interval
                </option>
                {SPACED_INTERVALS_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d === 0 ? 'Same day (0d)' : `${d} day${d === 1 ? '' : 's'}`}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => navigate(`/practice/${question.id}`)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Revise Now
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
