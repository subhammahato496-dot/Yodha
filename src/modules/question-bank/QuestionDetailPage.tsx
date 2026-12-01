import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  Copy,
  Edit3,
  PenTool,
  RotateCcw,
  Save,
  Star,
  Trash2,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import {
  db,
  duplicateQuestionById,
  enqueueSync,
  setManualMasteryStage,
} from '../../database/local-db';
import { LOCAL_USER_ID } from '../../database/seed';
import { MathText } from '../../components/common/MathText';
import { QuestionDiagram } from '../../components/question/QuestionDiagram';
import {
  ImageGalleryViewer,
  type GalleryImageItem,
} from '../../components/question/ImageGalleryViewer';
import { formatTimerSeconds } from '../../engine/scoring';
import {
  ALL_MANUAL_MASTERY_STAGES,
  isIndependentAttempt,
  masteryStageLabel,
} from '../../engine/mastery';
import {
  formatSourceSummary,
  getQuestionAuthor,
  getQuestionBookName,
  getQuestionExercise,
  getQuestionNumberLabel,
  getSourceClassificationLabel,
} from '../../engine/sources';
import type { MasteryStage } from '../../types/qforge';

export const QuestionDetailPage: React.FC = () => {
  const { questionId } = useParams<{ questionId: string }>();
  const navigate = useNavigate();
  const {
    questions,
    questionAssets,
    options,
    subjects,
    chapters,
    topics,
    sources,
    attempts,
    masteryByQuestionId,
    revisions,
    refresh,
  } = useQForge();

  const question = questions.find((q) => q.id === questionId);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(question?.question_text ?? '');
  const [editAnswer, setEditAnswer] = useState(question?.correct_answer ?? '');
  const [editSummary, setEditSummary] = useState('');
  const [notesDraft, setNotesDraft] = useState(question?.personal_notes ?? '');
  const [notesDirty, setNotesDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const qImages: GalleryImageItem[] = useMemo(() => {
    if (!question) return [];
    return questionAssets
      .filter((a) => a.question_id === question.id && Boolean(a.local_data_url))
      .map((a) => ({
        id: a.id,
        src: a.local_data_url || '',
        caption: a.caption,
        assetType: a.asset_type,
      }));
  }, [question, questionAssets]);

  if (!question) {
    return (
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">Question not found in local bank.</p>
        <button
          type="button"
          onClick={() => navigate('/bank')}
          className="min-h-[42px] px-4 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer"
        >
          Back to Question Bank
        </button>
      </div>
    );
  }

  const subject = subjects.find((s) => s.id === question.subject_id);
  const chapter = chapters.find((c) => c.id === question.chapter_id);
  const topic = topics.find((t) => t.id === question.topic_id);
  const source = sources.find((s) => s.id === question.source_id);
  const qOptions = options.filter((o) => o.question_id === question.id);
  const qAttempts = attempts.filter((a) => a.question_id === question.id);
  const mastery = masteryByQuestionId[question.id];
  const rev = revisions.find((r) => r.question_id === question.id);

  const bookName = getQuestionBookName(question, source);
  const authorName = getQuestionAuthor(question, source);
  const exerciseName = getQuestionExercise(question, source);
  const qNo = getQuestionNumberLabel(question, source);

  const handleToggleBookmark = async () => {
    await db.questions.update(question.id, {
      is_bookmarked: !question.is_bookmarked,
      updated_at: new Date().toISOString(),
    });
    await refresh();
  };

  const handleToggleImportant = async () => {
    await db.questions.update(question.id, {
      is_important: !question.is_important,
      updated_at: new Date().toISOString(),
    });
    await refresh();
  };

  const handleDuplicate = async () => {
    const copy = await duplicateQuestionById(question.id);
    if (copy) {
      await refresh();
      navigate(`/question/${copy.id}`);
    }
  };

  const handleAddToRevision = async () => {
    const now = new Date().toISOString();
    await db.revisionSchedule.put({
      id: rev?.id ?? `rev_${question.id}`,
      user_id: LOCAL_USER_ID,
      question_id: question.id,
      next_review_at: now,
      interval_days: 0,
      review_status: 'Due',
      previous_performance: rev?.previous_performance ?? 'new',
      review_count: rev?.review_count ?? 0,
      updated_at: now,
    });
    await refresh();
    setFeedback('Added to Revision Centre (due today).');
  };

  const handleSaveNotes = async () => {
    await db.questions.update(question.id, {
      personal_notes: notesDraft.trim() || undefined,
      updated_at: new Date().toISOString(),
    });
    setNotesDirty(false);
    setFeedback('Personal notes saved locally.');
    await refresh();
  };

  const handleSaveEdit = async () => {
    if (!editText.trim()) return;
    const now = new Date().toISOString();
    const nextAudit = [
      ...question.audit_trail,
      {
        edited_at: now,
        summary: editSummary.trim() || 'Edited question statement / answer key',
        previous_text: question.question_text,
      },
    ];
    await db.questions.update(question.id, {
      question_text: editText.trim(),
      correct_answer: editAnswer.trim() || question.correct_answer,
      audit_trail: nextAudit,
      updated_at: now,
    });
    await enqueueSync('questions', question.id, 'update');
    setEditing(false);
    setEditSummary('');
    setFeedback('Question updated with audit trail entry.');
    await refresh();
  };

  const handleSoftDelete = async () => {
    await db.questions.update(question.id, { deleted_at: new Date().toISOString() });
    await enqueueSync('questions', question.id, 'soft_delete');
    await refresh();
    navigate('/bank');
  };

  const handleManualMastery = async (val: string) => {
    await setManualMasteryStage(question.id, val === 'auto' ? null : (val as MasteryStage));
    setFeedback('Mastery status updated.');
    await refresh();
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/bank')}
          className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Bank
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleImportant()}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border text-xs font-medium cursor-pointer ${
              question.is_important
                ? 'border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                : 'border-slate-200 dark:border-slate-700'
            }`}
          >
            <Star className="w-3.5 h-3.5" fill={question.is_important ? 'currentColor' : 'none'} />
            {question.is_important ? 'Important' : 'Mark Important'}
          </button>
          <button
            type="button"
            onClick={() => void handleToggleBookmark()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5" fill={question.is_bookmarked ? 'currentColor' : 'none'} />
            {question.is_bookmarked ? 'Bookmarked' : 'Bookmark'}
          </button>
          <button
            type="button"
            onClick={() => void handleDuplicate()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => void handleAddToRevision()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Revise
          </button>
          <button
            type="button"
            onClick={() => {
              setEditText(question.question_text);
              setEditAnswer(question.correct_answer);
              setEditing((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => navigate(`/practice/${question.id}`)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
          >
            <PenTool className="w-3.5 h-3.5" />
            Start Solving
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-xs text-blue-800 dark:text-blue-200">
          {feedback}
        </div>
      )}

      {/* Main Question Statement Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-7 space-y-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono font-semibold text-slate-900 dark:text-white">{question.code}</span>
          <span aria-hidden="true">·</span>
          <span>{subject?.name}</span>
          <span aria-hidden="true">·</span>
          <span>{chapter?.name}</span>
          <span aria-hidden="true">·</span>
          <span>{topic?.name}</span>
          {question.subtopic && (
            <>
              <span aria-hidden="true">·</span>
              <span>{question.subtopic}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{question.difficulty}</span>
          <span aria-hidden="true">·</span>
          <span>{question.question_type.replace('_', ' ').toUpperCase()}</span>
        </div>

        {editing ? (
          <div className="space-y-3">
            <textarea
              rows={5}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={editAnswer}
                onChange={(e) => setEditAnswer(e.target.value)}
                placeholder="Verified answer key"
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <input
                type="text"
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                placeholder="Audit note (e.g. Fixed LaTeX typo)"
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Question
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveEdit()}
                  className="min-h-[38px] px-4 rounded-lg bg-blue-700 text-white text-xs font-medium cursor-pointer"
                >
                  Save Revision
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-base text-slate-900 dark:text-slate-100">
            <MathText text={question.question_text} />
          </div>
        )}

        <QuestionDiagram diagramKey={question.diagram_key} />
        {qImages.length > 0 && <ImageGalleryViewer images={qImages} />}

        {qOptions.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            {qOptions.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-start gap-2.5 text-sm"
              >
                <span className="font-mono font-semibold text-slate-500">{o.option_label}.</span>
                <MathText text={o.option_content} />
              </div>
            ))}
          </div>
        )}

        {/* Source & Mastery Grid */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="space-y-1">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Source & Attribution ({getSourceClassificationLabel(question.source_classification)})
            </p>
            <p className="text-slate-700 dark:text-slate-300 font-medium">
              {formatSourceSummary(question, source)}
            </p>
            {bookName && (
              <p>
                Book: <strong>{bookName}</strong>
                {authorName ? ` · Author: ${authorName}` : ''}
                {question.edition ? ` · Ed: ${question.edition}` : ''}
                {question.volume ? ` · Vol: ${question.volume}` : ''}
              </p>
            )}
            {(exerciseName || qNo || question.page_number) && (
              <p>
                {exerciseName ? `Exercise: ${exerciseName}` : ''}
                {qNo ? `${exerciseName ? ' · ' : ''}Q.${qNo}` : ''}
                {question.page_number ? ` · Page ${question.page_number}` : ''}
              </p>
            )}
            {question.exam_year && (
              <p>
                PYQ: {question.exam_type} {question.exam_year}
                {question.exam_session ? ` · ${question.exam_session}` : ''}
                {question.exam_paper ? ` · ${question.exam_paper}` : ''}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-slate-800 dark:text-slate-200">Mastery Audit</p>
              <select
                aria-label="Manual mastery override"
                value={mastery?.manual_override_stage ?? 'auto'}
                onChange={(e) => void handleManualMastery(e.target.value)}
                className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px]"
              >
                <option value="auto">Auto (Evidence)</option>
                {ALL_MANUAL_MASTERY_STAGES.map((m) => (
                  <option key={m.stage} value={m.stage}>Manual: {m.label}</option>
                ))}
              </select>
            </div>
            <p>
              Stage:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {masteryStageLabel(mastery?.mastery_stage ?? 'unseen')}
              </strong>
            </p>
            <p>{mastery?.audit_note ?? 'Not attempted yet.'}</p>
          </div>
        </div>
      </section>

      {/* Personal Notes Card */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            Personal Notes & Concept Reminders
          </h2>
          {notesDirty && (
            <button
              type="button"
              onClick={() => void handleSaveNotes()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Notes
            </button>
          )}
        </div>
        <textarea
          rows={3}
          value={notesDraft}
          onChange={(e) => {
            setNotesDraft(e.target.value);
            setNotesDirty(true);
          }}
          placeholder="Add personal solving hints, trap warnings, or alternative approach notes..."
          className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
        />
      </section>

      {/* Attempt History */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
          Attempt History ({qAttempts.length} total attempt{qAttempts.length === 1 ? '' : 's'})
        </h2>
        {qAttempts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No attempts recorded yet. Start solving to build your independent mastery record.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {qAttempts.map((att, idx) => {
              const ind = isIndependentAttempt(att);
              const attemptNum = att.attempt_number ?? qAttempts.length - idx;
              return (
                <div
                  key={att.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        Attempt #{attemptNum}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          att.status === 'skipped'
                            ? 'text-slate-500'
                            : att.is_correct
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {att.status === 'skipped'
                          ? 'Skipped'
                          : att.is_correct
                            ? 'Correct'
                            : att.is_partial
                              ? 'Partial'
                              : 'Incorrect'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Answer: {att.answer_submitted || 'Blank'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ind ? 'Independent' : `Assisted (${att.assistance_level.replace('_', ' ')})`}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatTimerSeconds(att.time_spent)}</span>
                      {att.confidence_level && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Confidence: {att.confidence_level}</span>
                        </>
                      )}
                      {att.mistake_category && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-700 dark:text-red-400">{att.mistake_category}</span>
                        </>
                      )}
                    </div>
                    {att.rough_notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">Notes: {att.rough_notes}</p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    {new Date(att.submitted_at).toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {mastery?.history && mastery.history.length > 0 && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Mastery History</h2>
          <ul className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            {mastery.history.map((entry, idx) => (
              <li key={idx}>
                <span className="font-mono">{new Date(entry.changed_at).toLocaleString()}</span> —{' '}
                <strong>{masteryStageLabel(entry.stage)}</strong> ({entry.reason})
              </li>
            ))}
          </ul>
        </section>
      )}

      {question.audit_trail.length > 0 && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Edit Audit Trail</h2>
          <ul className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            {question.audit_trail.map((entry, idx) => (
              <li key={idx}>
                <span className="font-mono">{new Date(entry.edited_at).toLocaleString()}</span> — {entry.summary}
              </li>
            ))}
          </ul>
        </section>
      )}

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete question"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Delete {question.code}?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              This question will be safely archived (soft-deleted) without corrupting historical attempts, targets, or test reports.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[38px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSoftDelete()}
                className="min-h-[38px] px-4 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
