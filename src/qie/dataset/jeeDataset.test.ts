import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JEE_SYLLABUS_HIERARCHY,
  buildInitialDatasetRecords,
  buildInitialTeachingExamples,
} from './jeeDatasetSeed';
import {
  analyzeDatasetPatterns,
  auditDatasetQuality,
  exportDatasetToJsonl,
  importDatasetFromJsonl,
} from './jeeDatasetEngine';
import {
  executeInIsolatedWorker,
  formatStudioCode,
  runToolTestCases,
} from '../sandboxWorker';
import { buildBuiltinAgents, buildBuiltinAITools } from '../qieRegistry';
import { chunkResourceText } from '../knowledge/knowledgeRetrieval';

test('Syllabus Hierarchy covers Physics, Chemistry & Mathematics with full 6-level taxonomy & exam tiers', () => {
  const subjects = new Set(JEE_SYLLABUS_HIERARCHY.map((n) => n.subject));
  assert.deepEqual(Array.from(subjects).sort(), ['Chemistry', 'Mathematics', 'Physics']);
  for (const node of JEE_SYLLABUS_HIERARCHY) {
    assert.ok(node.chapter && node.topic && node.subtopic && node.concept);
    assert.ok(node.prerequisites.length > 0);
    assert.ok(node.cross_topic_links.length > 0);
    assert.ok(node.exam_tiers.length > 0);
  }
});

test('AI Teaching Dataset provides all 10 JEE Professor stages across subjects', () => {
  const teaching = buildInitialTeachingExamples();
  assert.ok(teaching.length >= 3);
  for (const ex of teaching) {
    assert.ok(ex.beginner_explanation.length > 20);
    assert.ok(ex.prerequisite_diagnosis.length >= 2);
    assert.ok(ex.conceptual_explanation.length > 20);
    assert.ok(ex.guided_example.walkthrough.length >= 3);
    assert.equal(ex.graduated_hints.length, 3);
    assert.ok(ex.independent_practice_prompt.length > 20);
    assert.ok(ex.error_diagnosis_case.root_misconception.length > 10);
    assert.ok(ex.advanced_explanation.length > 20);
    assert.ok(ex.delayed_revision_prompt.length > 15);
    assert.ok(ex.mastery_evaluation_criteria.length >= 2);
  }
});

test('Part 5 Pattern Analyzer separates exact duplicates from same-concept and multi-concept variations', () => {
  const base = buildInitialDatasetRecords();
  const analysis = analyzeDatasetPatterns(base);

  // Two distinct rolling incline problems should NOT be classified as Exact duplicate
  assert.equal(analysis.countsByClass['Exact duplicate'], 0);
  assert.ok(
    analysis.countsByClass['Same concept, different structure'] +
      analysis.countsByClass['Multi-concept variation'] >=
      2,
    'Expected rolling mechanics & SHM records to surface concept/multi-concept relations'
  );

  // Adding a verbatim copy must be detected as Exact duplicate
  const withDup = [...base, { ...base[0], id: 'QF-DS-DUP-TEST' }];
  const dupAnalysis = analyzeDatasetPatterns(withDup);
  assert.equal(dupAnalysis.countsByClass['Exact duplicate'], 1);
});

test('Part 8 JSONL Export & Import round-trip preserves escaping and status filters', () => {
  const base = buildInitialDatasetRecords();
  const allJsonl = exportDatasetToJsonl(base, 'all');
  const lines = allJsonl.split('\n').filter(Boolean);
  assert.equal(lines.length, base.length);

  const imported = importDatasetFromJsonl(allJsonl);
  assert.equal(imported.errors.length, 0);
  assert.equal(imported.records.length, base.length);
  assert.equal(imported.records[0].id, base[0].id);

  const verifiedOnly = exportDatasetToJsonl(base, 'verified').split('\n').filter(Boolean);
  const aiOnly = exportDatasetToJsonl(base, 'ai_generated').split('\n').filter(Boolean);
  const pendingOnly = exportDatasetToJsonl(base, 'pending').split('\n').filter(Boolean);
  assert.ok(verifiedOnly.length >= 6);
  assert.equal(aiOnly.length, 1);
  assert.equal(pendingOnly.length, 1);
});

test('Part 9 Quality Control Auditor accurately separates Accepted, Pending, Duplicate & Rejected records', () => {
  const base = buildInitialDatasetRecords();
  const badRecord = {
    ...base[0],
    id: 'QF-BAD-001',
    question: 'Short?',
    final_answer: '',
    solution_steps: [],
  };
  const dupRecord = { ...base[0], id: 'QF-DUP-001' };

  const report = auditDatasetQuality([...base, badRecord, dupRecord]);
  assert.equal(report.total_records, base.length + 2);
  assert.equal(report.duplicate_count, 1);
  assert.equal(report.rejected_count, 1);
  assert.equal(report.pending_count, 1);
  assert.equal(report.accepted_count, base.length - 1);
  assert.equal(report.record_verdicts['QF-BAD-001'], 'Rejected');
  assert.equal(report.record_verdicts['QF-DUP-001'], 'Duplicate');
});

test('All 14 built-in JEE Specialist AI Modules & 5 built-in AI Tools pass automated test cases', async () => {
  const agents = buildBuiltinAgents();
  assert.equal(agents.length, 14);

  const tools = buildBuiltinAITools();
  assert.ok(tools.length >= 5);
  for (const tool of tools) {
    const results = await runToolTestCases(tool);
    assert.ok(results.length >= 1, `Tool ${tool.name} must have at least 1 test case`);
    for (const r of results) {
      assert.equal(r.passed, true, `Tool ${tool.name} test "${r.name}" failed: ${r.error ?? r.actual_preview}`);
    }
  }
});

test('Isolated sandbox handles TypeScript, blocks DOM/network, formats code, and honestly reports Python runtime', async () => {
  const tsRes = await executeInIsolatedWorker(
    'const x: number = Number(input.a) * 3; return { tripled: x };',
    { a: 7 },
    'typescript'
  );
  assert.equal(tsRes.ok, true);
  assert.deepEqual(tsRes.output, { tripled: 21 });

  const blocked = await executeInIsolatedWorker('return fetch("https://example.com");', {}, 'javascript');
  assert.equal(blocked.ok, false);
  assert.ok(blocked.error?.includes('blocked'));

  const py = await executeInIsolatedWorker('print(1 + 1)', {}, 'python');
  assert.equal(py.ok, false);
  assert.equal(py.runtime, 'not_executable_in_browser');

  const formatted = formatStudioCode('function f(x){\nreturn x+1;\n}', 'javascript');
  assert.ok(formatted.includes('  return x+1;'));
});

test('Page-aware RAG chunker records explicit document page citations', () => {
  const chunks = chunkResourceText(
    '[Page 14]\n# Pure Rolling\nFor a solid sphere, I = (2/5) m R^2.\n[Page 15]\nStatic friction provides torque without doing work.',
    'NCERT Physics Class 11'
  );
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].page_ref, 'Page 14');
  assert.equal(chunks[1].page_ref, 'Page 15');
});
