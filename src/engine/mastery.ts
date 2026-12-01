import type {
  AttemptRecord,
  MasteryHistoryEntry,
  MasteryRecord,
  MasteryStage,
  Question,
} from '../types/qforge';

const DELAYED_RETRIEVAL_HOURS = 24;

export function isIndependentAttempt(attempt: Pick<AttemptRecord, 'assistance_level' | 'hints_used'>): boolean {
  return attempt.assistance_level === 'independent' && attempt.hints_used.length === 0;
}

/**
 * Computes auditable question mastery strictly from raw attempt records and variation successes.
 * Core Principle #4: Never confuse a single correct answer or assisted answer with mastery.
 */
export function computeQuestionMastery(
  userId: string,
  questionId: string,
  questionAttempts: AttemptRecord[],
  variationIndependentSuccesses = 0,
  explanationRecorded = false,
  existingRecord?: MasteryRecord | null
): MasteryRecord {
  const sorted = [...questionAttempts]
    .filter((a) => a.status !== 'skipped' && a.status !== 'unanswered')
    .sort((a, b) => new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime());

  let independentSuccesses = 0;
  let assistedAttempts = 0;
  let delayedSuccesses = 0;
  let incorrectCount = 0;
  let firstIndependentTimestamp: number | null = null;
  let lastIndependentTimestamp: number | null = null;

  for (const att of sorted) {
    const independent = isIndependentAttempt(att);
    if (!independent) {
      assistedAttempts += 1;
      if (!att.is_correct) incorrectCount += 1;
      continue;
    }

    if (att.is_correct) {
      independentSuccesses += 1;
      const ts = new Date(att.submitted_at).getTime();
      if (firstIndependentTimestamp === null) {
        firstIndependentTimestamp = ts;
      } else if (
        lastIndependentTimestamp !== null &&
        ts - lastIndependentTimestamp >= DELAYED_RETRIEVAL_HOURS * 3600 * 1000
      ) {
        delayedSuccesses += 1;
      }
      lastIndependentTimestamp = ts;
    } else {
      incorrectCount += 1;
    }
  }

  const latestAttempt = sorted[sorted.length - 1];
  const latestAssistedCorrect = sorted.some((a) => !isIndependentAttempt(a) && a.is_correct);

  let computedStage: MasteryStage = 'unseen';
  let auditNote = 'Not attempted yet.';

  if (sorted.length === 0) {
    computedStage = 'unseen';
  } else if (
    independentSuccesses >= 2 &&
    delayedSuccesses >= 1 &&
    (variationIndependentSuccesses >= 1 || explanationRecorded)
  ) {
    computedStage = 'mastered';
    auditNote = `Mastered: ${independentSuccesses} independent solves, ${delayedSuccesses} delayed retrieval(s), and ${
      variationIndependentSuccesses >= 1 ? `${variationIndependentSuccesses} variation solve(s)` : 'verified explanation recorded'
    }.`;
  } else if (independentSuccesses >= 2 && delayedSuccesses >= 1) {
    computedStage = 'retained';
    auditNote = `Repeatedly solved correctly across ≥24h delay (${independentSuccesses} independent solves). Record explanation or solve a variation for full mastery.`;
  } else if (independentSuccesses >= 2) {
    computedStage = 'retained';
    auditNote = `Repeatedly solved independently (${independentSuccesses} times). Verify again after 24h for full delayed mastery.`;
  } else if (independentSuccesses === 1) {
    computedStage = 'independent_solved';
    auditNote = `Solved independently once (under revision). Needs repeated independent retrieval (≥24h later) to earn mastery.`;
  } else if (latestAssistedCorrect) {
    computedStage = 'assisted_solved';
    auditNote = `Solved only with hints or solution assistance (${assistedAttempts} assisted attempt(s)). Does NOT count toward independent mastery.`;
  } else if (incorrectCount > 0) {
    computedStage = 'incorrect';
    auditNote = `${sorted.length} attempt(s) logged with ${incorrectCount} incorrect outcome(s) and no independent solve yet.`;
  } else {
    computedStage = 'attempted';
    auditNote = `${sorted.length} attempt(s) logged without an independent correct solution yet.`;
  }

  const finalStage = existingRecord?.manual_override_stage ?? computedStage;
  const finalAuditNote = existingRecord?.manual_override_stage
    ? `Manual status override (${masteryStageLabel(existingRecord.manual_override_stage)}). Computed evidence: ${auditNote}`
    : auditNote;

  const history: MasteryHistoryEntry[] = [...(existingRecord?.history ?? [])];
  const lastHist = history[history.length - 1];
  if (!lastHist || lastHist.stage !== finalStage) {
    history.push({
      changed_at: latestAttempt ? latestAttempt.submitted_at : new Date().toISOString(),
      stage: finalStage,
      reason: finalAuditNote,
      manual: Boolean(existingRecord?.manual_override_stage),
    });
  }

  return {
    id: `mastery_${questionId}`,
    user_id: userId,
    question_id: questionId,
    mastery_stage: finalStage,
    manual_override_stage: existingRecord?.manual_override_stage ?? null,
    independent_successes: independentSuccesses,
    assisted_attempts: assistedAttempts,
    delayed_successes: delayedSuccesses,
    variation_successes: variationIndependentSuccesses,
    explanation_recorded: explanationRecorded,
    last_assessed_at: latestAttempt ? latestAttempt.submitted_at : new Date(0).toISOString(),
    audit_note: finalAuditNote,
    history: history.slice(-20),
  };
}

export function masteryStageScore(stage: MasteryStage): number {
  switch (stage) {
    case 'unseen':
      return 0;
    case 'incorrect':
      return 10;
    case 'attempted':
      return 20;
    case 'assisted_solved':
      return 35;
    case 'under_revision':
      return 50;
    case 'independent_solved':
      return 65;
    case 'retained':
      return 85;
    case 'mastered':
      return 100;
  }
}

export function masteryStageLabel(stage: MasteryStage): string {
  switch (stage) {
    case 'unseen':
      return 'Not Attempted';
    case 'incorrect':
      return 'Incorrect';
    case 'attempted':
      return 'Attempted';
    case 'assisted_solved':
      return 'Assisted Only';
    case 'under_revision':
      return 'Under Revision';
    case 'independent_solved':
      return 'Under Revision (1x Ind.)';
    case 'retained':
      return 'Repeatedly Solved';
    case 'mastered':
      return 'Mastered';
  }
}

export const ALL_MANUAL_MASTERY_STAGES: { stage: MasteryStage; label: string }[] = [
  { stage: 'unseen', label: 'Not Attempted' },
  { stage: 'attempted', label: 'Attempted' },
  { stage: 'incorrect', label: 'Incorrect' },
  { stage: 'under_revision', label: 'Under Revision' },
  { stage: 'retained', label: 'Repeatedly Solved Correctly' },
  { stage: 'mastered', label: 'Mastered' },
];

export interface GroupMasterySummary {
  groupId: string;
  totalQuestions: number;
  masteredCount: number;
  repeatedlySolvedCount: number;
  underRevisionCount: number;
  incorrectCount: number;
  independentCount: number;
  assistedOnlyCount: number;
  masteryPercent: number;
}

export function aggregateGroupMastery(
  questions: Question[],
  masteryByQuestionId: Record<string, MasteryRecord>,
  keySelector: (q: Question) => string
): Record<string, GroupMasterySummary> {
  const buckets: Record<string, Question[]> = {};
  for (const q of questions) {
    if (q.deleted_at) continue;
    const key = keySelector(q);
    if (!key) continue;
    if (!buckets[key]) buckets[key] = [];
    buckets[key].push(q);
  }

  const result: Record<string, GroupMasterySummary> = {};
  for (const [groupId, qs] of Object.entries(buckets)) {
    let scoreSum = 0;
    let masteredCount = 0;
    let repeatedlySolvedCount = 0;
    let underRevisionCount = 0;
    let incorrectCount = 0;
    let independentCount = 0;
    let assistedOnlyCount = 0;

    for (const q of qs) {
      const rec = masteryByQuestionId[q.id];
      const stage: MasteryStage = rec ? rec.mastery_stage : 'unseen';
      scoreSum += masteryStageScore(stage);
      if (stage === 'mastered') masteredCount += 1;
      if (stage === 'retained') repeatedlySolvedCount += 1;
      if (stage === 'under_revision' || stage === 'independent_solved') underRevisionCount += 1;
      if (stage === 'incorrect') incorrectCount += 1;
      if (stage === 'independent_solved' || stage === 'retained' || stage === 'mastered') {
        independentCount += 1;
      }
      if (stage === 'assisted_solved') assistedOnlyCount += 1;
    }

    result[groupId] = {
      groupId,
      totalQuestions: qs.length,
      masteredCount,
      repeatedlySolvedCount,
      underRevisionCount,
      incorrectCount,
      independentCount,
      assistedOnlyCount,
      masteryPercent: qs.length > 0 ? Math.round(scoreSum / qs.length) : 0,
    };
  }

  return result;
}
