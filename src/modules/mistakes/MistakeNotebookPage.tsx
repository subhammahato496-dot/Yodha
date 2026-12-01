import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  RotateCcw,
  Save,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { db, generateUuid } from '../../database/local-db';
import { LOCAL_USER_ID } from '../../database/seed';
import { isIndependentAttempt } from '../../engine/mastery';
import { MathText } from '../../components/common/MathText';
import { requestMistakeDiagnosis } from '../../services/aiClient';
import type { MistakeCategory, MistakeRecord } from '../../types/qforge';

const CANONICAL_CATEGORIES: MistakeCategory[] = [
  'Conceptual mistake',
  'Calculation mistake',
  'Formula mistake',
  'Misreading',
  'Silly mistake',
  'Time-management issue',
  'Guessing error',
  'Unresolved doubt',
];

export const MistakeNotebookPage: React.FC = () => {
  const { mistakes, attempts, questions, solutions, subjects, topics, revisions, refresh } = useQForge();
  const navigate = useNavigate();

  const [categoryFilter, setCategoryFilter] = useState<'All' | MistakeCategory>('All');
  const [showResolved, setShowResolved] = useState<'open' | 'all' | 'resolved'>('open');
  const [diagnosingId, setDiagnosingId] = useState<string | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick-classify unlogged incorrect attempts
  const [quickCatByAttempt, setQuickCatByAttempt] = useState<Record<string, MistakeCategory>>({});
  const [quickNoteByAttempt, setQuickNoteByAttempt] = useState<Record<string, string>>({});

  // Inline edit state for existing mistake entries
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<MistakeCategory>('Conceptual mistake');
  const [editDesc, setEditDesc] = useState('');
  const [editCorrection, setEditCorrection] = useState('');

  const questionById = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);

  // Auto-identify incorrect attempts not yet logged into Mistake Notebook
  const loggedAttemptIds = useMemo(() => new Set(mistakes.map((m) => m.attempt_id)), [mistakes]);
  const unloggedIncorrectAttempts = useMemo(() => {
    return attempts
      .filter(
        (a) =>
          !a.is_correct &&
          a.status !== 'skipped' &&
          a.status !== 'unanswered' &&
          !loggedAttemptIds.has(a.id) &&
          questionById.has(a.question_id)
      )
      .slice(0, 8);
  }, [attempts, loggedAttemptIds, questionById]);

  const filtered = useMemo(() => {
    return mistakes.filter((m) => {
      if (categoryFilter !== 'All' && m.mistake_category !== categoryFilter) return false;
      if (showResolved === 'open' && m.resolved) return false;
      if (showResolved === 'resolved' && !m.resolved) return false;
      return true;
    });
  }, [mistakes, categoryFilter, showResolved]);

  // Unique question IDs from filtered mistakes + unlogged incorrect attempts for "Create Test from Mistakes"
  const mistakeQuestionIdsForTest = useMemo(() => {
    const ids = new Set<string>();
    for (const m of filtered) {
      if (questionById.has(m.question_id)) ids.add(m.question_id);
    }
    if (ids.size === 0) {
      for (const a of unloggedIncorrectAttempts) {
        ids.add(a.question_id);
      }
    }
    return Array.from(ids);
  }, [filtered, unloggedIncorrectAttempts, questionById]);

  // Improvement tracking: how many independent correct solves happened AFTER each mistake
  const improvementByMistakeId = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of mistakes) {
      const mTime = new Date(m.created_at).getTime();
      const postCorrect = attempts.filter(
        (a) =>
          a.question_id === m.question_id &&
          a.is_correct &&
          isIndependentAttempt(a) &&
          new Date(a.submitted_at).getTime() > mTime
      ).length;
      map.set(m.id, postCorrect);
    }
    return map;
  }, [mistakes, attempts]);

  const handleQuickLogAttempt = async (attemptId: string, qId: string, ansSubmitted: string) => {
    const cat = quickCatByAttempt[attemptId] ?? 'Conceptual mistake';
    const note = quickNoteByAttempt[attemptId]?.trim() || 'Identified automatically from incorrect attempt.';
    await db.mistakes.add({
      id: generateUuid(),
      attempt_id: attemptId,
      question_id: qId,
      mistake_category: cat,
      mistake_description: note,
      user_attempted_summary: `Submitted: ${ansSubmitted || 'Blank'}`,
      correction_note: 'Review verified derivation and reattempt independently.',
      resolved: false,
      created_at: new Date().toISOString(),
      resolved_at: null,
    });
    await db.attempts.update(attemptId, { mistake_category: cat });
    setNotice('Classified and added to Mistake Notebook.');
    await refresh();
  };

  const handleToggleResolve = async (m: MistakeRecord) => {
    await db.mistakes.update(m.id, {
      resolved: !m.resolved,
      resolved_at: !m.resolved ? new Date().toISOString() : null,
    });
    await refresh();
  };

  const handleScheduleRevision = async (questionId: string) => {
    const existing = revisions.find((r) => r.question_id === questionId);
    const now = new Date().toISOString();
    await db.revisionSchedule.put({
      id: existing?.id ?? `rev_${questionId}`,
      user_id: LOCAL_USER_ID,
      question_id: questionId,
      next_review_at: now,
      interval_days: 0,
      review_status: 'Due',
      previous_performance: existing?.previous_performance ?? 'incorrect',
      review_count: existing?.review_count ?? 0,
      updated_at: now,
    });
    setNotice('Scheduled question for immediate revision in Revision Centre.');
    await refresh();
  };

  const handleStartEdit = (m: MistakeRecord) => {
    setEditingId(m.id);
    setEditCategory(m.mistake_category);
    setEditDesc(m.mistake_description);
    setEditCorrection(m.correction_note);
  };

  const handleSaveEdit = async (id: string) => {
    await db.mistakes.update(id, {
      mistake_category: editCategory,
      mistake_description: editDesc.trim(),
      correction_note: editCorrection.trim(),
    });
    setEditingId(null);
    setNotice('Updated mistake classification and notes.');
    await refresh();
  };

  const handleAIDiagnose = async (m: MistakeRecord) => {
    const q = questionById.get(m.question_id);
    if (!q) return;
    setDiagnosingId(m.id);
    setDiagError(null);
    try {
      const res = await requestMistakeDiagnosis({
        question_text: q.question_text,
        user_answer: m.user_attempted_summary,
        correct_answer: q.correct_answer,
        rough_notes: m.mistake_description,
      });
      const summary = `[AI Diagnosis · ${res.model} · Unverified] Root cause: ${res.data.root_cause_diagnosis} | Prevention rule: ${res.data.correction_rule} | Drill: ${res.data.remedial_drill_prompt}`;
      await db.mistakes.update(m.id, { ai_diagnosis: summary });
      await refresh();
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Unable to run AI mistake diagnosis.');
    } finally {
      setDiagnosingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
            Mistake Notebook ({mistakes.filter((m) => !m.resolved).length} open)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Auto-detects incorrect attempts, tracks improvement after reattempts, and builds targeted mistake tests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {mistakeQuestionIdsForTest.length > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/mock-tests?ids=${mistakeQuestionIdsForTest.join(',')}`)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Create Test from Mistakes ({mistakeQuestionIdsForTest.length})
            </button>
          )}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
            {(['open', 'all', 'resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setShowResolved(st)}
                className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium capitalize cursor-pointer ${
                  showResolved === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* Auto-Identified Incorrect Attempts Ready to Classify */}
      {unloggedIncorrectAttempts.length > 0 && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/25 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Auto-Identified Incorrect Attempts ({unloggedIncorrectAttempts.length}) — Classify into Mistake Notebook
            </span>
          </div>
          <div className="space-y-2">
            {unloggedIncorrectAttempts.map((att) => {
              const q = questionById.get(att.question_id);
              if (!q) return null;
              return (
                <div
                  key={att.id}
                  className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex flex-col lg:flex-row lg:items-center gap-2.5 text-xs"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-mono font-semibold text-slate-900 dark:text-white">
                      {q.code} · Yours: {att.answer_submitted || 'Blank'} · Key: {q.correct_answer}
                    </p>
                    <p className="text-slate-500 truncate">{q.question_text}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={quickCatByAttempt[att.id] ?? 'Conceptual mistake'}
                      onChange={(e) =>
                        setQuickCatByAttempt((prev) => ({
                          ...prev,
                          [att.id]: e.target.value as MistakeCategory,
                        }))
                      }
                      className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    >
                      {CANONICAL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={quickNoteByAttempt[att.id] ?? ''}
                      onChange={(e) =>
                        setQuickNoteByAttempt((prev) => ({ ...prev, [att.id]: e.target.value }))
                      }
                      placeholder="Short personal note..."
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs w-44"
                    />
                    <button
                      type="button"
                      onClick={() => void handleQuickLogAttempt(att.id, q.id, att.answer_submitted)}
                      className="min-h-[34px] px-3 rounded-lg bg-slate-900 dark:bg-blue-700 text-white font-medium cursor-pointer"
                    >
                      Classify & Log
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Category Filter Strip (All 8 canonical categories) */}
      <div className="flex flex-wrap gap-1.5">
        {(['All', ...CANONICAL_CATEGORIES] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              categoryFilter === cat
                ? 'bg-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {diagError && (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-200">
          {diagError}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
          <p className="text-sm text-slate-600 dark:text-slate-300">No logged mistakes in this view.</p>
          <p className="text-xs text-slate-500">
            Classify any incorrect attempt above or log mistakes from Practice Workspace.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((m) => {
            const q = questionById.get(m.question_id);
            const sol = q ? solutions.find((s) => s.question_id === q.id) : undefined;
            const postSolves = improvementByMistakeId.get(m.id) ?? 0;
            const isEditing = editingId === m.id;

            return (
              <article
                key={m.id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {q?.code ?? 'Archived Question'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-amber-700 dark:text-amber-400">
                      {m.mistake_category}
                    </span>
                    {q && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{subjectById.get(q.subject_id)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{topicById.get(q.topic_id)}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{m.resolved ? 'Resolved' : 'Open'}</span>
                    {postSolves > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <TrendingUp className="w-3.5 h-3.5" />
                          Improved ({postSolves} independent solve{postSolves === 1 ? '' : 's'} since)
                        </span>
                      </>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    {new Date(m.created_at).toLocaleDateString()}
                  </span>
                </div>

                {q && (
                  <div className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 rounded-lg p-3">
                    <MathText text={q.question_text} />
                  </div>
                )}

                {isEditing ? (
                  <div className="space-y-2.5 text-xs">
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as MistakeCategory)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      {CANONICAL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <textarea
                      rows={2}
                      value={editCorrection}
                      onChange={(e) => setEditCorrection(e.target.value)}
                      className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(m.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white font-medium cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Save Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Error Explanation & Personal Note</p>
                      <p className="text-slate-600 dark:text-slate-300">{m.mistake_description}</p>
                      <p className="text-slate-400">Attempt summary: {m.user_attempted_summary}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Correct Approach & Prevention Rule</p>
                      <p className="text-slate-600 dark:text-slate-300">{m.correction_note}</p>
                    </div>
                  </div>
                )}

                {sol && (
                  <details className="text-xs">
                    <summary className="font-medium text-blue-700 dark:text-blue-400 cursor-pointer">
                      View Linked Solution ({sol.verified ? 'Verified' : 'AI Unverified'})
                    </summary>
                    <div className="mt-2 rounded-lg bg-slate-50 dark:bg-slate-950 p-3 text-slate-700 dark:text-slate-300">
                      <MathText text={sol.solution_content} />
                    </div>
                  </details>
                )}

                {m.ai_diagnosis && (
                  <div className="rounded-lg bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-xs text-slate-700 dark:text-slate-200">
                    <MathText text={m.ai_diagnosis} />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {q && (
                    <>
                      <button
                        type="button"
                        onClick={() => navigate(`/practice/${q.id}`)}
                        className="min-h-[36px] px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
                      >
                        Reattempt
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleScheduleRevision(q.id)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Schedule Revision
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleStartEdit(m)}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Note
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAIDiagnose(m)}
                    disabled={diagnosingId === m.id}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {diagnosingId === m.id ? 'Diagnosing...' : 'AI Diagnosis'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleResolve(m)}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {m.resolved ? 'Reopen' : 'Mark Resolved'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
