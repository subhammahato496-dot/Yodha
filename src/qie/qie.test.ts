import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attemptOfflineMathSolve,
  solveQuadratic,
  computeSymbolicDerivative,
  computeDefiniteIntegral,
  computeBilateralLimit,
  analyzeMatrix,
  computeVectorOps,
} from './toolkit/mathToolkit';
import { attemptOfflinePhysicsSolve } from './solvers/physicsEngine';
import { attemptOfflineChemistrySolve, balanceChemicalEquation, computeMolarMass } from './solvers/chemistryEngine';
import { buildInitialKnowledgeConcepts } from './knowledge/jeeKnowledgeSeed';
import { chunkResourceText, retrieveKnowledgeForQuery } from './knowledge/knowledgeRetrieval';
import {
  analyzeQuestionWithQIE,
  answerProfessorFollowUp,
  executeSandboxedTool,
  generateOfflineVariations,
} from './qieOrchestrator';
import { runQIEBenchmarkSuite } from './benchmarkSuite';
import { buildBuiltinAgents, QIE_COMPONENTS } from './qieRegistry';

const CONCEPTS = buildInitialKnowledgeConcepts();
const AGENTS = buildBuiltinAgents();

test('QIE registry exposes all 20 independent components', () => {
  assert.equal(QIE_COMPONENTS.length, 20);
  const indices = QIE_COMPONENTS.map((c) => c.index);
  assert.deepEqual(indices, Array.from({ length: 20 }, (_, i) => i + 1));
});

test('Math computation toolkit solves quadratic, derivative, integral, limit, matrix & vectors with verification', () => {
  const quad = solveQuadratic(1, -5, 6);
  assert.equal(quad.solved, true);
  assert.equal(quad.verified, true);
  assert.equal(quad.numeric_value, 3);

  const deriv = computeSymbolicDerivative('x^3 + 2*x', 'x', 2);
  assert.equal(deriv.solved, true);
  assert.equal(deriv.verified, true);
  assert.ok(Math.abs((deriv.numeric_value ?? 0) - 14) < 1e-4);

  const integ = computeDefiniteIntegral('3*x^2 + 2*x', 0, 2, 'x');
  assert.equal(integ.solved, true);
  assert.equal(integ.verified, true);
  assert.ok(Math.abs((integ.numeric_value ?? 0) - 12) < 1e-4);

  const lim = computeBilateralLimit('sin(x)/x', 0, 'x');
  assert.equal(lim.solved, true);
  assert.equal(lim.verified, true);
  assert.ok(Math.abs((lim.numeric_value ?? 0) - 1) < 1e-4);

  const mat = analyzeMatrix([
    [4, 2],
    [1, 3],
  ]);
  assert.equal(mat.solved, true);
  assert.equal(mat.verified, true);
  assert.equal(mat.numeric_value, 10);

  const vec = computeVectorOps([1, 2, 3], [4, -1, 2]);
  assert.equal(vec.solved, true);
  assert.equal(vec.verified, true);
  assert.equal(vec.numeric_value, 8);

  const amgm = attemptOfflineMathSolve('For positive reals with x*y*z = 8, find minimum value of x + y + z.');
  assert.ok(amgm && amgm.solved && amgm.verified);
  assert.equal(amgm.numeric_value, 6);
});

test('Physics engine solves rolling friction, projectile, photoelectric, Carnot & dimensions deterministically', () => {
  const roll = attemptOfflinePhysicsSolve(
    'A solid sphere rolls without slipping down an inclined plane at angle 45°. Find minimum friction coefficient mu.'
  );
  assert.ok(roll && roll.solved && roll.verified);
  assert.ok(Math.abs((roll.numeric_value ?? 0) - 2 / 7) < 1e-4);

  const proj = attemptOfflinePhysicsSolve(
    'A projectile is launched with velocity 20 m/s at angle 45° with g = 10. Find horizontal range.'
  );
  assert.ok(proj && proj.solved && proj.verified);
  assert.ok(Math.abs((proj.numeric_value ?? 0) - 40) < 1e-4);

  const photo = attemptOfflinePhysicsSolve(
    'Light of wavelength 310 nm hits metal with work function 2 eV. Find stopping potential.'
  );
  assert.ok(photo && photo.solved && photo.verified);
  assert.ok(Math.abs((photo.numeric_value ?? 0) - 2) < 1e-3);

  const carnot = attemptOfflinePhysicsSolve(
    'Find efficiency of a Carnot engine working between 600 K and 300 K.'
  );
  assert.ok(carnot && carnot.solved && carnot.verified);
  assert.equal(carnot.numeric_value, 50);
});

test('Chemistry engine balances redox reactions, computes IUPAC molar mass, exact pH, kinetics & Gibbs', () => {
  const bal = balanceChemicalEquation('KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2');
  assert.ok(bal && bal.solved && bal.verified);
  assert.equal(bal.answer, '2KMnO4 + 16HCl -> 2KCl + 2MnCl2 + 8H2O + 5Cl2');

  const h2so4 = computeMolarMass('H2SO4');
  assert.ok(h2so4);
  assert.ok(Math.abs(h2so4.molarMass - 98.072) < 0.1);

  const kin = attemptOfflineChemistrySolve(
    'Parallel first-order reaction has k1 = 0.04 and k2 = 0.06 (use 0.693). Find half-life.'
  );
  assert.ok(kin && kin.solved && kin.verified);
  assert.ok(Math.abs((kin.numeric_value ?? 0) - 6.93) < 0.01);

  const gibbs = attemptOfflineChemistrySolve(
    'Calculate Gibbs free energy delta G for enthalpy = -50 kJ, entropy = -100 J at temperature = 300 K.'
  );
  assert.ok(gibbs && gibbs.solved && gibbs.verified);
  assert.equal(gibbs.numeric_value, -20);
});

test('Knowledge retrieval chunks personal notes and honors priority weighting', () => {
  const chunks = chunkResourceText('# Rolling Motion\n\nFor a solid sphere beta = 2/5 and mu_min = (2/7) tan theta.\n\n## Friction Direction\n\nStatic friction acts up the incline during pure rolling descent.', 'HC Verma Notes');
  assert.equal(chunks.length, 2);

  const kb = retrieveKnowledgeForQuery('solid sphere rolling without slipping incline friction', CONCEPTS, [], 'Physics');
  assert.ok(kb.concepts.length > 0);
  assert.equal(kb.concepts[0].concept.chapter, 'Rotational Mechanics');
  assert.ok(kb.formulas.length > 0);
});

test('QIE Orchestrator enforces honest abstention on unseen proofs and handles interactive follow-ups & variations', () => {
  const solved = analyzeQuestionWithQIE('Solve x^2 - 5x + 6 = 0', { concepts: CONCEPTS, agents: AGENTS });
  assert.equal(solved.solution.solved, true);
  assert.equal(solved.confidence.band, 'High');
  assert.ok(solved.related_learning.graph_plot && solved.related_learning.graph_plot.points.length > 10);

  const followUp = answerProfessorFollowUp('Show shorter method', solved, CONCEPTS);
  assert.ok(followUp.includes('Method'));

  const variations = generateOfflineVariations(solved);
  assert.ok(variations.length >= 2);
  assert.ok(variations.every((v) => v.ai_generated_label === 'AI-Generated Variation (Not an Official PYQ)'));

  const abstained = analyzeQuestionWithQIE(
    'Prove that an arbitrary non-linear triple pendulum in a rotating relativistic frame bifurcates chaotically.',
    { concepts: CONCEPTS, agents: AGENTS }
  );
  assert.equal(abstained.solution.solved, false);
  assert.equal(abstained.confidence.band, 'Abstained');
  assert.ok(abstained.solution.abstention_explanation);
});

test('Sandboxed custom tool runner executes valid JS math tools and blocks DOM/network escape', () => {
  const good = executeSandboxedTool('return { sum: input.a + input.b, sq: math.sqrt(16) };', { a: 7, b: 5 });
  assert.equal(good.ok, true);
  assert.deepEqual(good.output, { sum: 12, sq: 4 });

  const blocked = executeSandboxedTool('return window.location.href;', {});
  assert.equal(blocked.ok, false);
  assert.ok(blocked.error?.includes('Sandbox blocked'));
});

test('QIE Benchmark Suite achieves 0% hallucination rate and verifies abstention guards', () => {
  const run = runQIEBenchmarkSuite(CONCEPTS, [], AGENTS);
  assert.equal(run.total_cases, 15);
  assert.equal(run.hallucination_rate_pct, 0);
  assert.ok(run.answer_accuracy_pct >= 90, `Expected >= 90% accuracy, got ${run.answer_accuracy_pct}%`);
  assert.equal(run.classification_accuracy_pct, 100);
});

test('Regression: single-newline heading chunking & subject-isolated retrieval for quadratic equations', () => {
  const chunks = chunkResourceText(
    '# Pure Rolling\nFor pure rolling on an incline, a = g sin(theta) / (1 + I/(mR^2)).',
    'HC Verma Notes'
  );
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].heading, 'Pure Rolling');
  assert.ok(chunks[0].text.includes('g sin(theta)'));

  const quad = analyzeQuestionWithQIE('Solve the quadratic equation x^2 - 5x + 6 = 0.', {
    concepts: CONCEPTS,
    agents: AGENTS,
  });
  assert.equal(quad.identification.subject, 'Mathematics');
  assert.ok(!quad.identification.given_items.includes('6 = 0'));
  assert.ok(
    quad.concept_explanation.formulas.every((f) => !f.name.toLowerCase().includes('nernst')),
    'Mathematics query must not leak Chemistry formulas'
  );
});

