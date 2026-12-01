import type {
  MarkingConfiguration,
  MockTestSection,
  Question,
  SourceRecord,
  TestAttemptResponse,
} from '../types/qforge';
import { formatSourceSummary, getQuestionBookName, isPYQQuestion } from './sources';

export interface EvaluationResult {
  isCorrect: boolean;
  isPartial: boolean;
  marksAwarded: number;
  normalizedSubmitted: string;
  normalizedExpected: string;
  feedback: string;
}

export const EXAM_MARKING_PRESETS: Record<string, MarkingConfiguration> = {
  'JEE Main': {
    scheme_name: 'JEE Main Standard (+4 / -1)',
    correct_marks: 4,
    incorrect_marks: -1,
    unattempted_marks: 0,
    partial_marking: false,
  },
  'JEE Advanced': {
    scheme_name: 'JEE Advanced Multi-Correct (+4 / -2, Partial)',
    correct_marks: 4,
    incorrect_marks: -2,
    unattempted_marks: 0,
    partial_marking: true,
  },
  'Physics Olympiad': {
    scheme_name: 'Physics Olympiad INPhO / IPhO (+10 / 0)',
    correct_marks: 10,
    incorrect_marks: 0,
    unattempted_marks: 0,
    partial_marking: true,
  },
  'Practice Set': {
    scheme_name: 'Diagnostic Practice (+4 / 0)',
    correct_marks: 4,
    incorrect_marks: 0,
    unattempted_marks: 0,
    partial_marking: false,
  },
};

function parseOptionSet(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .toUpperCase()
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => /^[A-D]$/.test(s))
    )
  ).sort();
}

function normalizeMatchPairs(raw: string): string[] {
  return raw
    .toUpperCase()
    .split(/[,;]+/)
    .map((p) => p.replace(/\s+/g, '').replace(/[:=>]+/g, '-'))
    .filter(Boolean)
    .sort();
}

export function evaluateAnswer(
  question: Pick<Question, 'question_type' | 'correct_answer' | 'numerical_tolerance'>,
  rawSubmitted: string,
  marking: MarkingConfiguration = EXAM_MARKING_PRESETS['JEE Main']
): EvaluationResult {
  const trimmed = rawSubmitted.trim();
  const expectedTrimmed = question.correct_answer.trim();

  if (!trimmed) {
    return {
      isCorrect: false,
      isPartial: false,
      marksAwarded: marking.unattempted_marks,
      normalizedSubmitted: '',
      normalizedExpected: expectedTrimmed,
      feedback: 'Unattempted',
    };
  }

  if (question.question_type === 'mcq_single' || question.question_type === 'assertion_reason') {
    const sub = trimmed.toUpperCase();
    const exp = expectedTrimmed.toUpperCase();
    const isCorrect = sub === exp;
    return {
      isCorrect,
      isPartial: false,
      marksAwarded: isCorrect ? marking.correct_marks : marking.incorrect_marks,
      normalizedSubmitted: sub,
      normalizedExpected: exp,
      feedback: isCorrect ? 'Correct choice selected.' : `Incorrect. Verified option is ${exp}.`,
    };
  }

  if (question.question_type === 'mcq_multi') {
    const subSet = parseOptionSet(trimmed);
    const expSet = parseOptionSet(expectedTrimmed);
    const subStr = subSet.join(',');
    const expStr = expSet.join(',');

    const hasWrongOption = subSet.some((opt) => !expSet.includes(opt));
    if (hasWrongOption || subSet.length === 0) {
      return {
        isCorrect: false,
        isPartial: false,
        marksAwarded: marking.incorrect_marks,
        normalizedSubmitted: subStr,
        normalizedExpected: expStr,
        feedback: `Contains an incorrect option. Verified options: ${expStr}.`,
      };
    }

    if (subSet.length === expSet.length) {
      return {
        isCorrect: true,
        isPartial: false,
        marksAwarded: marking.correct_marks,
        normalizedSubmitted: subStr,
        normalizedExpected: expStr,
        feedback: 'All correct options selected.',
      };
    }

    if (marking.partial_marking) {
      const partialMarks = Math.min(subSet.length, Math.max(1, marking.correct_marks - 1));
      return {
        isCorrect: false,
        isPartial: true,
        marksAwarded: partialMarks,
        normalizedSubmitted: subStr,
        normalizedExpected: expStr,
        feedback: `Partially correct (${subSet.length}/${expSet.length} options). Partial marks: +${partialMarks}.`,
      };
    }

    return {
      isCorrect: false,
      isPartial: false,
      marksAwarded: marking.incorrect_marks,
      normalizedSubmitted: subStr,
      normalizedExpected: expStr,
      feedback: `Incomplete selection. Verified options: ${expStr}.`,
    };
  }

  if (question.question_type === 'integer') {
    const subVal = Number(trimmed.replace(/,/g, ''));
    const expVal = Number(expectedTrimmed.replace(/,/g, ''));
    const isInt = Number.isInteger(subVal) && Number.isInteger(expVal);
    const isCorrect = isInt && subVal === expVal;
    return {
      isCorrect,
      isPartial: false,
      marksAwarded: isCorrect ? marking.correct_marks : marking.incorrect_marks,
      normalizedSubmitted: Number.isNaN(subVal) ? trimmed : String(subVal),
      normalizedExpected: Number.isNaN(expVal) ? expectedTrimmed : String(expVal),
      feedback: isCorrect
        ? `Exact integer matched (${expVal}).`
        : `Incorrect integer. Verified integer answer: ${expectedTrimmed}.`,
    };
  }

  if (question.question_type === 'numerical') {
    const subVal = Number(trimmed.replace(/,/g, ''));
    const expVal = Number(expectedTrimmed.replace(/,/g, ''));
    const tol = question.numerical_tolerance ?? 0.02;

    if (Number.isNaN(subVal) || Number.isNaN(expVal)) {
      const exactMatch = trimmed.toLowerCase() === expectedTrimmed.toLowerCase();
      return {
        isCorrect: exactMatch,
        isPartial: false,
        marksAwarded: exactMatch ? marking.correct_marks : marking.incorrect_marks,
        normalizedSubmitted: trimmed,
        normalizedExpected: expectedTrimmed,
        feedback: exactMatch ? 'Exact answer matched.' : `Expected ${expectedTrimmed}.`,
      };
    }

    const diff = Math.abs(subVal - expVal);
    const isCorrect = diff <= tol + 1e-9;
    return {
      isCorrect,
      isPartial: false,
      marksAwarded: isCorrect ? marking.correct_marks : marking.incorrect_marks,
      normalizedSubmitted: String(subVal),
      normalizedExpected: String(expVal),
      feedback: isCorrect
        ? `Within tolerance (±${tol}). Verified value: ${expVal}.`
        : `Outside tolerance (±${tol}). Verified value: ${expVal}.`,
    };
  }

  if (question.question_type === 'match_column') {
    const subPairs = normalizeMatchPairs(trimmed);
    const expPairs = normalizeMatchPairs(expectedTrimmed);
    const subStr = subPairs.join(',');
    const expStr = expPairs.join(',');

    if (expPairs.length === 0) {
      const eq = trimmed.toUpperCase() === expectedTrimmed.toUpperCase();
      return {
        isCorrect: eq,
        isPartial: false,
        marksAwarded: eq ? marking.correct_marks : marking.incorrect_marks,
        normalizedSubmitted: trimmed.toUpperCase(),
        normalizedExpected: expectedTrimmed.toUpperCase(),
        feedback: eq ? 'Column match verified.' : `Verified match: ${expectedTrimmed}.`,
      };
    }

    const matchedCount = subPairs.filter((p) => expPairs.includes(p)).length;
    const hasWrong = subPairs.some((p) => !expPairs.includes(p));
    if (!hasWrong && matchedCount === expPairs.length) {
      return {
        isCorrect: true,
        isPartial: false,
        marksAwarded: marking.correct_marks,
        normalizedSubmitted: subStr,
        normalizedExpected: expStr,
        feedback: 'All column pairs matched accurately.',
      };
    }
    if (!hasWrong && matchedCount > 0 && marking.partial_marking) {
      const partialMarks = Math.round(((matchedCount / expPairs.length) * marking.correct_marks) * 100) / 100;
      return {
        isCorrect: false,
        isPartial: true,
        marksAwarded: partialMarks,
        normalizedSubmitted: subStr,
        normalizedExpected: expStr,
        feedback: `Partially matched (${matchedCount}/${expPairs.length} pairs). Partial marks: +${partialMarks}.`,
      };
    }
    return {
      isCorrect: false,
      isPartial: false,
      marksAwarded: marking.incorrect_marks,
      normalizedSubmitted: subStr,
      normalizedExpected: expStr,
      feedback: `Incorrect match. Verified pairs: ${expStr}.`,
    };
  }

  if (question.question_type === 'image_based') {
    // Image-based questions can have single letter, multi-letter, or numerical keys
    if (/^[A-D]$/i.test(expectedTrimmed)) {
      const isCorrect = trimmed.toUpperCase() === expectedTrimmed.toUpperCase();
      return {
        isCorrect,
        isPartial: false,
        marksAwarded: isCorrect ? marking.correct_marks : marking.incorrect_marks,
        normalizedSubmitted: trimmed.toUpperCase(),
        normalizedExpected: expectedTrimmed.toUpperCase(),
        feedback: isCorrect ? 'Correct answer.' : `Verified answer: ${expectedTrimmed.toUpperCase()}.`,
      };
    }
    const subVal = Number(trimmed.replace(/,/g, ''));
    const expVal = Number(expectedTrimmed.replace(/,/g, ''));
    if (!Number.isNaN(subVal) && !Number.isNaN(expVal)) {
      const tol = question.numerical_tolerance ?? 0.02;
      const isCorrect = Math.abs(subVal - expVal) <= tol + 1e-9;
      return {
        isCorrect,
        isPartial: false,
        marksAwarded: isCorrect ? marking.correct_marks : marking.incorrect_marks,
        normalizedSubmitted: String(subVal),
        normalizedExpected: String(expVal),
        feedback: isCorrect ? `Within tolerance (±${tol}).` : `Verified value: ${expVal}.`,
      };
    }
    const isCorrect = trimmed.toLowerCase() === expectedTrimmed.toLowerCase();
    return {
      isCorrect,
      isPartial: false,
      marksAwarded: isCorrect ? marking.correct_marks : marking.incorrect_marks,
      normalizedSubmitted: trimmed,
      normalizedExpected: expectedTrimmed,
      feedback: isCorrect ? 'Verified answer matched.' : `Expected: ${expectedTrimmed}.`,
    };
  }

  // Subjective self-assessment mode
  const selfMarkedCorrect = trimmed.toUpperCase() === 'SELF_VERIFIED_CORRECT';
  return {
    isCorrect: selfMarkedCorrect,
    isPartial: false,
    marksAwarded: selfMarkedCorrect ? marking.correct_marks : 0,
    normalizedSubmitted: trimmed,
    normalizedExpected: expectedTrimmed,
    feedback: selfMarkedCorrect
      ? 'Self-verified derivation recorded.'
      : 'Subjective attempt logged for solution comparison.',
  };
}

export interface MockTestScoreSummary {
  totalScore: number;
  maxScore: number;
  attemptedCount: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  accuracy: number;
  responses: TestAttemptResponse[];
}

export function scoreMockTest(
  questions: Pick<
    Question,
    | 'id'
    | 'question_type'
    | 'correct_answer'
    | 'numerical_tolerance'
    | 'code'
    | 'subject_id'
    | 'chapter_id'
    | 'topic_id'
    | 'difficulty'
    | 'source_id'
    | 'source_classification'
    | 'book_name'
    | 'author'
    | 'exercise'
    | 'question_number'
    | 'page_number'
    | 'exam_type'
    | 'exam_year'
    | 'exam_session'
    | 'exam_paper'
    | 'pyq_question_number'
  >[],
  answersByQuestionId: Record<string, string>,
  timeSpentByQuestionId: Record<string, number>,
  markedByQuestionId: Record<string, boolean>,
  marking: MarkingConfiguration,
  options?: {
    sections?: MockTestSection[];
    visitedByQuestionId?: Record<string, boolean>;
    sourcesById?: Map<string, SourceRecord>;
  }
): MockTestScoreSummary {
  let totalScore = 0;
  let maxScore = 0;
  let attemptedCount = 0;
  let correctCount = 0;
  let partialCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;

  const sectionByQuestionId = new Map<string, MockTestSection>();
  if (options?.sections) {
    for (const sec of options.sections) {
      for (const qid of sec.question_ids) {
        sectionByQuestionId.set(qid, sec);
      }
    }
  }

  const responses: TestAttemptResponse[] = questions.map((q) => {
    const sec = sectionByQuestionId.get(q.id);
    const activeMarking: MarkingConfiguration = sec
      ? {
          scheme_name: sec.name,
          correct_marks: sec.correct_marks,
          incorrect_marks: sec.incorrect_marks,
          unattempted_marks: sec.unattempted_marks,
          partial_marking: sec.partial_marking,
        }
      : marking;

    maxScore += activeMarking.correct_marks;

    const raw = (answersByQuestionId[q.id] ?? '').trim();
    const evalRes = evaluateAnswer(q, raw, activeMarking);
    totalScore += evalRes.marksAwarded;

    if (!raw) {
      unattemptedCount += 1;
    } else {
      attemptedCount += 1;
      if (evalRes.isCorrect) correctCount += 1;
      else if (evalRes.isPartial) partialCount += 1;
      else incorrectCount += 1;
    }

    const src = q.source_id ? options?.sourcesById?.get(q.source_id) : undefined;
    const isPyq = q.exam_type ? isPYQQuestion(q, src) : false;
    const bookName = getQuestionBookName(q, src);
    const sourceLabel = q.exam_type ? formatSourceSummary(q, src) : src?.name;

    return {
      question_id: q.id,
      section_id: sec?.id,
      answer_submitted: raw,
      time_spent: timeSpentByQuestionId[q.id] ?? 0,
      marked_for_review: Boolean(markedByQuestionId[q.id]),
      visited: options?.visitedByQuestionId ? Boolean(options.visitedByQuestionId[q.id]) : true,
      marks_awarded: evalRes.marksAwarded,
      is_correct: evalRes.isCorrect,
      is_partial: evalRes.isPartial,
      question_code: q.code,
      subject_id: q.subject_id,
      chapter_id: q.chapter_id,
      topic_id: q.topic_id,
      difficulty: q.difficulty,
      correct_answer_snapshot: q.correct_answer,
      source_label_snapshot: sourceLabel,
      book_name_snapshot: bookName || undefined,
      is_pyq_snapshot: isPyq,
    };
  });

  const accuracy = attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 100) : 0;

  return {
    totalScore: Math.round(totalScore * 100) / 100,
    maxScore: Math.round(maxScore * 100) / 100,
    attemptedCount,
    correctCount,
    partialCount,
    incorrectCount,
    unattemptedCount,
    accuracy,
    responses,
  };
}

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationHuman(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
