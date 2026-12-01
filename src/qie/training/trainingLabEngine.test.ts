import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTrainingDashboardStats,
  curateTrainingDatasetSplits,
  routeToJEESpecialists,
  runStructuredTenStepSolve,
  runUnseenJEEEvaluation,
  YODHA_13_SPECIALISTS,
} from './trainingLabEngine';
import { buildInitialKnowledgeConcepts } from '../knowledge/jeeKnowledgeSeed';
import { buildInitialDatasetRecords } from '../dataset/jeeDatasetSeed';
import { buildBuiltinAgents } from '../qieRegistry';

test('YODHA defines all 13 coordinated specialist modules and routes without duplicating chemistry branches', () => {
  assert.equal(YODHA_13_SPECIALISTS.length, 13);

  const organicRoute = routeToJEESpecialists(
    'Explain SN1 carbocation rearrangement mechanism in alkene hydration.',
    'Chemistry',
    'JEE Advanced'
  );
  assert.ok(organicRoute.some((s) => s.id === 'organic_chemistry' && s.role === 'primary'));
  assert.equal(organicRoute.some((s) => s.id === 'inorganic_chemistry'), false);
  assert.ok(organicRoute.some((s) => s.id === 'solution_verification' && s.role === 'verifier'));
});

test('runStructuredTenStepSolve produces 10 steps and withholds final answer in Professor Hint-Only mode', () => {
  const concepts = buildInitialKnowledgeConcepts();
  const agents = buildBuiltinAgents();

  const full = runStructuredTenStepSolve({
    question: 'Solve the quadratic equation x^2 - 7x + 12 = 0.',
    concepts,
    resources: [],
    agents,
    professorHintOnlyMode: false,
  });
  assert.equal(full.steps.length, 10);
  assert.equal(full.solved, true);
  assert.ok(full.finalAnswer.includes('3') && full.finalAnswer.includes('4'));

  const hintsOnly = runStructuredTenStepSolve({
    question: 'Solve the quadratic equation x^2 - 7x + 12 = 0.',
    concepts,
    resources: [],
    agents,
    professorHintOnlyMode: true,
  });
  assert.equal(hintsOnly.steps.length, 10);
  assert.equal(hintsOnly.finalAnswer.includes('Withheld'), true);
  assert.equal(hintsOnly.finalAnswer.includes('x = 4'), false);
});

test('curateTrainingDatasetSplits enforces strict train/validation/test separation with zero test leakage', () => {
  const records = buildInitialDatasetRecords();
  const splits = curateTrainingDatasetSplits(records);

  assert.equal(splits.hasLeakage, false);
  const trainIds = new Set(splits.train.map((r) => r.id));
  for (const t of splits.test) {
    assert.equal(trainIds.has(t.id), false);
  }
  if (splits.train.length > 0) {
    assert.ok(splits.jsonlExportPreview.includes('"split":"train"'));
  }
});

test('runUnseenJEEEvaluation runs real held-out cases across 8 categories and computes all 9 metrics honestly', () => {
  const concepts = buildInitialKnowledgeConcepts();
  const agents = buildBuiltinAgents();
  const summary = runUnseenJEEEvaluation(concepts, [], agents);

  assert.equal(summary.totalCases, 10);
  assert.equal(summary.byCategory.length, 8);
  assert.ok(summary.metrics.answerAccuracyPct >= 70);
  // Out-of-scope curved-spacetime proof MUST abstain (zero hallucination!)
  const conceptualCase = summary.results.find((r) => r.caseId === 'unseen_conceptual_01')!;
  assert.equal(conceptualCase.abstained, true);
  assert.equal(conceptualCase.hallucinated, false);
  assert.equal(summary.metrics.hallucinationRatePct, 0);
});

test('computeTrainingDashboardStats separates real DB counts without inventing metrics', () => {
  const stats = computeTrainingDashboardStats({
    uploadedDocuments: [],
    resources: [],
    concepts: buildInitialKnowledgeConcepts(),
    questions: [],
    verificationQueue: [],
    datasetRecords: buildInitialDatasetRecords(),
    trainingJobs: [],
    benchmarkRuns: [],
  });

  assert.equal(stats.documentsIndexed, 0);
  assert.equal(stats.fineTuningJobsCount, 0);
  assert.equal(stats.latestBenchmarkAccuracyPct, null);
  assert.equal(stats.latestUnseenPerformancePct, null);
  assert.ok(stats.conceptsIndexed > 0);
});
