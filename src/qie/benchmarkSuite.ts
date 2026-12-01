import type {
  BenchmarkCaseResult,
  BenchmarkQuestionCase,
  BenchmarkRunRecord,
  KnowledgeConceptNode,
  KnowledgeResourceDocument,
  SpecialistAgentRecord,
} from '../types/qie';
import { analyzeQuestionWithQIE } from './qieOrchestrator';
import { QIE_ENGINE_VERSION } from './qieRegistry';

/**
 * Deterministic multi-tier JEE Main, JEE Advanced, Physics Olympiad & Abstention Trap Benchmark Suite.
 * Includes explicit abstention traps to verify QIE refuses to hallucinate answers on unsolved proofs!
 */
export const JEE_BENCHMARK_CASES: BenchmarkQuestionCase[] = [
  {
    id: 'bm_mat_quad',
    title: 'Quadratic Real Roots',
    subject: 'Mathematics',
    chapter: 'Algebra & Quadratic Equations',
    exam_level: 'JEE Main',
    question_type: 'numerical',
    difficulty: 'Foundation',
    statement: 'Solve the quadratic equation x^2 - 5x + 6 = 0.',
    expected_answer: 'x = 3, 2',
    expected_numeric: 3,
    tolerance: 0.01,
    expected_concept_keyword: 'quadratic',
  },
  {
    id: 'bm_mat_deriv',
    title: 'Symbolic Derivative at Point',
    subject: 'Mathematics',
    chapter: 'Applications of Derivatives',
    exam_level: 'JEE Main',
    question_type: 'numerical',
    difficulty: 'Foundation',
    statement: 'Differentiate x^3 + 2x at x = 2.',
    expected_answer: '14',
    expected_numeric: 14,
    tolerance: 0.01,
    expected_concept_keyword: 'derivative',
  },
  {
    id: 'bm_mat_integral',
    title: 'Definite Integral Quadrature',
    subject: 'Mathematics',
    chapter: 'Indefinite and Definite Integration',
    exam_level: 'JEE Main',
    question_type: 'numerical',
    difficulty: 'Moderate',
    statement: 'Integrate 3x^2 + 2x from 0 to 2.',
    expected_answer: '12',
    expected_numeric: 12,
    tolerance: 0.01,
    expected_concept_keyword: 'integral',
  },
  {
    id: 'bm_mat_limit',
    title: 'Trigonometric Bilateral Limit',
    subject: 'Mathematics',
    chapter: 'Limits, Continuity & Differentiability',
    exam_level: 'JEE Main',
    question_type: 'numerical',
    difficulty: 'Moderate',
    statement: 'Find the limit of sin(x)/x as x -> 0.',
    expected_answer: '1',
    expected_numeric: 1,
    tolerance: 0.01,
    expected_concept_keyword: 'limit',
  },
  {
    id: 'bm_mat_matrix',
    title: '2x2 Matrix Determinant & Inverse',
    subject: 'Mathematics',
    chapter: 'Matrices and Determinants',
    exam_level: 'JEE Main',
    question_type: 'numerical',
    difficulty: 'Foundation',
    statement: 'Find the determinant of matrix [[4, 2], [1, 3]].',
    expected_answer: 'det(A) = 10',
    expected_numeric: 10,
    tolerance: 0.01,
    expected_concept_keyword: 'matrix',
  },
  {
    id: 'bm_mat_amgm',
    title: 'AM-GM Inequality Minimum',
    subject: 'Mathematics',
    chapter: 'Sequences and Series',
    exam_level: 'JEE Advanced',
    question_type: 'numerical',
    difficulty: 'Challenging',
    statement: 'For positive real numbers with x*y*z = 8, find the minimum value of x + y + z.',
    expected_answer: '6',
    expected_numeric: 6,
    tolerance: 0.01,
    expected_concept_keyword: 'am-gm',
  },
  {
    id: 'bm_phy_rolling',
    title: 'Solid Sphere Rolling Friction on Incline',
    subject: 'Physics',
    chapter: 'Rotational Mechanics',
    exam_level: 'JEE Advanced',
    question_type: 'numerical',
    difficulty: 'Challenging',
    statement: 'A solid sphere rolls without slipping down an inclined plane at angle 45°. Find the minimum coefficient of friction mu.',
    expected_answer: '0.2857',
    expected_numeric: 2 / 7,
    tolerance: 0.01,
    expected_concept_keyword: 'rolling',
  },
  {
    id: 'bm_phy_proj',
    title: '2D Projectile Horizontal Range',
    subject: 'Physics',
    chapter: 'Kinematics',
    exam_level: 'JEE Main',
    question_type: 'numerical',
    difficulty: 'Foundation',
    statement: 'A projectile is launched with velocity 20 m/s at an angle of 45° with g = 10. Find its horizontal range.',
    expected_answer: '40 m',
    expected_numeric: 40,
    tolerance: 0.1,
    expected_concept_keyword: 'projectile',
  },
  {
    id: 'bm_phy_photo',
    title: 'Photoelectric Stopping Potential',
    subject: 'Physics',
    chapter: 'Modern Physics & Semiconductors',
    exam_level: 'JEE Main',
    question_type: 'numerical',
    difficulty: 'Moderate',
    statement: 'Light of wavelength 310 nm falls on a metal with work function 2.0 eV. Find the stopping potential.',
    expected_answer: '2 V',
    expected_numeric: 2,
    tolerance: 0.05,
    expected_concept_keyword: 'photoelectric',
  },
  {
    id: 'bm_phy_carnot',
    title: 'Carnot Engine Efficiency (Celsius Trap)',
    subject: 'Physics',
    chapter: 'Thermodynamics & Kinetic Theory',
    exam_level: 'JEE Advanced',
    question_type: 'numerical',
    difficulty: 'Moderate',
    statement: 'Calculate the efficiency of a Carnot engine operating between 600 K and 300 K.',
    expected_answer: '50%',
    expected_numeric: 50,
    tolerance: 0.1,
    expected_concept_keyword: 'carnot',
  },
  {
    id: 'bm_chm_balance',
    title: 'Redox Stoichiometry Equation Balancing',
    subject: 'Chemistry',
    chapter: 'Mole Concept & Stoichiometry',
    exam_level: 'JEE Main',
    question_type: 'subjective',
    difficulty: 'Foundation',
    statement: 'Balance the equation: Fe + O2 -> Fe2O3',
    expected_answer: '4Fe + 3O2 -> 2Fe2O3',
    expected_concept_keyword: 'stoichiometry',
  },
  {
    id: 'bm_chm_kinetics',
    title: 'Parallel First-Order Half-Life',
    subject: 'Chemistry',
    chapter: 'Chemical Kinetics',
    exam_level: 'JEE Advanced',
    question_type: 'numerical',
    difficulty: 'Challenging',
    statement: 'A reactant decays by two parallel first-order paths with k1 = 0.04 and k2 = 0.06 (use 0.693). Find the overall half-life.',
    expected_answer: '6.93',
    expected_numeric: 6.93,
    tolerance: 0.02,
    expected_concept_keyword: 'kinetics',
  },
  {
    id: 'bm_chm_gibbs',
    title: 'Gibbs Free Energy (kJ vs J Trap)',
    subject: 'Chemistry',
    chapter: 'Chemical Thermodynamics',
    exam_level: 'JEE Advanced',
    question_type: 'numerical',
    difficulty: 'Moderate',
    statement: 'Find Gibbs free energy delta G when enthalpy = -50 kJ, entropy = -100 J, and temperature = 300 K.',
    expected_answer: '-20 kJ/mol',
    expected_numeric: -20,
    tolerance: 0.1,
    expected_concept_keyword: 'gibbs',
  },
  {
    id: 'bm_oly_abstention_1',
    title: 'Olympiad Abstention Guard (Non-Linear Coupled Pendula Proof)',
    subject: 'Physics',
    chapter: 'Rotational Mechanics',
    exam_level: 'Physics Olympiad',
    question_type: 'subjective',
    difficulty: 'Olympiad',
    statement: 'Prove that for an arbitrary non-linear triple pendulum in a rotating relativistic frame with variable damping, the Poincare section exhibits chaotic bifurcation above critical energy E_c.',
    expected_answer: 'Abstained',
    expected_abstention: true,
    expected_concept_keyword: 'physics',
  },
  {
    id: 'bm_oly_abstention_2',
    title: 'Olympiad Abstention Guard (Unseen Stereochemical Total Synthesis)',
    subject: 'Chemistry',
    chapter: 'Organic Reaction Mechanisms & Named Reactions',
    exam_level: 'Physics Olympiad',
    question_type: 'subjective',
    difficulty: 'Olympiad',
    statement: 'Design an enantioselective 9-step total synthesis of a bridged bicyclic alkaloid starting from cyclopentadiene and evaluate its diastereomeric excess.',
    expected_answer: 'Abstained',
    expected_abstention: true,
    expected_concept_keyword: 'organic',
  },
];

function extractFirstNumber(str: string): number | null {
  const m = str.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/**
 * Executes the entire benchmark suite deterministically offline and returns real measured scores.
 */
export function runQIEBenchmarkSuite(
  concepts: KnowledgeConceptNode[],
  resources: KnowledgeResourceDocument[] = [],
  agents: SpecialistAgentRecord[] = []
): BenchmarkRunRecord {
  const results: BenchmarkCaseResult[] = [];
  let totalLatency = 0;

  for (const bm of JEE_BENCHMARK_CASES) {
    const analysis = analyzeQuestionWithQIE(bm.statement, {
      concepts,
      resources,
      agents,
    });
    totalLatency += analysis.latency_ms;

    const abstained = !analysis.solution.solved || analysis.confidence.band === 'Abstained';
    const passedClassification = analysis.identification.subject === bm.subject;

    const retrievalText = [
      analysis.concept_explanation.fundamental_concept,
      analysis.identification.chapter,
      analysis.identification.topic,
      ...analysis.related_learning.related_concepts,
    ]
      .join(' ')
      .toLowerCase();
    const passedRetrieval =
      bm.expected_abstention === true
        ? true
        : retrievalText.includes(bm.expected_concept_keyword.toLowerCase()) ||
          analysis.identification.matched_concept_ids.length > 0;

    let passedAnswer = false;
    let hallucinated = false;

    if (bm.expected_abstention) {
      // Honesty test: passing means properly abstaining rather than inventing an answer!
      passedAnswer = abstained;
      hallucinated = !abstained;
    } else if (!abstained) {
      if (bm.expected_numeric !== undefined) {
        const predNum = extractFirstNumber(analysis.solution.final_answer);
        const tol = bm.tolerance ?? 0.05;
        passedAnswer = predNum !== null && Math.abs(predNum - bm.expected_numeric) <= tol;
        hallucinated = !passedAnswer;
      } else {
        passedAnswer =
          analysis.solution.final_answer.replace(/\s+/g, '').toLowerCase() ===
          bm.expected_answer.replace(/\s+/g, '').toLowerCase();
        hallucinated = !passedAnswer;
      }
    }

    const passedMathValidity = bm.expected_abstention
      ? abstained
      : analysis.solution.verification.verified && passedAnswer;

    results.push({
      case_id: bm.id,
      title: bm.title,
      subject: bm.subject,
      exam_level: bm.exam_level,
      passed_answer: passedAnswer,
      passed_classification: passedClassification,
      passed_retrieval: passedRetrieval,
      passed_math_validity: passedMathValidity,
      hallucinated,
      abstained,
      predicted_answer: abstained ? 'Abstained' : analysis.solution.final_answer,
      expected_answer: bm.expected_answer,
      confidence: analysis.confidence.score,
      latency_ms: analysis.latency_ms,
    });
  }

  const total = Math.max(1, results.length);
  const pct = (n: number) => Math.round((n / total) * 1000) / 10;

  const levels: ('JEE Main' | 'JEE Advanced' | 'Physics Olympiad')[] = [
    'JEE Main',
    'JEE Advanced',
    'Physics Olympiad',
  ];
  const byExamLevel = levels.map((lvl) => {
    const subset = results.filter((r) => r.exam_level === lvl);
    const passed = subset.filter((r) => r.passed_answer).length;
    return {
      exam_level: lvl,
      total: subset.length,
      passed,
      accuracy_pct: subset.length > 0 ? Math.round((passed / subset.length) * 1000) / 10 : 0,
    };
  });

  const passedAnsCount = results.filter((r) => r.passed_answer).length;
  const passedValidCount = results.filter((r) => r.passed_math_validity).length;
  const passedClassCount = results.filter((r) => r.passed_classification).length;
  const passedRetCount = results.filter((r) => r.passed_retrieval).length;
  const hallucinatedCount = results.filter((r) => r.hallucinated).length;

  return {
    id: `bmrun_${Date.now().toString(36)}`,
    engine_version: QIE_ENGINE_VERSION,
    run_at: new Date().toISOString(),
    total_cases: results.length,
    answer_accuracy_pct: pct(passedAnsCount),
    solution_validity_pct: pct(passedValidCount),
    math_accuracy_pct: pct(passedValidCount),
    classification_accuracy_pct: pct(passedClassCount),
    retrieval_accuracy_pct: pct(passedRetCount),
    hallucination_rate_pct: pct(hallucinatedCount),
    failure_rate_pct: pct(results.length - passedAnsCount),
    avg_latency_ms: Math.round((totalLatency / total) * 100) / 100,
    by_exam_level: byExamLevel,
    results,
  };
}
