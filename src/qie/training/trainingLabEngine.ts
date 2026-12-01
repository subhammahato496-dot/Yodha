import type {
  BenchmarkRunRecord,
  JEEDatasetRecord,
  JEESpecialistId,
  KnowledgeConceptNode,
  KnowledgeResourceDocument,
  SpecialistAgentRecord,
  StructuredTenStepSolve,
  TrainingPipelineJobRecord,
  UnseenJEEBenchmarkCaseResult,
  UnseenJEEBenchmarkSummary,
  UploadedBookDocumentRecord,
  VerificationQueueItem,
} from '../../types/qie';
import type { Question } from '../../types/qforge';
import { analyzeQuestionWithQIE } from '../qieOrchestrator';
import { buildDefaultAIModelConfig, QIE_ENGINE_VERSION } from '../qieRegistry';
import { auditDatasetQuality } from '../dataset/jeeDatasetEngine';

/**
 * The 13 coordinated specialist modules routed by YODHA's central orchestrator
 * without duplicating reasoning work.
 */
export const YODHA_13_SPECIALISTS: {
  id: JEESpecialistId;
  name: string;
  domain: string;
  responsibility: string;
}[] = [
  { id: 'mathematics', name: 'Mathematics Specialist', domain: 'Mathematics', responsibility: 'Calculus, algebra, coordinate geometry, matrices & exact CAS computation.' },
  { id: 'physics', name: 'Physics Specialist', domain: 'Physics', responsibility: 'Mechanics, electromagnetism, optics, thermodynamics, modern physics & SI dimensional checks.' },
  { id: 'physical_chemistry', name: 'Physical Chemistry Specialist', domain: 'Chemistry', responsibility: 'Equilibrium, exact quadratic pH, thermodynamics, kinetics & electrochemistry.' },
  { id: 'organic_chemistry', name: 'Organic Chemistry Specialist', domain: 'Chemistry', responsibility: 'Reaction mechanisms, stereochemistry, electronic effects & selectivity rules.' },
  { id: 'inorganic_chemistry', name: 'Inorganic Chemistry Specialist', domain: 'Chemistry', responsibility: 'Coordination chemistry, periodic trends, bonding & NCERT factual checks.' },
  { id: 'jee_main_analyst', name: 'JEE Main Analyst', domain: 'Exam Strategy', responsibility: 'Speed heuristics, NCERT coverage mapping & single-concept formula verification.' },
  { id: 'jee_advanced_analyst', name: 'JEE Advanced Analyst', domain: 'Exam Strategy', responsibility: 'Multi-concept decomposition, edge-case testing & partial-marking audit.' },
  { id: 'olympiad_enrichment', name: 'Olympiad Enrichment Specialist', domain: 'Olympiad', responsibility: 'Symmetry arguments, non-standard coordinates & first-principles derivations.' },
  { id: 'concept_explanation', name: 'Concept Explanation Specialist', domain: 'Pedagogy', responsibility: 'Beginner intuition, prerequisites, formal definitions & misconception repair.' },
  { id: 'question_classification', name: 'Question Classification Specialist', domain: 'Taxonomy', responsibility: 'Subject → Chapter → Topic → Subtopic → Concept tagging & difficulty estimation.' },
  { id: 'solution_verification', name: 'Solution Verification Specialist', domain: 'Verification', responsibility: 'Substitution checks, dimensional consistency, boundary limits & abstention gate.' },
  { id: 'mistake_analysis', name: 'Mistake Analysis Specialist', domain: 'Diagnostics', responsibility: 'Earliest error transition detection, sign/unit trap audit & targeted remediation.' },
  { id: 'revision', name: 'Revision Specialist', domain: 'Retention', responsibility: 'Spaced-repetition scheduling, formula consolidation & mastery verification.' },
];

export function routeToJEESpecialists(
  statement: string,
  subject: 'Physics' | 'Chemistry' | 'Mathematics',
  examLevel: string,
  hintOnly = false
): StructuredTenStepSolve['routedSpecialists'] {
  const lower = statement.toLowerCase();
  const routed: StructuredTenStepSolve['routedSpecialists'] = [];
  const added = new Set<JEESpecialistId>();

  const pushSpec = (id: JEESpecialistId, role: 'primary' | 'supporting' | 'verifier', contribution: string) => {
    if (added.has(id)) return;
    added.add(id);
    const meta = YODHA_13_SPECIALISTS.find((s) => s.id === id)!;
    routed.push({ id, name: meta.name, role, contribution });
  };

  // 1. Always classify first
  pushSpec('question_classification', 'supporting', `Mapped question to ${subject} syllabus taxonomy.`);

  // 2. Primary subject specialist (no duplication across chemistry branches)
  if (subject === 'Mathematics') {
    pushSpec('mathematics', 'primary', 'Leads symbolic & numerical mathematical derivation.');
  } else if (subject === 'Physics') {
    pushSpec('physics', 'primary', 'Leads physical law selection, FBD/conservation setup & SI analysis.');
  } else {
    if (/\b(alkene|alkane|alcohol|carbonyl|aldehyde|ketone|sn1|sn2|e1|e2|carbocation|aromatic|benzene|isomer|chirality|reagent|grignard|aldol)\b/.test(lower)) {
      pushSpec('organic_chemistry', 'primary', 'Leads organic reaction mechanism, electronic effects & stereochemistry.');
    } else if (/\b(coordination|ligand|cft|hybridization|vsepr|periodic|lanthanoid|p-block|d-block|oxide|halide|magnetic moment)\b/.test(lower)) {
      pushSpec('inorganic_chemistry', 'primary', 'Leads periodic trends, bonding & coordination chemistry principles.');
    } else {
      pushSpec('physical_chemistry', 'primary', 'Leads stoichiometry, equilibrium, thermodynamics, kinetics & electrochemistry.');
    }
  }

  // 3. Exam level specialist
  if (examLevel === 'Physics Olympiad' || /\b(olympiad|inpho|ipho|irodov|krotov)\b/.test(lower)) {
    pushSpec('olympiad_enrichment', 'supporting', 'Applies symmetry, limiting-case & non-standard analytical methods.');
  } else if (examLevel === 'JEE Advanced' || /\b(multi-correct|matrix|advanced|minimum|maximum|condition)\b/.test(lower)) {
    pushSpec('jee_advanced_analyst', 'supporting', 'Checks multi-concept coupling and boundary edge cases.');
  } else {
    pushSpec('jee_main_analyst', 'supporting', 'Optimizes formula recall and exam-speed elimination checks.');
  }

  // 4. Pedagogical / diagnostic specialists
  if (hintOnly || /\b(explain|why|intuition|concept|hint)\b/.test(lower)) {
    pushSpec('concept_explanation', 'supporting', hintOnly ? 'Provides graduated hints without revealing the final answer.' : 'Explains underlying intuition and prerequisites.');
  }
  if (/\b(mistake|wrong|error|trap)\b/.test(lower)) {
    pushSpec('mistake_analysis', 'supporting', 'Audits common sign, unit, and assumption traps.');
  }

  // 5. Independent verifier always closes the loop
  pushSpec('solution_verification', 'verifier', 'Audits calculation residual, SI dimensions, and zero-hallucination abstention policy.');

  return routed;
}

/**
 * Executes the strict 10-step JEE problem-solving workflow with Professor Mode hint protection.
 */
export function runStructuredTenStepSolve(params: {
  question: string;
  concepts: KnowledgeConceptNode[];
  resources: KnowledgeResourceDocument[];
  agents: SpecialistAgentRecord[];
  professorHintOnlyMode?: boolean;
}): StructuredTenStepSolve {
  const { question, concepts, resources, agents, professorHintOnlyMode = false } = params;
  const analysis = analyzeQuestionWithQIE(question, {
    concepts,
    resources,
    agents,
    modelConfig: buildDefaultAIModelConfig(),
  });

  const routedSpecialists = routeToJEESpecialists(
    question,
    analysis.identification.subject,
    analysis.identification.exam_level,
    professorHintOnlyMode
  );

  const citations = analysis.knowledge_citations.map((c) => `${c.title} (${c.citation})`);
  const formulaNames = analysis.concept_explanation.formulas.map((f) => `${f.name}: ${f.latex}`);

  const steps: StructuredTenStepSolve['steps'] = [
    {
      stepNumber: 1,
      title: '1. Understand the Problem',
      detail: `Parsed ${analysis.identification.question_type} problem in ${analysis.identification.subject} (${analysis.identification.exam_level} · ${analysis.identification.difficulty}).`,
      status: 'completed',
    },
    {
      stepNumber: 2,
      title: '2. Identify Given Data',
      detail:
        analysis.identification.given_items.length > 0
          ? analysis.identification.given_items.join('; ')
          : analysis.identification.extracted_quantities.length > 0
            ? analysis.identification.extracted_quantities.map((q) => `${q.symbol} = ${q.value} ${q.unit}`).join(', ')
            : 'Qualitative / symbolic conditions parsed directly from stem.',
      status: 'completed',
    },
    {
      stepNumber: 3,
      title: '3. Identify Required Quantities',
      detail:
        analysis.identification.required_items.length > 0
          ? analysis.identification.required_items.join('; ')
          : 'Target value or conceptual conclusion extracted from question prompt.',
      status: 'completed',
    },
    {
      stepNumber: 4,
      title: '4. Classify Subject, Chapter, Topic & Concepts',
      detail: `${analysis.identification.subject} → ${analysis.identification.chapter} → ${analysis.identification.topic} (Core concept: ${analysis.concept_explanation.fundamental_concept}).`,
      status: 'completed',
    },
    {
      stepNumber: 5,
      title: '5. Retrieve Relevant Knowledge & Source Context',
      detail:
        citations.length > 0
          ? `Retrieved ${citations.length} verified knowledge references: ${citations.slice(0, 3).join(' · ')}.`
          : 'Used built-in NCERT/JEE foundational concept hierarchy.',
      status: 'completed',
    },
    {
      stepNumber: 6,
      title: '6. Select Governing Principles & Formulas',
      detail:
        formulaNames.length > 0
          ? formulaNames.slice(0, 3).join(' | ')
          : analysis.concept_explanation.principles.slice(0, 2).join(' | ') || analysis.concept_explanation.why_it_applies,
      status: 'completed',
    },
    {
      stepNumber: 7,
      title: '7. Construct Step-by-Step Solution',
      detail: professorHintOnlyMode
        ? `Professor Guided Mode (No Spoiler): Start with ${analysis.concept_explanation.fundamental_concept}. Hint 1: ${analysis.solution.strategy[0] ?? 'Identify governing conservation/algebraic relation.'} Hint 2: Check ${analysis.exam_intelligence.typical_mistake}`
        : analysis.solution.steps.slice(0, 5).join(' → '),
      status: analysis.solution.solved ? 'verified' : 'abstained',
    },
    {
      stepNumber: 8,
      title: '8. Execute Deterministic Mathematical / Scientific Tools',
      detail: professorHintOnlyMode
        ? 'Numerical final evaluation intentionally withheld in Graduated Hints mode so you can compute independently first.'
        : analysis.solution.calculations.length > 0
          ? `Tools (${analysis.tools_used.join(', ') || 'QIE CAS'}): ${analysis.solution.calculations.slice(0, 3).join(' | ')}`
          : `Tools checked: ${analysis.tools_used.join(', ') || 'Symbolic & concept matcher'}.`,
      status: analysis.solution.solved ? 'verified' : 'abstained',
    },
    {
      stepNumber: 9,
      title: '9. Verify Result Independently',
      detail: analysis.solution.verification.verified
        ? `Verified (${analysis.solution.verification.checks_passed.join('; ')}).`
        : analysis.solution.abstention_explanation ||
          'Honest Abstention: Outside deterministic offline solver bounds — no numerical answer guessed.',
      status: analysis.solution.verification.verified ? 'verified' : 'abstained',
    },
    {
      stepNumber: 10,
      title: '10. Present Clear Explanation & Exam Intelligence',
      detail: professorHintOnlyMode
        ? `Watch out for: ${analysis.exam_intelligence.typical_mistake} Try computing your answer first, then switch off Hint-Only mode to verify.`
        : `Pattern: ${analysis.exam_intelligence.generalizable_pattern} | Trap check: ${analysis.exam_intelligence.typical_mistake}`,
      status: 'completed',
    },
  ];

  return {
    question,
    routedSpecialists,
    steps,
    solved: analysis.solution.solved,
    finalAnswer: professorHintOnlyMode
      ? '[Withheld in Professor Hint-Only Mode — attempt independently first]'
      : analysis.solution.final_answer,
    units: analysis.solution.units,
    confidencePct: analysis.confidence.score,
    citations,
    professorHintOnlyMode,
  };
}

// ============================================================
// TRAINING DATA QUALITY & STRICT DISJOINT TRAIN/VAL/TEST SPLIT
// ============================================================

export interface CuratedDatasetSplits {
  train: JEEDatasetRecord[];
  validation: JEEDatasetRecord[];
  test: JEEDatasetRecord[];
  rejectedIds: string[];
  duplicateIds: string[];
  unverifiedIds: string[];
  hasLeakage: boolean;
  jsonlExportPreview: string;
}

function deterministicHashBucket(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 100;
}

/**
 * Curates verified, non-duplicate JEE dataset records into strictly disjoint
 * Train / Validation / Test splits. Test/hidden_test records NEVER enter training!
 */
export function curateTrainingDatasetSplits(records: JEEDatasetRecord[]): CuratedDatasetSplits {
  const quality = auditDatasetQuality(records);
  const train: JEEDatasetRecord[] = [];
  const validation: JEEDatasetRecord[] = [];
  const test: JEEDatasetRecord[] = [];
  const rejectedIds: string[] = [];
  const duplicateIds: string[] = [];
  const unverifiedIds: string[] = [];

  for (const rec of records) {
    const verdict = quality.record_verdicts[rec.id];
    if (verdict === 'Duplicate') {
      duplicateIds.push(rec.id);
      continue;
    }
    if (verdict === 'Rejected') {
      rejectedIds.push(rec.id);
      continue;
    }
    if (verdict !== 'Accepted' || rec.verification_status !== 'Verified') {
      unverifiedIds.push(rec.id);
      continue;
    }

    // Strict split preservation: explicit hidden_test ALWAYS stays in held-out test set
    if (rec.dataset_split === 'hidden_test') {
      test.push(rec);
    } else if (rec.dataset_split === 'validation') {
      validation.push(rec);
    } else if (rec.dataset_split === 'train') {
      train.push(rec);
    } else {
      const bucket = deterministicHashBucket(rec.id);
      if (bucket < 70) train.push(rec);
      else if (bucket < 85) validation.push(rec);
      else test.push(rec);
    }
  }

  // Verify strict zero overlap between test and train/validation
  const testIdSet = new Set(test.map((r) => r.id));
  const testTextSet = new Set(test.map((r) => r.question.trim().toLowerCase()));
  const hasLeakage =
    train.some((r) => testIdSet.has(r.id) || testTextSet.has(r.question.trim().toLowerCase())) ||
    validation.some((r) => testIdSet.has(r.id) || testTextSet.has(r.question.trim().toLowerCase()));

  const jsonlExportPreview = train
    .map((r) =>
      JSON.stringify({
        messages: [
          {
            role: 'system',
            content:
              'You are YODHA JEE Academic Assistant. Solve step-by-step with exact SI units, concept justification, and independent verification.',
          },
          {
            role: 'user',
            content: `[${r.subject} · ${r.chapter} · ${r.exam_level} · ${r.difficulty}]\n${r.question}`,
          },
          {
            role: 'assistant',
            content: [
              `Concepts: ${r.concepts.join(', ')}`,
              `Prerequisites: ${r.prerequisites.join(', ')}`,
              `Solution:\n${r.solution_steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')}`,
              `Final Answer: ${r.final_answer}${r.units ? ` ${r.units}` : ''}`,
              r.common_mistakes.length > 0 ? `Common Mistakes: ${r.common_mistakes.join('; ')}` : '',
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
        ],
        metadata: {
          id: r.id,
          subject: r.subject,
          chapter: r.chapter,
          topic: r.topic,
          exam_level: r.exam_level,
          split: 'train',
          source_type: r.source_type,
        },
      })
    )
    .join('\n');

  return {
    train,
    validation,
    test,
    rejectedIds,
    duplicateIds,
    unverifiedIds,
    hasLeakage,
    jsonlExportPreview,
  };
}

// ============================================================
// HELD-OUT UNSEEN JEE EVALUATION BENCHMARK SUITE (8 CATEGORIES, 9 METRICS)
// Completely separate from training dataset examples!
// ============================================================

export interface UnseenJEEBenchmarkCase {
  id: string;
  category: UnseenJEEBenchmarkCaseResult['category'];
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  statement: string;
  expectedAnswer: string;
  expectedNumeric?: number;
  tolerance?: number;
  expectedUnitHint?: string;
  expectedConceptKeyword: string;
  expectAbstention?: boolean;
}

export const HELD_OUT_UNSEEN_JEE_BENCHMARK: UnseenJEEBenchmarkCase[] = [
  {
    id: 'unseen_main_01',
    category: 'Unseen JEE Main',
    subject: 'Physics',
    statement: 'A solid cylinder rolls without slipping down a rough incline of angle 30 degree. Take g = 9.8 m/s^2. Find its linear acceleration.',
    expectedAnswer: '3.2667',
    expectedNumeric: 3.2667,
    tolerance: 0.05,
    expectedUnitHint: 'm/s',
    expectedConceptKeyword: 'rolling',
  },
  {
    id: 'unseen_adv_01',
    category: 'Unseen JEE Advanced',
    subject: 'Physics',
    statement: 'A Carnot engine operates between a hot reservoir at 600 K and a cold reservoir at 300 K. Find its maximum theoretical efficiency.',
    expectedAnswer: '0.5',
    expectedNumeric: 0.5,
    tolerance: 0.02,
    expectedConceptKeyword: 'carnot',
  },
  {
    id: 'unseen_multi_01',
    category: 'Multi-Concept',
    subject: 'Physics',
    statement: 'A projectile is launched with speed 20 m/s at 45 degree above horizontal with g = 10 m/s^2. Find its horizontal range.',
    expectedAnswer: '40',
    expectedNumeric: 40,
    tolerance: 0.5,
    expectedUnitHint: 'm',
    expectedConceptKeyword: 'projectile',
  },
  {
    id: 'unseen_math_01',
    category: 'Difficult Math',
    subject: 'Mathematics',
    statement: 'Solve the quadratic equation 2x^2 - 11x + 15 = 0 for real roots.',
    expectedAnswer: '3, 2.5',
    expectedConceptKeyword: 'quadratic',
  },
  {
    id: 'unseen_math_02',
    category: 'Difficult Math',
    subject: 'Mathematics',
    statement: 'Differentiate x^4 - 3x^2 + 7x with respect to x.',
    expectedAnswer: '4 * x ^ 3 - 6 * x + 7',
    expectedConceptKeyword: 'derivative',
  },
  {
    id: 'unseen_phys_num_01',
    category: 'Physics Numerical',
    subject: 'Physics',
    statement: 'Find the time period of a simple pendulum of length 0.98 m with g = 9.8 m/s^2.',
    expectedAnswer: '1.9869',
    expectedNumeric: 1.9869,
    tolerance: 0.05,
    expectedUnitHint: 's',
    expectedConceptKeyword: 'harmonic',
  },
  {
    id: 'unseen_chem_01',
    category: 'Chemistry Calculation',
    subject: 'Chemistry',
    statement: 'Calculate the molar mass of H2SO4.',
    expectedAnswer: '98.078',
    expectedNumeric: 98.08,
    tolerance: 0.25,
    expectedUnitHint: 'g/mol',
    expectedConceptKeyword: 'molar',
  },
  {
    id: 'unseen_chem_02',
    category: 'Chemistry Calculation',
    subject: 'Chemistry',
    statement: 'Balance the chemical equation Fe + O2 -> Fe2O3.',
    expectedAnswer: '4Fe + 3O2 -> 2Fe2O3',
    expectedConceptKeyword: 'stoichiometry',
  },
  {
    id: 'unseen_conceptual_01',
    category: 'Conceptual',
    subject: 'Physics',
    statement: 'Prove using non-inertial Lagrangian constraints in curved spacetime why a relativistic top precesses in a Kerr metric.',
    expectedAnswer: 'Abstain (outside verified offline JEE solver bounds)',
    expectedConceptKeyword: 'physics',
    expectAbstention: true,
  },
  {
    id: 'unseen_variation_01',
    category: 'Novel Variation',
    subject: 'Mathematics',
    statement: 'Evaluate the definite integral of x^2 from 0 to 3.',
    expectedAnswer: '9',
    expectedNumeric: 9,
    tolerance: 0.05,
    expectedConceptKeyword: 'integral',
  },
];

function extractAllNumbers(text: string): number[] {
  const matches = text.match(/-?\d+(?:\.\d+)?/g) ?? [];
  return matches.map(Number).filter(Number.isFinite);
}

/**
 * Runs real, deterministic evaluation against the held-out unseen JEE benchmark set
 * and computes all 9 requested evaluation metrics without ever fabricating scores.
 */
export function runUnseenJEEEvaluation(
  concepts: KnowledgeConceptNode[],
  resources: KnowledgeResourceDocument[],
  agents: SpecialistAgentRecord[]
): UnseenJEEBenchmarkSummary {
  const modelConfig = buildDefaultAIModelConfig();
  const results: UnseenJEEBenchmarkCaseResult[] = [];

  for (const tc of HELD_OUT_UNSEEN_JEE_BENCHMARK) {
    const t0 = Date.now();
    const analysis = analyzeQuestionWithQIE(tc.statement, {
      concepts,
      resources,
      agents,
      modelConfig,
    });
    const latencyMs = Math.max(1, Date.now() - t0);

    const abstained = !analysis.solution.solved;
    const predicted = analysis.solution.final_answer || '';
    const predLower = predicted.toLowerCase();

    let answerCorrect = false;
    let hallucinated = false;

    if (tc.expectAbstention) {
      answerCorrect = abstained;
      hallucinated = !abstained;
    } else if (!abstained) {
      if (typeof tc.expectedNumeric === 'number') {
        const nums = extractAllNumbers(predicted);
        const tol = tc.tolerance ?? 0.05;
        answerCorrect = nums.some(
          (n) => Math.abs(n - tc.expectedNumeric!) <= tol || Math.abs(n / 100 - tc.expectedNumeric!) <= tol
        );
      } else {
        const expectedNorm = tc.expectedAnswer.toLowerCase().replace(/\s+/g, '');
        const predNorm = predLower.replace(/\s+/g, '');
        if (tc.id === 'unseen_math_01') {
          const nums = extractAllNumbers(predicted);
          answerCorrect = nums.some((n) => Math.abs(n - 3) < 0.02) && nums.some((n) => Math.abs(n - 2.5) < 0.02);
        } else if (tc.id === 'unseen_math_02') {
          answerCorrect = predNorm.includes('4') && predNorm.includes('x^3') && predNorm.includes('6') && predNorm.includes('7');
        } else if (tc.id === 'unseen_chem_02') {
          answerCorrect = predNorm.includes('4fe') && predNorm.includes('3o2') && predNorm.includes('2fe2o3');
        } else {
          answerCorrect = predNorm.includes(expectedNorm);
        }
      }
      if (!answerCorrect && analysis.confidence.score >= 85) {
        hallucinated = true;
      }
    }

    const conceptBlob = [
      analysis.identification.subject,
      analysis.identification.chapter,
      analysis.identification.topic,
      analysis.concept_explanation.fundamental_concept,
    ]
      .join(' ')
      .toLowerCase();
    const conceptIdentified =
      analysis.identification.subject === tc.subject ||
      conceptBlob.includes(tc.expectedConceptKeyword.toLowerCase());

    const solutionCorrect = tc.expectAbstention
      ? abstained
      : answerCorrect && analysis.solution.steps.length >= 2;
    const calculationCorrect = tc.expectAbstention
      ? abstained
      : answerCorrect && analysis.solution.verification.verified;
    const unitConsistent =
      !tc.expectedUnitHint ||
      abstained ||
      (analysis.solution.units || '').toLowerCase().includes(tc.expectedUnitHint.toLowerCase()) ||
      predLower.includes(tc.expectedUnitHint.toLowerCase());
    const retrievalRelevant =
      analysis.knowledge_citations.length > 0 || analysis.concept_explanation.formulas.length > 0;

    let explanationQualityScore = 40;
    if (analysis.concept_explanation.fundamental_concept) explanationQualityScore += 15;
    if (analysis.solution.steps.length >= 2) explanationQualityScore += 20;
    if (analysis.exam_intelligence.typical_mistake) explanationQualityScore += 15;
    if (analysis.solution.verification.verified || (tc.expectAbstention && abstained)) explanationQualityScore += 10;

    results.push({
      caseId: tc.id,
      category: tc.category,
      subject: tc.subject,
      statement: tc.statement,
      expectedAnswer: tc.expectedAnswer,
      predictedAnswer: abstained ? 'Abstained (outside offline deterministic bounds)' : predicted,
      answerCorrect,
      solutionCorrect,
      conceptIdentified,
      calculationCorrect,
      unitConsistent,
      explanationQualityScore: Math.min(100, explanationQualityScore),
      retrievalRelevant,
      hallucinated,
      abstained,
      solvedIndependently: answerCorrect && !hallucinated,
      latencyMs,
    });
  }

  const total = Math.max(1, results.length);
  const pct = (n: number) => Math.round((n / total) * 1000) / 10;

  const categories = Array.from(new Set(results.map((r) => r.category)));
  const byCategory = categories.map((cat) => {
    const slice = results.filter((r) => r.category === cat);
    const correct = slice.filter((r) => r.answerCorrect).length;
    const abstained = slice.filter((r) => r.abstained).length;
    return {
      category: cat,
      total: slice.length,
      correct,
      abstained,
      accuracyPct: slice.length > 0 ? Math.round((correct / slice.length) * 1000) / 10 : 0,
    };
  });

  return {
    id: `unseen_eval_${Date.now().toString(36)}`,
    runAt: new Date().toISOString(),
    engineVersion: QIE_ENGINE_VERSION,
    totalCases: results.length,
    metrics: {
      answerAccuracyPct: pct(results.filter((r) => r.answerCorrect).length),
      solutionCorrectnessPct: pct(results.filter((r) => r.solutionCorrect).length),
      conceptIdentificationPct: pct(results.filter((r) => r.conceptIdentified).length),
      calculationCorrectnessPct: pct(results.filter((r) => r.calculationCorrect).length),
      unitConsistencyPct: pct(results.filter((r) => r.unitConsistent).length),
      explanationQualityPct:
        Math.round((results.reduce((s, r) => s + r.explanationQualityScore, 0) / total) * 10) / 10,
      retrievalRelevancePct: pct(results.filter((r) => r.retrievalRelevant).length),
      hallucinationRatePct: pct(results.filter((r) => r.hallucinated).length),
      independentPerformancePct: pct(results.filter((r) => r.solvedIndependently).length),
    },
    byCategory,
    results,
  };
}

// ============================================================
// LIVE AI TRAINING DASHBOARD METRICS AGGREGATOR (REAL DB ONLY)
// ============================================================

export interface TrainingDashboardMetrics {
  // Layer 1: Knowledge Ingestion
  documentsIndexed: number;
  uploadedBooksCount: number;
  conceptsIndexed: number;
  verifiedQuestionsCount: number;
  unverifiedRecordsCount: number;
  // Layer 2: RAG Indexing
  indexedChunksCount: number;
  embeddingsGeneratedCount: number;
  // Layer 3: Dataset Curation & Fine-Tuning
  trainingExamplesCount: number;
  validationExamplesCount: number;
  heldOutTestExamplesCount: number;
  duplicatesDetectedCount: number;
  fineTuningJobsCount: number;
  modelVersionsCount: number;
  // Layer 4: Continuous Evaluation
  evaluationRunsCount: number;
  latestBenchmarkAccuracyPct: number | null;
  latestUnseenPerformancePct: number | null;
  lastSuccessfulOperationAt: string | null;
  lastSuccessfulOperationLabel: string | null;
}

export function computeTrainingDashboardStats(input: {
  uploadedDocuments: UploadedBookDocumentRecord[];
  resources: KnowledgeResourceDocument[];
  concepts: KnowledgeConceptNode[];
  questions: Question[];
  verificationQueue: VerificationQueueItem[];
  datasetRecords: JEEDatasetRecord[];
  trainingJobs: TrainingPipelineJobRecord[];
  benchmarkRuns: BenchmarkRunRecord[];
}): TrainingDashboardMetrics {
  const splits = curateTrainingDatasetSplits(input.datasetRecords);

  const indexedChunksCount = input.resources.reduce((acc, r) => acc + (r.chunks?.length ?? 0), 0);
  const embeddingsGeneratedCount = input.resources.reduce(
    (acc, r) => acc + (r.chunks ?? []).filter((c) => Array.isArray(c.semantic_vector) && c.semantic_vector.length > 0).length,
    0
  );

  const verifiedQuestionsCount = input.questions.filter(
    (q) => !q.deleted_at && (q.verification_status === 'verified' || q.verification_status === 'user_created')
  ).length;
  const unverifiedQueueCount = input.verificationQueue.filter(
    (v) => v.status !== 'Verified' && v.status !== 'Rejected' && v.status !== 'Duplicate'
  ).length;

  const fineTuningJobs = input.trainingJobs.filter(
    (j) => j.kind === 'fine_tune_api' || j.kind === 'fine_tune_export'
  );
  const unseenEvalJobs = input.trainingJobs.filter(
    (j) => j.kind === 'unseen_evaluation' && j.status === 'completed'
  );

  const latestUnseenJob = unseenEvalJobs[0];
  const latestUnseenPerf =
    latestUnseenJob && typeof latestUnseenJob.metricsSummary?.independentPerformancePct === 'number'
      ? latestUnseenJob.metricsSummary.independentPerformancePct
      : null;

  const latestCompletedJob = input.trainingJobs.find(
    (j) => j.status === 'completed' || j.status === 'exported'
  );
  const latestBenchmark = input.benchmarkRuns[0];

  let lastSuccessfulOperationAt: string | null = null;
  let lastSuccessfulOperationLabel: string | null = null;
  if (latestCompletedJob && (!latestBenchmark || latestCompletedJob.startedAt >= latestBenchmark.run_at)) {
    lastSuccessfulOperationAt = latestCompletedJob.completedAt || latestCompletedJob.startedAt;
    lastSuccessfulOperationLabel = latestCompletedJob.title;
  } else if (latestBenchmark) {
    lastSuccessfulOperationAt = latestBenchmark.run_at;
    lastSuccessfulOperationLabel = `Benchmark Evaluation (${latestBenchmark.total_cases} cases)`;
  }

  return {
    documentsIndexed: input.resources.length + input.uploadedDocuments.length,
    uploadedBooksCount: input.uploadedDocuments.length,
    conceptsIndexed: input.concepts.length,
    verifiedQuestionsCount,
    unverifiedRecordsCount: splits.unverifiedIds.length + unverifiedQueueCount,
    indexedChunksCount,
    embeddingsGeneratedCount,
    trainingExamplesCount: splits.train.length,
    validationExamplesCount: splits.validation.length,
    heldOutTestExamplesCount: splits.test.length,
    duplicatesDetectedCount: splits.duplicateIds.length,
    fineTuningJobsCount: fineTuningJobs.length,
    modelVersionsCount: fineTuningJobs.filter((j) => j.status === 'completed').length,
    evaluationRunsCount: input.benchmarkRuns.length + unseenEvalJobs.length,
    latestBenchmarkAccuracyPct: latestBenchmark ? latestBenchmark.answer_accuracy_pct : null,
    latestUnseenPerformancePct: latestUnseenPerf,
    lastSuccessfulOperationAt,
    lastSuccessfulOperationLabel,
  };
}
