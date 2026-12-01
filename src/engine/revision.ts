import type {
  DifficultyLevel,
  MasteryStage,
  RevisionScheduleRecord,
  RevisionStatus,
} from '../types/qforge';

export const SPACED_INTERVALS_DAYS = [0, 1, 3, 7, 21, 30] as const;

const BENCHMARK_SECONDS: Record<DifficultyLevel, number> = {
  Foundation: 120,
  Moderate: 240,
  Challenging: 420,
  Olympiad: 720,
};

export interface RevisionCalculationInput {
  userId: string;
  questionId: string;
  currentSchedule?: RevisionScheduleRecord | null;
  wasIndependent: boolean;
  isCorrect: boolean;
  timeSpentSeconds: number;
  difficulty: DifficultyLevel;
  masteryStage: MasteryStage;
  now?: Date;
}

/**
 * Adaptive spaced-repetition scheduling.
 * Proposed ladder: Same day (0) -> 1d -> 3d -> 7d -> 21d -> 30d
 * Dynamically adjusts based on actual independent performance & solving time.
 */
export function calculateNextRevision(input: RevisionCalculationInput): RevisionScheduleRecord {
  const now = input.now ?? new Date();
  const prevInterval = input.currentSchedule?.interval_days ?? 0;
  const prevReviews = input.currentSchedule?.review_count ?? 0;

  let nextIntervalDays = 1;
  let reviewStatus: RevisionStatus = 'Learning';
  let performance: RevisionScheduleRecord['previous_performance'] = 'incorrect';

  if (input.isCorrect && input.wasIndependent) {
    performance = 'independent_correct';
    const currentIdx = SPACED_INTERVALS_DAYS.findIndex((d) => d >= prevInterval);
    const benchmark = BENCHMARK_SECONDS[input.difficulty];
    const struggledOnTime = input.timeSpentSeconds > benchmark * 1.5;

    if (prevReviews === 0 && prevInterval === 0) {
      nextIntervalDays = struggledOnTime ? 1 : 3;
    } else if (struggledOnTime) {
      // Repeat or step softly if time exceeded 1.5x benchmark
      nextIntervalDays = Math.max(1, prevInterval);
    } else {
      const nextIdx = Math.min(
        SPACED_INTERVALS_DAYS.length - 1,
        (currentIdx === -1 ? 0 : currentIdx) + 1
      );
      nextIntervalDays = SPACED_INTERVALS_DAYS[nextIdx];
    }

    if (input.masteryStage === 'mastered') {
      reviewStatus = 'Mastered';
      nextIntervalDays = 30;
    } else if (prevReviews >= 1) {
      reviewStatus = 'Reattempted';
    } else {
      reviewStatus = 'Learning';
    }
  } else if (input.isCorrect && !input.wasIndependent) {
    // Assisted solve must be re-tested independently soon (1 day)
    performance = 'assisted_correct';
    nextIntervalDays = 1;
    reviewStatus = 'Learning';
  } else {
    // Incorrect: bring back same day or next day as Weak
    performance = 'incorrect';
    nextIntervalDays = 0;
    reviewStatus = 'Weak';
  }

  const nextDate = new Date(now.getTime() + nextIntervalDays * 24 * 60 * 60 * 1000);
  if (nextIntervalDays === 0) {
    // Same day revision: 4 hours later
    nextDate.setTime(now.getTime() + 4 * 60 * 60 * 1000);
  }

  return {
    id: input.currentSchedule?.id ?? `rev_${input.questionId}`,
    user_id: input.userId,
    question_id: input.questionId,
    next_review_at: nextDate.toISOString(),
    interval_days: nextIntervalDays,
    review_status: reviewStatus,
    previous_performance: performance,
    review_count: prevReviews + 1,
    updated_at: now.toISOString(),
  };
}

export function getEffectiveRevisionCategory(
  schedule: RevisionScheduleRecord | undefined,
  masteryStage: MasteryStage,
  now: Date = new Date()
): RevisionStatus {
  if (!schedule) return 'New';
  if (masteryStage === 'mastered' && new Date(schedule.next_review_at).getTime() > now.getTime()) {
    return 'Mastered';
  }
  if (schedule.review_status === 'Weak') {
    return 'Weak';
  }
  if (new Date(schedule.next_review_at).getTime() <= now.getTime()) {
    return 'Due';
  }
  return schedule.review_status;
}

export function isRevisionDue(schedule: RevisionScheduleRecord, now: Date = new Date()): boolean {
  return new Date(schedule.next_review_at).getTime() <= now.getTime();
}
