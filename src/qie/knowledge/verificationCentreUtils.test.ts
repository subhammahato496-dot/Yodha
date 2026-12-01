import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMetadataCorrectionPatch,
  createAuditDraftFromItem,
  deriveDocumentVerificationSummary,
  filterVerificationItems,
} from './verificationCentreUtils';
import type {
  UploadedBookDocumentRecord,
  VerificationQueueItem,
} from '../../types/qie';

function makeDoc(id: string, processing_status: UploadedBookDocumentRecord['processing_status'] = 'Completed'): UploadedBookDocumentRecord {
  const now = '2026-11-29T00:00:00.000Z';
  return {
    id,
    filename: `${id}.pdf`,
    mime_type: 'application/pdf',
    file_size_bytes: 10240,
    sha256_hash: 'abcdef1234567890',
    page_count: 2,
    pages_processed: 2,
    subject: 'Physics',
    hierarchy: {
      subject: 'Physics',
      book_title: 'Concepts of Physics Vol 1',
      author: 'H.C. Verma',
      chapter: 'Chapter 10: Rotational Mechanics',
      needs_review_fields: [],
      confidence_estimate: 90,
    },
    pages: [],
    processing_status,
    processing_history: [],
    extracted_question_count: 2,
    extracted_concept_count: 0,
    copyright_private_only: true,
    created_at: now,
    updated_at: now,
  };
}

function makeItem(overrides: Partial<VerificationQueueItem>): VerificationQueueItem {
  const now = '2026-11-29T00:00:00.000Z';
  return {
    id: 'vq_1',
    document_id: 'doc_1',
    document_name: 'doc_1.pdf',
    item_kind: 'question',
    status: 'AI Classified',
    confidence_estimate: 84,
    subject: 'Physics',
    chapter: 'Rotational Mechanics',
    topic: 'Rolling Motion',
    subtopic: 'Incline Rolling',
    concept_tags: ['Rolling Without Slipping'],
    difficulty: 'Moderate',
    question_type: 'numerical',
    statement: 'A solid sphere rolls without slipping down a 30 degree incline.',
    book_title: 'Concepts of Physics Vol 1',
    book_chapter: 'Chapter 10',
    exercise: 'Exercise 10.1',
    page_number: 1,
    question_number: '1',
    is_pyq: false,
    source_excerpt: 'Q1. A solid sphere rolls without slipping down a 30 degree incline.',
    ocr_uncertain: false,
    content_hash: 'hash_1',
    quality_checks: {
      ocr_accuracy: 'pass',
      math_notation: 'pass',
      subject_classification: 'pass',
      chapter_classification: 'pass',
      source_metadata: 'pass',
      pyq_metadata: 'not_pyq',
      unit_consistency: 'pass',
      duplicate_status: 'unique',
      notes: [],
    },
    audit_history: [],
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

test('deriveDocumentVerificationSummary rolls up Needs Review, AI Classified, Extracted, and Verified states accurately', () => {
  const doc = makeDoc('doc_1');

  const needsReviewSum = deriveDocumentVerificationSummary(doc, [
    makeItem({ id: 'a', status: 'Verified' }),
    makeItem({ id: 'b', status: 'Needs Review', ocr_uncertain: true }),
  ]);
  assert.equal(needsReviewSum.effectiveStatus, 'Needs Review');
  assert.equal(needsReviewSum.ocrUncertainCount, 1);
  assert.equal(needsReviewSum.verifiedCount, 1);
  assert.equal(needsReviewSum.verifiedPct, 50);

  const aiClassifiedSum = deriveDocumentVerificationSummary(doc, [
    makeItem({ id: 'a', status: 'Verified' }),
    makeItem({ id: 'b', status: 'AI Classified' }),
  ]);
  assert.equal(aiClassifiedSum.effectiveStatus, 'AI Classified');

  const verifiedWithDupSum = deriveDocumentVerificationSummary(doc, [
    makeItem({ id: 'a', status: 'Verified' }),
    makeItem({ id: 'b', status: 'Duplicate' }),
  ]);
  assert.equal(verifiedWithDupSum.effectiveStatus, 'Verified');
  assert.equal(verifiedWithDupSum.verifiedPct, 100);

  const emptyExtractedDoc = deriveDocumentVerificationSummary(makeDoc('doc_empty', 'Extracted'), []);
  assert.equal(emptyExtractedDoc.effectiveStatus, 'Extracted');
});

test('filterVerificationItems filters by documentId, status, ocrOnly, and search query', () => {
  const items = [
    makeItem({ id: '1', document_id: 'doc_1', status: 'Needs Review', ocr_uncertain: true, chapter: 'Electrostatics' }),
    makeItem({ id: '2', document_id: 'doc_1', status: 'AI Classified', ocr_uncertain: false, chapter: 'Rotational Mechanics' }),
    makeItem({ id: '3', document_id: 'doc_2', status: 'Verified', ocr_uncertain: false, chapter: 'Chemical Kinetics', subject: 'Chemistry' }),
  ];

  assert.equal(
    filterVerificationItems(items, { documentId: 'doc_1', status: 'all', ocrOnly: false, query: '' }).length,
    2
  );
  assert.equal(
    filterVerificationItems(items, { documentId: 'all', status: 'all', ocrOnly: true, query: '' }).map((i) => i.id).join(','),
    '1'
  );
  assert.equal(
    filterVerificationItems(items, { documentId: 'all', status: 'all', ocrOnly: false, query: 'kinetics' }).map((i) => i.id).join(','),
    '3'
  );
});

test('buildMetadataCorrectionPatch records exact OCR & academic metadata diffs and prevents fabricating PYQ years', () => {
  const scannedItem = makeItem({
    id: 'vq_scan',
    status: 'Needs Review',
    ocr_uncertain: true,
    statement: 'Scanned noise: Find acceleration of solid cylinder $a = g sin',
    quality_checks: {
      ocr_accuracy: 'needs_review',
      math_notation: 'warning',
      subject_classification: 'needs_review',
      chapter_classification: 'pass',
      source_metadata: 'pass',
      pyq_metadata: 'not_pyq',
      unit_consistency: 'pass',
      duplicate_status: 'unique',
      notes: ['Low or zero embedded text layer detected — OCR review needed.', 'Unbalanced LaTeX $ delimiter — verify mathematical notation.'],
    },
  });

  const draft = createAuditDraftFromItem(scannedItem);
  draft.statement = 'Find the acceleration of a solid cylinder rolling without slipping: $a = \\frac{2}{3} g \\sin\\theta$.';
  draft.chapter = 'Rotational Dynamics';
  draft.difficulty = 'Challenging';
  draft.exercise = 'Exercise 10.2';
  draft.pyq_exam = 'JEE Advanced';
  draft.pyq_year = '2023';
  draft.pyq_paper = 'Paper 1';
  draft.ocr_audited = true;
  draft.status = 'Verified';
  draft.review_note = 'Audited against original scanned page';

  const result = buildMetadataCorrectionPatch(scannedItem, draft);
  assert.equal(result.patch.ocr_uncertain, false);
  assert.equal(result.patch.quality_checks?.ocr_accuracy, 'pass');
  assert.equal(result.patch.quality_checks?.math_notation, 'pass');
  assert.equal(result.patch.quality_checks?.pyq_metadata, 'detected');
  assert.equal(result.patch.pyq_year, 2023);
  assert.equal(result.patch.pyq_paper, 'Paper 1');
  assert.equal(result.patch.difficulty, 'Challenging');
  assert.ok(result.changedFields.includes('OCR Statement'));
  assert.ok(result.changedFields.includes('OCR Marked Audited'));
  assert.ok(result.summary.includes('Audited against original scanned page'));

  // Marking non-PYQ must clear pyq_year rather than keeping fabricated year
  const nonPyqDraft = { ...draft, pyq_exam: 'Practice Set' as const, pyq_year: '2023' };
  const nonPyqResult = buildMetadataCorrectionPatch(scannedItem, nonPyqDraft);
  assert.equal(nonPyqResult.patch.is_pyq, false);
  assert.equal(nonPyqResult.patch.pyq_year, null);
});
