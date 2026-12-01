import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  Target as TargetIcon,
  Trash2,
  XCircle,
} from 'lucide-react';
import { db, enqueueSync, generateUuid, LOCAL_USER_ID } from '../../database/local-db';
import { getQuestionBookName } from '../../engine/sources';
import { getPeriodDateBounds } from '../../engine/targets';
import { useQForge } from '../../hooks/useQForgeStore';
import type {
  TargetPeriodType,
  TargetRecord,
  TargetScopeType,
} from '../../types/qforge';

export const TargetsManagerPanel: React.FC = () => {
  const {
    subjects,
    chapters,
    topics,
    questions,
    sources,
    targetProgressList,
    refresh,
  } = useQForge();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const defaultBounds = getPeriodDateBounds('weekly');
  const [title, setTitle] = useState('');
  const [periodType, setPeriodType] = useState<TargetPeriodType>('weekly');
  const [scopeType, setScopeType] = useState<TargetScopeType>('all');
  const [scopeId, setScopeId] = useState('');
  const [targetCount, setTargetCount] = useState('50');
  const [startDate, setStartDate] = useState(defaultBounds.startDate);
  const [endDate, setEndDate] = useState(defaultBounds.endDate);
  const [formError, setFormError] = useState<string | null>(null);

  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const knownBooks = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      const b = getQuestionBookName(q, sourceById.get(q.source_id));
      if (b) set.add(b);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [questions, sourceById]);

  const handlePeriodChange = (next: TargetPeriodType) => {
    setPeriodType(next);
    if (next !== 'custom') {
      const bounds = getPeriodDateBounds(next);
      setStartDate(bounds.startDate);
      setEndDate(bounds.endDate);
    }
  };

  const resetForm = () => {
    const b = getPeriodDateBounds('weekly');
    setEditingId(null);
    setTitle('');
    setPeriodType('weekly');
    setScopeType('all');
    setScopeId('');
    setTargetCount('50');
    setStartDate(b.startDate);
    setEndDate(b.endDate);
    setFormError(null);
    setShowForm(false);
  };

  const startEdit = (t: TargetRecord) => {
    setEditingId(t.id);
    setTitle(t.title);
    setPeriodType(t.period_type);
    setScopeType(t.scope_type);
    setScopeId(t.scope_id ?? '');
    setTargetCount(String(t.target_count));
    setStartDate(t.start_date);
    setEndDate(t.end_date);
    setFormError(null);
    setShowForm(true);
  };

  const resolveScopeLabel = (): string => {
    if (scopeType === 'all') return 'All Questions';
    if (scopeType === 'pyq') return 'Official PYQs Only';
    if (scopeType === 'subject') {
      return subjects.find((s) => s.id === scopeId)?.name ?? 'Selected Subject';
    }
    if (scopeType === 'chapter') {
      return chapters.find((c) => c.id === scopeId)?.name ?? 'Selected Chapter';
    }
    if (scopeType === 'topic') {
      return topics.find((t) => t.id === scopeId)?.name ?? 'Selected Topic';
    }
    if (scopeType === 'book') {
      return scopeId.trim() || 'Selected Book';
    }
    return 'All Questions';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericTarget = Number(targetCount);
    if (!Number.isFinite(numericTarget) || numericTarget < 1) {
      setFormError('Target count must be a positive whole number.');
      return;
    }
    if (!startDate || !endDate || startDate > endDate) {
      setFormError('End date must be on or after start date.');
      return;
    }
    if (
      (scopeType === 'subject' ||
        scopeType === 'chapter' ||
        scopeType === 'topic' ||
        scopeType === 'book') &&
      !scopeId.trim()
    ) {
      setFormError(`Please select a ${scopeType} for this target.`);
      return;
    }

    const scopeLabel = resolveScopeLabel();
    const autoTitle =
      title.trim() ||
      `${periodType.charAt(0).toUpperCase() + periodType.slice(1)} ${scopeLabel} Target`;
    const nowIso = new Date().toISOString();

    const record: TargetRecord = {
      id: editingId ?? generateUuid(),
      user_id: LOCAL_USER_ID,
      title: autoTitle,
      period_type: periodType,
      scope_type: scopeType,
      scope_id: scopeType === 'all' || scopeType === 'pyq' ? null : scopeId.trim(),
      scope_label: scopeLabel,
      target_count: Math.round(numericTarget),
      start_date: startDate,
      end_date: endDate,
      active: true,
      created_at: editingId
        ? targetProgressList.find((tp) => tp.target.id === editingId)?.target.created_at ?? nowIso
        : nowIso,
      updated_at: nowIso,
    };

    await db.targets.put(record);
    await enqueueSync('targets', record.id, editingId ? 'update' : 'create');
    await refresh();
    resetForm();
  };

  const handleDelete = async (id: string) => {
    await db.targets.delete(id);
    await enqueueSync('targets', id, 'soft_delete');
    setConfirmDeleteId(null);
    await refresh();
  };

  const activeTargets = useMemo(
    () => targetProgressList.filter((tp) => !tp.isHistorical),
    [targetProgressList]
  );
  const historicalTargets = useMemo(
    () => targetProgressList.filter((tp) => tp.isHistorical),
    [targetProgressList]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Question Target Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Counts unique questions attempted within each target window — repeated attempts never double-count.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showForm) {
              resetForm();
            } else {
              setShowForm(true);
            }
          }}
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Close Form' : 'New Target'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {editingId ? 'Edit Question Target' : 'Create Question Target'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Target Title (optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Weekly Mechanics Push"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Period
              </label>
              <select
                value={periodType}
                onChange={(e) => handlePeriodChange(e.target.value as TargetPeriodType)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="custom">Custom Date Window</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Unique Questions Goal
              </label>
              <input
                type="number"
                min={1}
                value={targetCount}
                onChange={(e) => setTargetCount(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Scope
              </label>
              <select
                value={scopeType}
                onChange={(e) => {
                  const next = e.target.value as TargetScopeType;
                  setScopeType(next);
                  if (next === 'subject') setScopeId(subjects[0]?.id ?? '');
                  else if (next === 'chapter') setScopeId(chapters[0]?.id ?? '');
                  else if (next === 'topic') setScopeId(topics[0]?.id ?? '');
                  else if (next === 'book') setScopeId(knownBooks[0] ?? '');
                  else setScopeId('');
                }}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
              >
                <option value="all">All Questions</option>
                <option value="subject">Subject-wise</option>
                <option value="chapter">Chapter-wise</option>
                <option value="topic">Topic-wise</option>
                <option value="book">Book-wise</option>
                <option value="pyq">PYQ Target Only</option>
              </select>
            </div>

            {scopeType === 'subject' && (
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <select
                  value={scopeId}
                  onChange={(e) => setScopeId(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scopeType === 'chapter' && (
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Chapter
                </label>
                <select
                  value={scopeId}
                  onChange={(e) => setScopeId(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                >
                  {chapters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scopeType === 'topic' && (
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Topic
                </label>
                <select
                  value={scopeId}
                  onChange={(e) => setScopeId(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                >
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scopeType === 'book' && (
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Book / Material Name
                </label>
                <input
                  type="text"
                  list="target-books-list"
                  value={scopeId}
                  onChange={(e) => setScopeId(e.target.value)}
                  placeholder="e.g. Concepts of Physics"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs"
                />
                <datalist id="target-books-list">
                  {knownBooks.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-mono"
                required
              />
            </div>
          </div>

          {formError && (
            <p className="text-xs text-red-700 dark:text-red-400">{formError}</p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Create Target'}
            </button>
          </div>
        </form>
      )}

      {/* Active Targets Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {activeTargets.length === 0 ? (
          <div className="md:col-span-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
            No active targets yet. Click <strong>New Target</strong> to create Daily, Weekly, Monthly, Yearly, Subject, Chapter, Topic, Book, or PYQ targets.
          </div>
        ) : (
          activeTargets.map((tp) => {
            const pctBar = Math.min(100, tp.achievementPct);
            const achieved = tp.status === 'achieved';
            return (
              <div
                key={tp.target.id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <TargetIcon
                        className={`w-4 h-4 shrink-0 ${
                          achieved
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-blue-700 dark:text-blue-400'
                        }`}
                      />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {tp.target.title}
                      </h3>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      <span className="capitalize">{tp.target.period_type}</span> · {tp.target.scope_label} ·{' '}
                      <span className="font-mono">{tp.target.start_date}</span> to{' '}
                      <span className="font-mono">{tp.target.end_date}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(tp.target)}
                      aria-label={`Edit ${tp.target.title}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(tp.target.id)}
                      aria-label={`Delete ${tp.target.title}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {tp.completedUnique} / {tp.target.target_count} unique
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        achieved
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      {tp.achievementPct}%
                      {tp.extra > 0 ? ` (+${tp.extra} extra)` : ''}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        achieved ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-blue-700 dark:bg-blue-500'
                      }`}
                      style={{ width: `${pctBar}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-1 text-center text-[11px] border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-slate-400">Target</p>
                    <p className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {tp.target.target_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Done</p>
                    <p className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {tp.completedUnique}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Left</p>
                    <p className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {tp.remaining}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Extra</p>
                    <p className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {tp.extra}
                    </p>
                  </div>
                </div>

                {tp.totalAttemptsInPeriod > tp.completedUnique && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {tp.totalAttemptsInPeriod} total attempts logged in period (deduplicated to {tp.completedUnique} unique)
                  </p>
                )}

                {confirmDeleteId === tp.target.id && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs">
                    <span className="text-red-800 dark:text-red-300">Delete this target?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(tp.target.id)}
                        className="px-2.5 py-1 rounded bg-red-600 text-white font-medium cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Historical Targets */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            Historical Targets ({historicalTargets.length})
          </h3>
          <span className="text-[11px] text-slate-500">Past target windows preserved permanently</span>
        </div>

        {historicalTargets.length === 0 ? (
          <p className="text-xs text-slate-500">
            Completed or expired target windows appear here automatically with Achieved / Missed status. You can also add a past custom date window to evaluate historical performance.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Target</th>
                  <th className="py-2 pr-3 font-medium">Window</th>
                  <th className="py-2 pr-3 font-medium">Completed</th>
                  <th className="py-2 pr-3 font-medium">Achievement</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {historicalTargets.map((tp) => (
                  <tr key={tp.target.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                      {tp.target.title}
                      <div className="text-[11px] text-slate-500 font-normal">{tp.target.scope_label}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {tp.target.start_date} → {tp.target.end_date}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">
                      {tp.completedUnique}/{tp.target.target_count}
                      {tp.extra > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400 ml-1">(+{tp.extra})</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{tp.achievementPct}%</td>
                    <td className="py-2.5 pr-3">
                      {tp.status === 'achieved' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Achieved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
                          <XCircle className="w-3.5 h-3.5" /> Missed
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(tp.target.id)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Remove historical record"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
