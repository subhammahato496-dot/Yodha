import type {
  DifficultyLevel,
  QuestionType,
} from '../../types/qforge';
import type {
  UploadedBookDocumentRecord,
  VerificationQualityChecks,
  VerificationQueueItem,
  VerificationWorkflowStatus,
} from '../../types/qie';

export interface DocumentVerificationSummary {
  documentId: string;
  effectiveStatus: VerificationWorkflowStatus;
  totalItems: number;
  verifiedCount: number;
  needsReviewCount: number;
  aiClassifiedCount: number;
  extractedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  ocrUncertainCount: number;
  pyqCount: number;
  verifiedPct: number;
}

export interface VerificationFilterCriteria {
  documentId: string; // 'all' or specific UploadedBookDocumentRecord.id
  status: 'all' | VerificationWorkflowStatus;
  ocrOnly: boolean;
  query: string;
}

export interface VerificationAuditDraft {
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic: string;
  difficulty: DifficultyLevel;
  question_type: QuestionType;
  conceptTagsText: string;
  book_title: string;
  book_chapter: string;
  exercise: string;
  question_number: string;
  is_pyq: boolean;
  pyq_exam: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad' | 'Practice Set';
  pyq_year: string;
  pyq_session: string;
  pyq_shift: string;
  pyq_paper: string;
  answer: string;
  statement: string;
  ocr_audited: boolean;
  status: VerificationWorkflowStatus;
  review_note: string;
}

/**
 * Derives an uploaded document's live verification workflow status from its
 * underlying extracted items (while falling back to document processing_status
 * when no items are queued yet).
 */
export function deriveDocumentVerificationSummary(
  doc: UploadedBookDocumentRecord,
  allItems: VerificationQueueItem[]
): DocumentVerificationSummary {
  const docItems = allItems.filter((item) => item.document_id === doc.id);
  const totalItems = docItems.length;

  let verifiedCount = 0;
  let needsReviewCount = 0;
  let aiClassifiedCount = 0;
  let extractedCount = 0;
  let duplicateCount = 0;
  let rejectedCount = 0;
  let ocrUncertainCount = 0;
  let pyqCount = 0;

  for (const item of docItems) {
    if (item.status === 'Verified') verifiedCount += 1;
    else if (item.status === 'Needs Review') needsReviewCount += 1;
    else if (item.status === 'AI Classified') aiClassifiedCount += 1;
    else if (item.status === 'Extracted') extractedCount += 1;
    else if (item.status === 'Duplicate') duplicateCount += 1;
    else if (item.status === 'Rejected') rejectedCount += 1;

    if (item.ocr_uncertain || item.quality_checks.ocr_accuracy !== 'pass') {
      ocrUncertainCount += 1;
    }
    if (item.is_pyq) pyqCount += 1;
  }

  let effectiveStatus: VerificationWorkflowStatus = 'Uploaded';
  if (totalItems === 0) {
    if (doc.processing_status === 'Processing') effectiveStatus = 'Processing';
    else if (doc.processing_status === 'Extracted') effectiveStatus = 'Extracted';
    else if (doc.processing_status === 'Needs Review' || doc.processing_status === 'Failed') {
      effectiveStatus = 'Needs Review';
    } else if (doc.processing_status === 'Completed') effectiveStatus = 'Extracted';
    else effectiveStatus = 'Uploaded';
  } else if (needsReviewCount > 0 || ocrUncertainCount > 0) {
    effectiveStatus = 'Needs Review';
  } else if (aiClassifiedCount > 0) {
    effectiveStatus = 'AI Classified';
  } else if (extractedCount > 0) {
    effectiveStatus = 'Extracted';
  } else if (verifiedCount > 0 && verifiedCount + duplicateCount + rejectedCount === totalItems) {
    effectiveStatus = 'Verified';
  } else if (duplicateCount === totalItems) {
    effectiveStatus = 'Duplicate';
  } else if (rejectedCount === totalItems) {
    effectiveStatus = 'Rejected';
  } else {
    effectiveStatus = 'Extracted';
  }

  const actionableTotal = Math.max(0, totalItems - duplicateCount - rejectedCount);
  const verifiedPct =
    actionableTotal > 0
      ? Math.round((verifiedCount / actionableTotal) * 100)
      : totalItems > 0 && verifiedCount > 0
        ? 100
        : 0;

  return {
    documentId: doc.id,
    effectiveStatus,
    totalItems,
    verifiedCount,
    needsReviewCount,
    aiClassifiedCount,
    extractedCount,
    duplicateCount,
    rejectedCount,
    ocrUncertainCount,
    pyqCount,
    verifiedPct,
  };
}

/**
 * Pure filtering for the Verification Centre queue across document, workflow status,
 * OCR-uncertainty flag, and text query.
 */
export function filterVerificationItems(
  items: VerificationQueueItem[],
  criteria: VerificationFilterCriteria
): VerificationQueueItem[] {
  const q = criteria.query.trim().toLowerCase();
  return items.filter((item) => {
    if (criteria.documentId !== 'all' && item.document_id !== criteria.documentId) {
      return false;
    }
    if (criteria.status !== 'all' && item.status !== criteria.status) {
      return false;
    }
    if (
      criteria.ocrOnly &&
      !item.ocr_uncertain &&
      item.quality_checks.ocr_accuracy === 'pass'
    ) {
      return false;
    }
    if (q) {
      const haystack = [
        item.statement,
        item.subject,
        item.chapter,
        item.topic,
        item.subtopic,
        item.book_title,
        item.book_chapter,
        item.exercise,
        item.document_name,
        item.pyq_exam,
        item.pyq_year ? String(item.pyq_year) : '',
        item.pyq_session,
        item.pyq_paper,
        ...item.concept_tags,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function createAuditDraftFromItem(item: VerificationQueueItem): VerificationAuditDraft {
  return {
    subject: item.subject,
    chapter: item.chapter,
    topic: item.topic,
    subtopic: item.subtopic ?? '',
    difficulty: item.difficulty,
    question_type: item.question_type,
    conceptTagsText: item.concept_tags.join(', '),
    book_title: item.book_title ?? '',
    book_chapter: item.book_chapter ?? '',
    exercise: item.exercise ?? '',
    question_number: item.question_number ?? '',
    is_pyq: item.is_pyq,
    pyq_exam: item.is_pyq && item.pyq_exam ? item.pyq_exam : 'Practice Set',
    pyq_year: item.pyq_year ? String(item.pyq_year) : '',
    pyq_session: item.pyq_session ?? '',
    pyq_shift: item.pyq_shift ?? '',
    pyq_paper: item.pyq_paper ?? '',
    answer: item.answer ?? '',
    statement: item.statement,
    ocr_audited: !item.ocr_uncertain && item.quality_checks.ocr_accuracy === 'pass',
    status: item.status,
    review_note: '',
  };
}

/**
 * Converts a user's manual OCR & academic metadata edit into a clean patch,
 * recalculated quality checks, and an explicit field-level diff summary for
 * the immutable verification audit trail.
 */
export function buildMetadataCorrectionPatch(
  item: VerificationQueueItem,
  draft: VerificationAuditDraft
): {
  patch: Partial<VerificationQueueItem>;
  changedFields: string[];
  summary: string;
} {
  const conceptTags = draft.conceptTagsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const nextStatement = draft.statement.trim() || item.statement;
  const nextChapter = draft.chapter.trim() || item.chapter;
  const nextTopic = draft.topic.trim() || item.topic;
  const nextSubtopic = draft.subtopic.trim() || item.subtopic;
  const isPyq = draft.pyq_exam !== 'Practice Set';
  const rawYear = draft.pyq_year.trim();
  const parsedYear = rawYear ? Number(rawYear) : null;
  const validYear =
    isPyq && parsedYear !== null && Number.isInteger(parsedYear) && parsedYear >= 1970 && parsedYear <= 2100
      ? parsedYear
      : null;

  const nextConcepts = conceptTags.length > 0 ? conceptTags : item.concept_tags;
  const nextBookTitle = draft.book_title.trim() || undefined;
  const nextBookChapter = draft.book_chapter.trim() || undefined;
  const nextExercise = draft.exercise.trim() || undefined;
  const nextQuestionNumber = draft.question_number.trim() || undefined;
  const nextPyqSession = isPyq ? draft.pyq_session.trim() || undefined : undefined;
  const nextPyqShift = isPyq ? draft.pyq_shift.trim() || undefined : undefined;
  const nextPyqPaper = isPyq ? draft.pyq_paper.trim() || undefined : undefined;
  const nextAnswer = draft.answer.trim() || undefined;

  const changedFields: string[] = [];
  if (nextStatement !== item.statement) changedFields.push('OCR Statement');
  if (draft.subject !== item.subject) changedFields.push(`Subject (${item.subject} → ${draft.subject})`);
  if (nextChapter !== item.chapter) changedFields.push(`Chapter (${nextChapter})`);
  if (nextTopic !== item.topic) changedFields.push(`Topic (${nextTopic})`);
  if (nextSubtopic !== item.subtopic) changedFields.push('Subtopic');
  if (draft.difficulty !== item.difficulty) changedFields.push(`Difficulty (${draft.difficulty})`);
  if (draft.question_type !== item.question_type) changedFields.push(`Type (${draft.question_type})`);
  if (nextConcepts.join('|') !== item.concept_tags.join('|')) {
    changedFields.push(`Concepts (${nextConcepts.length})`);
  }
  if (nextBookTitle !== item.book_title || nextBookChapter !== item.book_chapter || nextExercise !== item.exercise) {
    changedFields.push('Book Hierarchy');
  }
  if (nextQuestionNumber !== item.question_number) changedFields.push(`Q#${nextQuestionNumber ?? '—'}`);
  if (
    isPyq !== item.is_pyq ||
    (isPyq ? draft.pyq_exam : undefined) !== item.pyq_exam ||
    validYear !== (item.pyq_year ?? null) ||
    nextPyqSession !== item.pyq_session ||
    nextPyqPaper !== item.pyq_paper
  ) {
    changedFields.push(isPyq ? `PYQ Metadata (${draft.pyq_exam}${validYear ? ` ${validYear}` : ''})` : 'Marked Non-PYQ');
  }
  if (nextAnswer !== item.answer) changedFields.push('Answer Key');
  if (draft.ocr_audited && item.ocr_uncertain) changedFields.push('OCR Marked Audited');
  if (draft.status !== item.status) changedFields.push(`Status (${item.status} → ${draft.status})`);

  const hasUnbalancedLatex = (nextStatement.match(/\$/g)?.length ?? 0) % 2 !== 0;
  const nextNotes = item.quality_checks.notes.filter(
    (n) =>
      !(draft.ocr_audited && /OCR|scanned image/i.test(n)) &&
      !(!hasUnbalancedLatex && /Unbalanced LaTeX/i.test(n))
  );
  if (hasUnbalancedLatex && !nextNotes.some((n) => /Unbalanced LaTeX/i.test(n))) {
    nextNotes.push('Unbalanced LaTeX $ delimiter — verify mathematical notation.');
  }

  const nextQualityChecks: VerificationQualityChecks = {
    ...item.quality_checks,
    ocr_accuracy: draft.ocr_audited ? 'pass' : 'needs_review',
    math_notation: hasUnbalancedLatex ? 'warning' : 'pass',
    subject_classification: 'pass',
    chapter_classification: nextChapter.includes('Needs Review') ? 'needs_review' : 'pass',
    source_metadata: nextBookTitle ? 'pass' : item.quality_checks.source_metadata,
    pyq_metadata: isPyq ? (validYear ? 'detected' : 'needs_review') : 'not_pyq',
    notes: nextNotes,
  };

  const patch: Partial<VerificationQueueItem> = {
    subject: draft.subject,
    chapter: nextChapter,
    topic: nextTopic,
    subtopic: nextSubtopic,
    difficulty: draft.difficulty,
    question_type: draft.question_type,
    concept_tags: nextConcepts,
    book_title: nextBookTitle,
    book_chapter: nextBookChapter,
    exercise: nextExercise,
    question_number: nextQuestionNumber,
    is_pyq: isPyq,
    pyq_exam: isPyq ? (draft.pyq_exam as 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad') : undefined,
    pyq_year: validYear,
    pyq_session: nextPyqSession,
    pyq_shift: nextPyqShift,
    pyq_paper: nextPyqPaper,
    answer: nextAnswer,
    statement: nextStatement,
    ocr_uncertain: !draft.ocr_audited,
    quality_checks: nextQualityChecks,
    status: draft.status,
  };

  const autoSummary =
    changedFields.length > 0
      ? `Audited fields: ${changedFields.join(', ')}`
      : `Reviewed ${draft.subject} / ${nextChapter} (${draft.status})`;
  const summary = draft.review_note.trim()
    ? `${draft.review_note.trim()} · ${autoSummary}`
    : autoSummary;

  return { patch, changedFields, summary };
}
