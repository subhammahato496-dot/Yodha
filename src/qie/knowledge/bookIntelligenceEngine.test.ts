import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVerificationEdit,
  classifyAcademicText,
  computeLocalSemanticEmbedding,
  cosineSimilarity,
  detectBookHierarchy,
  detectPyqMetadata,
  extractAcademicItemsFromDocument,
} from './bookIntelligenceEngine';
import { chunkResourceText, retrieveKnowledgeForQuery } from './knowledgeRetrieval';
import { buildInitialKnowledgeConcepts } from './jeeKnowledgeSeed';
import type { DocumentPageRecord, KnowledgeResourceDocument } from '../../types/qie';

test('Local semantic embeddings give high cosine similarity for related JEE Physics queries vs unrelated Chemistry', () => {
  const v1 = computeLocalSemanticEmbedding(
    'A solid sphere rolls without slipping down a rough incline of angle theta; find torque and angular acceleration.'
  );
  const v2 = computeLocalSemanticEmbedding(
    'Pure rolling rigid body rotational dynamics moment of inertia on an inclined plane'
  );
  const v3 = computeLocalSemanticEmbedding(
    'Calculate the pH of an aqueous buffer solution using Henderson-Hasselbalch ionic equilibrium'
  );

  assert.equal(v1.length, 64);
  const simRelated = cosineSimilarity(v1, v2);
  const simUnrelated = cosineSimilarity(v1, v3);
  assert.ok(simRelated > simUnrelated + 0.15, `Expected ${simRelated} >> ${simUnrelated}`);
});

test('Book hierarchy detection preserves original chapter & exercise numbering and flags uncertain fields without inventing data', () => {
  const rawText =
    'Concepts of Physics\nVolume 1\nH.C. Verma\nChapter 10: Rotational Mechanics\nExercise 10.2\nQ1. A uniform rod of mass M and length L rotates about a smooth pivot.';
  const hierarchy = detectBookHierarchy('HC_Verma_Vol1_Ch10.pdf', rawText);
  assert.equal(hierarchy.book_title, 'Concepts of Physics');
  assert.equal(hierarchy.author, 'H.C. Verma');
  assert.equal(hierarchy.volume, 'Volume 1');
  assert.equal(hierarchy.subject, 'Physics');
  assert.ok(hierarchy.chapter?.includes('10'));
  assert.ok(hierarchy.exercise?.includes('10.2'));

  // Document without explicit chapters or exercises should NOT fabricate numbering
  const sparseHierarchy = detectBookHierarchy(
    'notes.txt',
    'Random personal note on friction and normal reaction force.'
  );
  assert.equal(sparseHierarchy.chapter, undefined);
  assert.equal(sparseHierarchy.exercise, undefined);
  assert.ok(sparseHierarchy.needs_review_fields.length > 0);
});

test('Multi-concept tagging detects multiple interacting JEE concepts on one problem', () => {
  const cls = classifyAcademicText(
    'A uniform solid cylinder of mass m rolls without slipping down a rough inclined plane and compresses a spring of stiffness k at the bottom. Use conservation of mechanical energy and work-energy theorem with rotational kinetic energy.'
  );
  assert.equal(cls.subject, 'Physics');
  assert.ok(cls.concept_tags.length >= 2, `Expected >=2 concept tags, got ${cls.concept_tags.join(', ')}`);
  assert.ok(cls.confidence_estimate >= 40 && cls.confidence_estimate <= 99);
});

test('PYQ metadata detector extracts explicit JEE Main/Advanced tags and never fabricates missing years', () => {
  const jeeMain = detectPyqMetadata(
    'Q14. [JEE Main 2024, Jan 27 Shift 1] A particle executes SHM with amplitude A. Find velocity at x = A/2.'
  );
  assert.equal(jeeMain.is_pyq, true);
  assert.equal(jeeMain.pyq_exam, 'JEE Main');
  assert.equal(jeeMain.pyq_year, 2024);
  assert.ok(jeeMain.pyq_session?.includes('Jan 27'));
  assert.equal(jeeMain.pyq_shift, 'Shift 1');

  const jeeAdv = detectPyqMetadata(
    '(JEE Advanced 2022 Paper 2) Consider a thin convex lens placed in air with refractive index 1.5.'
  );
  assert.equal(jeeAdv.is_pyq, true);
  assert.equal(jeeAdv.pyq_exam, 'JEE Advanced');
  assert.equal(jeeAdv.pyq_year, 2022);
  assert.equal(jeeAdv.pyq_paper, 'Paper 2');

  const nonPyq = detectPyqMetadata(
    'A block slides down a smooth frictionless wedge of angle 30 degrees. Find acceleration.'
  );
  assert.equal(nonPyq.is_pyq, false);
  assert.equal(nonPyq.pyq_year, undefined);
});

test('Document extractor detects duplicates without auto-merging and records immutable verification audit trail', () => {
  const pageText = [
    'Chapter 10: Rotational Mechanics',
    'Exercise 10.1',
    'Q1. A solid sphere of mass 2 kg rolls without slipping on a rough horizontal surface with velocity 4 m/s. Find its total kinetic energy.\nAns: 22.4 J',
    'Q2. A solid sphere of mass 2 kg rolls without slipping on a rough horizontal surface with velocity 4 m/s. Find its total kinetic energy.\nAns: 22.4 J',
  ].join('\n');

  const pages: DocumentPageRecord[] = [
    {
      page_number: 1,
      text: pageText,
      char_count: pageText.length,
      is_scanned_candidate: false,
    },
  ];
  const hierarchy = detectBookHierarchy('HC_Verma_Ch10.txt', pageText);
  const items = extractAcademicItemsFromDocument({
    documentId: 'doc_test_1',
    documentName: 'HC_Verma_Ch10.txt',
    pages,
    hierarchy,
    existingQuestions: [],
  });

  assert.equal(items.length, 2);
  assert.equal(items[0].status === 'AI Classified' || items[0].status === 'Needs Review', true);
  // Second item must be flagged Duplicate rather than silently dropped/merged
  assert.equal(items[1].status, 'Duplicate');
  assert.equal(items[1].quality_checks.duplicate_status, 'exact_duplicate');

  // Manual edit appends immutable audit trail entry
  const initialAuditLen = items[0].audit_history.length;
  const edited = applyVerificationEdit(
    items[0],
    {
      status: 'Verified',
      concept_tags: ['Pure Rolling', 'Rotational Kinetic Energy'],
      answer: '22.4 J',
    },
    'Manual Verification',
    'Verified against H.C. Verma Vol. 1 answer key'
  );
  assert.equal(edited.status, 'Verified');
  assert.equal(edited.audit_history.length, initialAuditLen + 1);
  assert.equal(edited.audit_history[0].action, 'Manual Verification');
  assert.equal(edited.audit_history[0].changes_summary, 'Verified against H.C. Verma Vol. 1 answer key');
});

test('Hybrid & Semantic retrieval finds relevant chunks using local semantic vectors', () => {
  const concepts = buildInitialKnowledgeConcepts();
  const chunks = chunkResourceText(
    '[Page 42] # Rotational Motion Notes\nWhen a solid cylinder rolls without slipping down an inclined plane, static friction provides torque without dissipating mechanical energy.',
    'Personal Mechanics Notes'
  );
  assert.ok(chunks[0].semantic_vector && chunks[0].semantic_vector.length === 64);

  const resource: KnowledgeResourceDocument = {
    id: 'res_sem_1',
    title: 'Personal Mechanics Notes',
    subject: 'Physics',
    source_priority: 3,
    source_type: 'reference_book',
    author_or_publisher: 'User',
    raw_content: chunks[0].text,
    chunks,
    linked_concept_ids: [],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const semanticBundle = retrieveKnowledgeForQuery(
    'rigid body rolling torque inclined plane',
    concepts,
    [resource],
    'Physics',
    4,
    'semantic'
  );
  assert.ok(semanticBundle.resources.length >= 1);
  assert.ok((semanticBundle.resources[0].semanticScore ?? 0) > 0.2);
});
