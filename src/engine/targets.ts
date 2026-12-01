import type {
  AttemptRecord,
  Question,
  SourceRecord,
  TargetPeriodType,
  TargetRecord,
} from '../types/qforge';
import { getQuestionBookName, isPYQQuestion } from './sources';

/**
 * Formats a Date into local timezone YYYY-MM-DD (never UTC shift bugs).
 */
export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateStart(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function parseLocalDateEnd(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
}

export function getPeriodDateBounds(
  periodType: TargetPeriodType,
  referenceDate: Date = new Date()
): { startDate: string; endDate: string } {
  const ref = new Date(referenceDate);
  ref.setHours(0, 0, 0, 0);

  if (periodType === 'daily') {
    const key = toLocalDateKey(ref);
    return { startDate: key, endDate: key };
  }

  if (periodType === 'weekly') {
    // ISO week: Monday to Sunday in local timezone
    const dayOfWeek = ref.getDay(); // 0 = Sun, 1 = Mon ...
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(ref);
    monday.setDate(ref.getDate() + diffToMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { startDate: toLocalDateKey(monday), endDate: toLocalDateKey(sunday) };
  }

  if (periodType === 'monthly') {
    const first = new Date(ref.getFullYear(), ref.getMonth(), 1);
    const last = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
    return { startDate: toLocalDateKey(first), endDate: toLocalDateKey(last) };
  }

  if (periodType === 'yearly') {
    const first = new Date(ref.getFullYear(), 0, 1);
    const last = new Date(ref.getFullYear(), 11, 31);
    return { startDate: toLocalDateKey(first), endDate: toLocalDateKey(last) };
  }

  const key = toLocalDateKey(ref);
  return { startDate: key, endDate: key };
}

export interface TargetProgress {
  target: TargetRecord;
  completedUnique: number;
  totalAttemptsInPeriod: number;
  remaining: number;
  extra: number;
  achievementPct: number;
  status: 'achieved' | 'in_progress' | 'missed';
  isHistorical: boolean;
}

/**
 * Evaluates a target strictly against unique questions attempted in the target window.
 * Solving the same question 5 times inside the target window counts as 1 unique question (prevents double-counting).
 */
export function evaluateTargetProgress(params: {
  target: TargetRecord;
  attempts: AttemptRecord[];
  questions: Question[];
  sources: SourceRecord[];
  now?: Date;
}): TargetProgress {
  const { target, attempts, questions, sources } = params;
  const now = params.now ?? new Date();
  const questionById = new Map(questions.map((q) => [q.id, q]));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  const startMs = parseLocalDateStart(target.start_date).getTime();
  const endMs = parseLocalDateEnd(target.end_date).getTime();
  const todayKey = toLocalDateKey(now);
  const isHistorical = target.end_date < todayKey;

  const uniqueQuestionIds = new Set<string>();
  let totalAttemptsInPeriod = 0;

  for (const att of attempts) {
    if (att.status === 'skipped' || att.status === 'unanswered') continue;
    const attMs = new Date(att.submitted_at).getTime();
    if (Number.isNaN(attMs) || attMs < startMs || attMs > endMs) continue;

    const q = questionById.get(att.question_id);
    if (!q) continue;

    let matchesScope = true;
    if (target.scope_type === 'subject') {
      matchesScope = q.subject_id === target.scope_id;
    } else if (target.scope_type === 'chapter') {
      matchesScope = q.chapter_id === target.scope_id;
    } else if (target.scope_type === 'topic') {
      matchesScope = q.topic_id === target.scope_id;
    } else if (target.scope_type === 'book') {
      const bookName = getQuestionBookName(q, sourceById.get(q.source_id)).toLowerCase();
      matchesScope = Boolean(target.scope_id) && bookName === target.scope_id!.toLowerCase();
    } else if (target.scope_type === 'pyq') {
      matchesScope = isPYQQuestion(q, sourceById.get(q.source_id));
    }

    if (!matchesScope) continue;

    totalAttemptsInPeriod += 1;
    uniqueQuestionIds.add(att.question_id);
  }

  const completedUnique = uniqueQuestionIds.size;
  const targetCount = Math.max(1, target.target_count);
  const remaining = Math.max(0, targetCount - completedUnique);
  const extra = Math.max(0, completedUnique - targetCount);
  const achievementPct = Math.round((completedUnique / targetCount) * 100);

  let status: TargetProgress['status'] = 'in_progress';
  if (completedUnique >= targetCount) {
    status = 'achieved';
  } else if (isHistorical) {
    status = 'missed';
  }

  return {
    target,
    completedUnique,
    totalAttemptsInPeriod,
    remaining,
    extra,
    achievementPct,
    status,
    isHistorical,
  };
}
