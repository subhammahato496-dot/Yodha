import type {
  AIModelConfigRecord,
  AIToolDefinition,
  QIEComponentDescriptor,
  SpecialistAgentRecord,
  StudioFileRecord,
  StudioProjectRecord,
} from '../types/qie';

export const QIE_ENGINE_VERSION = 'QIE-1.0.0-offline';

/**
 * The 20 independently testable, modular components of the Q-FORGE Intelligence Engine (QIE).
 */
export const QIE_COMPONENTS: QIEComponentDescriptor[] = [
  {
    index: 1,
    id: 'ai_core',
    name: 'AI Core',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Central lifecycle coordinator uniting deterministic engines, knowledge retrieval, verification, and optional external connectors.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 2,
    id: 'reasoning_engine',
    name: 'Reasoning Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Structures 7-stage JEE Professor reasoning: identification, concept rationale, step derivation, alternatives, hidden assumptions, and exam strategy.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 3,
    id: 'math_computation_engine',
    name: 'Mathematical Computation Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Exact local mathjs CAS for symbolic derivatives, quadratics, bilateral limits, Simpson integration, matrices, 3D vectors, combinatorics, and plots.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 4,
    id: 'physics_solver_engine',
    name: 'Physics Problem-Solving Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Deterministic solvers for kinematics, rolling rigid bodies, SHM, Carnot thermodynamics, ray optics, LCR resonance, photoelectric effect, and SI dimensions.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 5,
    id: 'chemistry_solver_engine',
    name: 'Chemistry Problem-Solving Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Linear-algebra RREF chemical equation balancer, IUPAC molar mass parser, exact quadratic pH solver, parallel kinetics, Gibbs free energy, and Nernst EMF.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 6,
    id: 'concept_understanding_engine',
    name: 'Concept Understanding Engine',
    layer: 'Q-FORGE Knowledge Engine',
    responsibility: 'Maps problem statements to canonical JEE concepts, prerequisite chains, theorems, and applicability conditions.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 7,
    id: 'question_understanding_engine',
    name: 'Question Understanding Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Extracts subject, chapter, topic, question type, numerical quantities with units, givens, and target unknowns from raw text/LaTeX.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 8,
    id: 'formula_retrieval_engine',
    name: 'Formula Retrieval Engine',
    layer: 'Q-FORGE Knowledge Engine',
    responsibility: 'Retrieves relevant LaTeX formulas along with variable definitions, derivation outlines, and domain limitations.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 9,
    id: 'knowledge_retrieval_engine',
    name: 'Knowledge Retrieval Engine',
    layer: 'Q-FORGE Knowledge Engine',
    responsibility: 'Priority-weighted BM25/keyword retrieval across official syllabus, NCERT nodes, user books, coaching modules, and personal notes.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 10,
    id: 'ocr_image_engine',
    name: 'OCR & Image Understanding Engine',
    layer: 'Q-FORGE Core',
    responsibility: 'Handles offline direct image storage, client-side multi-page capture, and optional online multimodal OCR extraction.',
    offline_capable: true,
    status: 'hybrid_optional_online',
  },
  {
    index: 11,
    id: 'diagram_understanding_engine',
    name: 'Diagram Understanding Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Detects geometric/FBD/circuit cues in question text & metadata and generates interactive mathematical function plots locally.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 12,
    id: 'solution_verification_engine',
    name: 'Solution Verification Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Independent verification via root plug-back, central-difference derivative checks, Simpson grid refinement, atom balance, and SI dimensions.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 13,
    id: 'answer_evaluation_engine',
    name: 'Answer Evaluation Engine',
    layer: 'Q-FORGE Core',
    responsibility: 'Deterministic JEE Main & Advanced grading engine for Single MCQ, Multi-Correct partial marking, Integer, Numerical tolerance, and Matrix Match.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 14,
    id: 'learning_personalization_engine',
    name: 'Learning & Personalization Engine',
    layer: 'Q-FORGE Core',
    responsibility: 'Computes independent mastery stages, adaptive spaced-revision intervals, weak-chapter priorities, and next-question recommendations.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 15,
    id: 'memory_context_manager',
    name: 'Memory & Context Manager',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Persists JEE Professor dialogue history, active question analysis context, and user mistake patterns in offline IndexedDB.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 16,
    id: 'ai_task_router',
    name: 'AI Task Router',
    layer: 'Q-FORGE AI Studio',
    responsibility: 'Routes Math, Physics, Chemistry, OCR, Analytics, and Search tasks to Non-Generative QIE, Local AI, Self-Hosted AI, or optional External API.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 17,
    id: 'ai_agent_orchestrator',
    name: 'AI Agent Orchestrator',
    layer: 'Q-FORGE AI Studio',
    responsibility: 'Selects and coordinates specialist JEE agents (Math, Physics, Chemistry, Concept, Verification, Olympiad) with execution trace logs.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 18,
    id: 'tool_execution_engine',
    name: 'Tool Execution Engine',
    layer: 'Q-FORGE AI Studio',
    responsibility: 'Executes built-in mathematical/scientific tools and user-authored JavaScript solver tools safely in an isolated local sandbox.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 19,
    id: 'error_detection_engine',
    name: 'Error Detection Engine',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Flags unit mismatches (kJ vs J, °C vs K), sign convention traps, domain singularities, and numerical inconsistencies.',
    offline_capable: true,
    status: 'operational',
  },
  {
    index: 20,
    id: 'confidence_uncertainty_estimator',
    name: 'Confidence & Uncertainty Estimator',
    layer: 'Q-FORGE Intelligence Engine',
    responsibility: 'Assigns transparent 0–100 confidence scores and enforces strict abstention whenever a problem exceeds verified offline solver coverage.',
    offline_capable: true,
    status: 'operational',
  },
];

const SEED_TS = '2026-01-01T00:00:00.000Z';

export function buildBuiltinAgents(): SpecialistAgentRecord[] {
  return [
    {
      id: 'agent_question_parser',
      name: 'Question Parser Agent',
      role: 'Structural Parsing & Metadata Identification',
      subject_scope: 'All',
      description: 'Identifies subject, chapter, topic, exam level, givens, unknowns, and numerical quantities with units.',
      system_instructions: 'Extract all explicit numerical values, units, mathematical expressions, and target quantities without inventing missing parameters.',
      allowed_tools: ['quantity_extractor', 'syllabus_classifier'],
      trigger_keywords: ['find', 'calculate', 'determine', 'solve', 'evaluate'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_knowledge_retriever',
      name: 'Knowledge & Formula Agent',
      role: 'Priority-Weighted JEE Knowledge Graph Retrieval',
      subject_scope: 'All',
      description: 'Retrieves foundational NCERT principles, formulas with domain limits, and user-uploaded book notes.',
      system_instructions: 'Rank Official Syllabus and NCERT sources highest, cite user notes accurately, and always surface prerequisites.',
      allowed_tools: ['knowledge_graph_search', 'formula_lookup', 'resource_chunk_retriever'],
      trigger_keywords: ['concept', 'formula', 'theorem', 'law', 'principle'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_math_solver',
      name: 'Mathematics CAS Agent',
      role: 'Symbolic & Numerical Mathematics Solver',
      subject_scope: 'Mathematics',
      description: 'Executes mathjs symbolic differentiation, quadratic analysis, bilateral limits, Simpson integration, matrices, and 3D vectors.',
      system_instructions: 'Never guess arithmetic. Invoke deterministic CAS tools and generate function plots whenever a real-valued function is analyzed.',
      allowed_tools: ['mathjs_derivative', 'quadratic_solver', 'simpson_integrator', 'limit_estimator', 'matrix_analyzer', 'vector_3d'],
      trigger_keywords: ['integrate', 'differentiate', 'limit', 'quadratic', 'matrix', 'vector', 'minimum', 'roots'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_physics_solver',
      name: 'Physics Mechanics & Fields Agent',
      role: 'First-Principles Physics Solver & Dimensional Auditor',
      subject_scope: 'Physics',
      description: 'Solves rolling dynamics, projectiles, SHM, Carnot cycles, ray optics, photoelectric effect, LCR circuits, and SI dimensions.',
      system_instructions: 'Check SI units, sign conventions (e.g. Cartesian optics, Kelvin temperatures), and limiting-case sanity bounds before concluding.',
      allowed_tools: ['rolling_dynamics', 'projectile_solver', 'shm_solver', 'optics_solver', 'carnot_solver', 'lcr_solver', 'dimensional_checker'],
      trigger_keywords: ['rolling', 'incline', 'projectile', 'pendulum', 'spring', 'lens', 'mirror', 'carnot', 'photoelectric', 'lcr', 'dimension'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_chemistry_solver',
      name: 'Chemistry Stoichiometry & Equilibria Agent',
      role: 'Exact Stoichiometry, Equilibrium & Electrochemistry Solver',
      subject_scope: 'Chemistry',
      description: 'Balances equations via RREF, computes IUPAC molar masses, exact quadratic weak-acid pH, parallel kinetics, Gibbs free energy, and Nernst EMF.',
      system_instructions: 'Verify atom conservation for every element, convert J to kJ consistently, and avoid approximate weak-acid shortcuts when exact quadratic is available.',
      allowed_tools: ['rref_equation_balancer', 'iupac_molar_mass', 'exact_ph_solver', 'gibbs_solver', 'nernst_solver', 'kinetics_solver'],
      trigger_keywords: ['balance', 'molar mass', 'moles', 'ph', 'ka', 'gibbs', 'enthalpy', 'entropy', 'nernst', 'half-life', 'parallel'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_verifier_auditor',
      name: 'Verification & Honesty Auditor',
      role: 'Independent Cross-Check & Abstention Guard',
      subject_scope: 'System',
      description: 'Audits dimensional consistency, substitution residuals, and enforces honest abstention when a problem lies outside verified offline tools.',
      system_instructions: 'Refuse to fabricate answers. If no verified solver produces a checked result, mark confidence as Abstained and provide a transparent concept framework instead.',
      allowed_tools: ['residual_checker', 'dimensional_checker', 'abstention_gate'],
      trigger_keywords: ['verify', 'check', 'audit', 'proof'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_olympiad_mentor',
      name: 'Physics Olympiad Specialist',
      role: 'Olympiad & Exam Intelligence Agent',
      subject_scope: 'Physics',
      description: 'Surfaces shorter exam methods, symmetry tricks, hidden assumptions, common JEE traps, and structured practice variations.',
      system_instructions: 'Highlight why examiners pick this pattern, how to recognize it in 15 seconds under exam pressure, and generate verified practice variations clearly labeled as AI-generated.',
      allowed_tools: ['variation_generator', 'pattern_linker'],
      trigger_keywords: ['olympiad', 'shortcut', 'variation', 'trick', 'trap', 'inpho', 'irodov'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_math_professor',
      name: 'AI Mathematics Professor',
      role: '10-Stage Conceptual Mathematics Mentor',
      subject_scope: 'Mathematics',
      description: 'Teaches JEE Main & Advanced mathematics from prerequisites through geometric intuition, multiple methods, and trap analysis.',
      system_instructions: 'Diagnose prerequisite gaps first, teach visually before symbolic manipulation, and verify algebraic transitions with boundary tests.',
      allowed_tools: ['knowledge_graph_search', 'mathjs_derivative', 'quadratic_solver'],
      trigger_keywords: ['explain', 'why', 'proof', 'intuition', 'calculus', 'algebra', 'conic'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_physics_professor',
      name: 'AI Physics Professor',
      role: 'First-Principles Physics Conceptual Mentor',
      subject_scope: 'Physics',
      description: 'Guides FBD decomposition, conservation laws, limiting cases, and dimensional checks without skipping physical assumptions.',
      system_instructions: 'Never present a formula without stating its domain of applicability, reference frame, and physical limiting checks.',
      allowed_tools: ['knowledge_graph_search', 'dimensional_checker', 'rolling_dynamics'],
      trigger_keywords: ['fbd', 'conservation', 'frame', 'physical', 'mechanics', 'electrodynamics'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_chemistry_professor',
      name: 'AI Chemistry Professor',
      role: 'Physical, Inorganic & Organic Chemistry Mentor',
      subject_scope: 'Chemistry',
      description: 'Clarifies thermodynamic sign conventions, equilibrium approximations, periodic/coordination trends, and electronic mechanism effects.',
      system_instructions: 'Explicitly flag kJ vs J mismatches, thermodynamic vs kinetic control, and stereoelectronic selectivity.',
      allowed_tools: ['knowledge_graph_search', 'exact_ph_solver', 'gibbs_solver'],
      trigger_keywords: ['mechanism', 'spontaneous', 'buffer', 'hybridization', 'isomer', 'organic'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_jee_main_pyq_analyst',
      name: 'JEE Main PYQ Analyst',
      role: 'JEE Main Speed, Formula & Pattern Specialist',
      subject_scope: 'All',
      description: 'Analyzes recurring JEE Main structural patterns, 90-second elimination heuristics, and NCERT-aligned concept checkpoints.',
      system_instructions: 'Never fabricate PYQ years or question numbers. Base pattern frequency strictly on user-provided and verified local question records.',
      allowed_tools: ['pattern_linker', 'knowledge_graph_search'],
      trigger_keywords: ['jee main', 'pyq', 'speed', 'ncert', 'nta'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_jee_adv_analyst',
      name: 'JEE Advanced Question Analyst',
      role: 'Multi-Concept & Partial-Marking Strategy Specialist',
      subject_scope: 'All',
      description: 'Decomposes multi-concept JEE Advanced stems (Multi-Correct, Integer, Matrix Match) and checks boundary edge cases.',
      system_instructions: 'Inspect every statement independently for Multi-Correct traps and verify edge-case limits before locking an option.',
      allowed_tools: ['pattern_linker', 'residual_checker', 'dimensional_checker'],
      trigger_keywords: ['jee advanced', 'multi-correct', 'matrix match', 'paragraph', 'multi-concept'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_mistake_analyst',
      name: 'Mistake Analysis AI',
      role: 'Root-Cause Error & Misconception Diagnostician',
      subject_scope: 'System',
      description: 'Classifies student mistakes into conceptual, formula, sign/unit, calculation, or reading errors and links targeted drills.',
      system_instructions: 'Identify the earliest wrong transition step, explain the root misconception, and prescribe one independent retry check.',
      allowed_tools: ['error_classifier', 'knowledge_graph_search'],
      trigger_keywords: ['mistake', 'wrong', 'error', 'silly', 'sign', 'unit'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'agent_performance_revision_ai',
      name: 'Test Performance & Revision AI',
      role: 'Offline Analytics, Revision & OCR Coordinator',
      subject_scope: 'System',
      description: 'Computes weak chapters, independent mastery gaps, spaced-revision schedules, and coordinates OCR/Question Classification workflows.',
      system_instructions: 'Compute every statistic strictly from actual IndexedDB attempt records and never confuse assisted correctness with mastery.',
      allowed_tools: ['analytics_engine', 'revision_scheduler', 'ocr_pipeline'],
      trigger_keywords: ['analytics', 'revision', 'test', 'score', 'ocr', 'classify'],
      enabled: true,
      is_builtin: true,
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
  ];
}

export function buildDefaultAIModelConfig(): AIModelConfigRecord {
  return {
    id: 'default_ai_config',
    default_mode: 'non_generative_qie',
    fallback_mode: 'non_generative_qie',
    max_retries: 2,
    self_hosted_url: 'http://localhost:11434',
    self_hosted_model: 'qwen2.5-math:7b',
    self_hosted_api_key_header: '',
    local_model_name: 'QIE Deterministic Local Engine v1.0',
    task_routing: {
      mathematics: 'non_generative_qie',
      physics: 'non_generative_qie',
      chemistry: 'non_generative_qie',
      ocr: 'non_generative_qie',
      analytics: 'non_generative_qie',
      question_search: 'non_generative_qie',
      classification: 'non_generative_qie',
    },
    disabled_component_ids: [],
    provider_health: {
      non_generative_qie: {
        provider: 'non_generative_qie',
        consecutive_failures: 0,
        circuit_open: false,
        tokens_used: 0,
        total_calls: 0,
        avg_latency_ms: 0,
      },
    },
    recent_logs: [],
    updated_at: SEED_TS,
  };
}

/**
 * Part D: Transparent Offline vs Online / Hardware Capability Disclosure Matrix.
 */
export const OFFLINE_VS_ONLINE_MATRIX: {
  capability: string;
  mode: '100% Offline' | 'Optional Internet / Self-Hosted';
  engine: string;
  honest_note: string;
}[] = [
  {
    capability: 'Question Bank, Search, Filters & Tagging',
    mode: '100% Offline',
    engine: 'IndexedDB (Dexie.js)',
    honest_note: 'Zero internet or AI required; works fully in airplane mode.',
  },
  {
    capability: 'Math CAS, Physics & Chemistry Deterministic Solvers',
    mode: '100% Offline',
    engine: 'QIE + mathjs + RREF/Simpson',
    honest_note: 'Verified local math/science engines with strict abstention on unseen proofs.',
  },
  {
    capability: 'Analytics, Targets, Mistake Log & Spaced Revision',
    mode: '100% Offline',
    engine: 'Q-FORGE Core Engines',
    honest_note: 'Computed exclusively from local attempt records.',
  },
  {
    capability: 'Personal Knowledge Base Chunking & Priority RAG Retrieval',
    mode: '100% Offline',
    engine: 'Local Tokenizer & Page Indexer',
    honest_note: 'Searches uploaded notes/books with document + page citations locally.',
  },
  {
    capability: 'Custom JS/TS Tool Sandbox & Automated Test Runner',
    mode: '100% Offline',
    engine: 'Isolated Blob Web Worker',
    honest_note: 'Runs safely in browser worker with hard timeout; Python requires external runtime.',
  },
  {
    capability: 'Open-Ended Generative LLM Solutions & Multimodal Image OCR',
    mode: 'Optional Internet / Self-Hosted',
    engine: 'Ollama / vLLM or Server-Side API Proxy',
    honest_note: 'No large language model is claimed to run natively inside an Android browser without a connected inference server or API.',
  },
];

/**
 * Part G: Built-in Reusable AI Tools with typed inputs, permissions, logic, and automated test cases.
 */
export function buildBuiltinAITools(): AIToolDefinition[] {
  return [
    {
      id: 'tool_chapter_classifier',
      name: 'JEE Chapter & Topic Classifier',
      description: 'Classifies a raw question stem into Subject, likely Chapter, and Question Type using deterministic keyword cues.',
      category: 'Classifier',
      input_fields: [
        { name: 'question_text', type: 'string', required: true, default_value: 'A solid sphere rolls without slipping down a 45 degree incline.', description: 'Raw question statement' },
      ],
      code: `const text = String(input?.question_text ?? '').toLowerCase();
let subject = 'Physics';
let chapter = 'General Mechanics';
if (/\\b(ph|molar|gibbs|nernst|kinetics|balance|carbocation|enthalpy|entropy)\\b/.test(text)) {
  subject = 'Chemistry';
  chapter = /\\b(gibbs|enthalpy|entropy)\\b/.test(text) ? 'Chemical Thermodynamics' : /\\b(kinetics|half-life)\\b/.test(text) ? 'Chemical Kinetics' : 'Physical Chemistry';
} else if (/\\b(quadratic|integral|derivative|matrix|determinant|am-gm|vector)\\b/.test(text)) {
  subject = 'Mathematics';
  chapter = /\\bintegral\\b/.test(text) ? 'Definite Integration' : /\\bquadratic\\b/.test(text) ? 'Quadratic Equations' : 'Algebra & Calculus';
} else if (/\\b(rolling|sphere|torque|inertia)\\b/.test(text)) {
  subject = 'Physics';
  chapter = 'Rotational Mechanics';
} else if (/\\b(carnot|isothermal|adiabatic)\\b/.test(text)) {
  subject = 'Physics';
  chapter = 'Thermodynamics';
}
const question_type = /\\b(prove|derive)\\b/.test(text) ? 'Subjective' : /\\b(find|calculate|determine)\\b/.test(text) ? 'Numerical' : 'Conceptual';
return { subject, chapter, question_type, offline_verified: true };`,
      output_format: 'json',
      permissions: ['pure_math', 'read_knowledge'],
      test_cases: [
        {
          id: 'tc_cls_1',
          name: 'Rolling sphere -> Physics / Rotational Mechanics',
          input_json: '{"question_text":"Find minimum friction for a solid sphere rolling on an incline."}',
          expected_substring: 'Rotational Mechanics',
        },
        {
          id: 'tc_cls_2',
          name: 'Gibbs free energy -> Chemistry / Chemical Thermodynamics',
          input_json: '{"question_text":"Calculate Gibbs free energy change from enthalpy."}',
          expected_substring: 'Chemical Thermodynamics',
        },
      ],
      enabled: true,
      is_builtin: true,
      updated_at: SEED_TS,
    },
    {
      id: 'tool_numerical_evaluator',
      name: 'Numerical Tolerance Evaluator',
      description: 'Grades numerical JEE answers with configurable absolute/percentage tolerance and flags unit/sign mismatches.',
      category: 'Evaluator',
      input_fields: [
        { name: 'submitted', type: 'number', required: true, default_value: '0.286', description: 'Student submitted numerical answer' },
        { name: 'expected', type: 'number', required: true, default_value: '0.2857', description: 'Verified reference answer' },
        { name: 'tolerance', type: 'number', required: false, default_value: '0.01', description: 'Allowed absolute tolerance' },
      ],
      code: `const sub = Number(input?.submitted);
const exp = Number(input?.expected);
const tol = Number(input?.tolerance ?? 0.01);
if (!Number.isFinite(sub) || !Number.isFinite(exp)) {
  return { correct: false, diagnosis: 'Invalid numerical input.' };
}
const diff = Math.abs(sub - exp);
const signFlip = sub !== 0 && Math.abs(sub + exp) <= tol;
const factor1000 = exp !== 0 && (Math.abs(sub / exp - 1000) < 0.05 || Math.abs(exp / sub - 1000) < 0.05);
return {
  correct: diff <= tol,
  absolute_error: math.round(diff, 6),
  diagnosis: diff <= tol ? 'Within tolerance' : signFlip ? 'Likely sign-convention error' : factor1000 ? 'Likely 1000x unit mismatch (kJ vs J or mm vs m)' : 'Numerical mismatch',
};`,
      output_format: 'json',
      permissions: ['pure_math'],
      test_cases: [
        {
          id: 'tc_eval_1',
          name: 'Accepts 0.286 for 0.2857 within 0.01',
          input_json: '{"submitted":0.286,"expected":0.2857,"tolerance":0.01}',
          expected_substring: '"correct":true',
        },
        {
          id: 'tc_eval_2',
          name: 'Detects sign-convention flip',
          input_json: '{"submitted":20,"expected":-20,"tolerance":0.01}',
          expected_substring: 'sign-convention',
        },
      ],
      enabled: true,
      is_builtin: true,
      updated_at: SEED_TS,
    },
    {
      id: 'tool_repeated_comparator',
      name: 'Repeated Question Structural Comparator',
      description: 'Compares two question stems via normalized Jaccard overlap and separates Exact/Near duplicates from distinct concept variations.',
      category: 'Utility',
      input_fields: [
        { name: 'q1', type: 'string', required: true, default_value: 'Find acceleration of solid sphere rolling down 30 degree incline', description: 'First question' },
        { name: 'q2', type: 'string', required: true, default_value: 'Find acceleration of solid sphere rolling down 45 degree incline', description: 'Second question' },
      ],
      code: `const clean = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\\s]/g, ' ').replace(/\\s+/g, ' ').trim();
const norm = (s) => clean(s).split(' ').filter((w) => w.length >= 2);
const c1 = clean(input?.q1);
const c2 = clean(input?.q2);
const s1 = new Set(norm(c1));
const s2 = new Set(norm(c2));
let inter = 0;
for (const w of s1) if (s2.has(w)) inter++;
const union = s1.size + s2.size - inter;
const sim = union ? math.round((inter / union) * 100, 1) : 0;
const relation = c1 && c1 === c2 ? 'Exact duplicate' : sim >= 72 ? 'Near duplicate' : sim >= 35 ? 'Same concept, different structure' : 'Distinct problem';
return { similarity_pct: sim, relation, shared_tokens: inter };`,
      output_format: 'json',
      permissions: ['pure_math', 'read_questions'],
      test_cases: [
        {
          id: 'tc_cmp_1',
          name: 'Detects angle-swap near duplicate',
          input_json: '{"q1":"Find acceleration of solid sphere rolling down 30 degree incline","q2":"Find acceleration of solid sphere rolling down 45 degree incline"}',
          expected_substring: 'Near duplicate',
        },
      ],
      enabled: true,
      is_builtin: true,
      updated_at: SEED_TS,
    },
    {
      id: 'tool_weekly_pace',
      name: 'Weekly Target & Revision Pace Calculator',
      description: 'Computes required daily pace, achievement percentage, extra questions, and overdue revision priority.',
      category: 'Analytics',
      input_fields: [
        { name: 'target', type: 'number', required: true, default_value: '300', description: 'Weekly question target' },
        { name: 'completed', type: 'number', required: true, default_value: '345', description: 'Completed unique questions' },
        { name: 'days_left', type: 'number', required: false, default_value: '2', description: 'Days remaining in week' },
      ],
      code: `const target = Math.max(1, Number(input?.target ?? 100));
const completed = Math.max(0, Number(input?.completed ?? 0));
const daysLeft = Math.max(1, Number(input?.days_left ?? 1));
const pct = math.round((completed / target) * 100, 1);
const remaining = Math.max(0, target - completed);
const extra = Math.max(0, completed - target);
return {
  achievement_pct: pct,
  remaining,
  extra,
  required_daily_pace: remaining > 0 ? Math.ceil(remaining / daysLeft) : 0,
  status: completed >= target ? 'Achieved' : 'In Progress',
};`,
      output_format: 'json',
      permissions: ['pure_math', 'read_analytics'],
      test_cases: [
        {
          id: 'tc_pace_1',
          name: '345 of 300 -> 115% and Extra 45',
          input_json: '{"target":300,"completed":345,"days_left":1}',
          expected_substring: '"extra":45',
        },
      ],
      enabled: true,
      is_builtin: true,
      updated_at: SEED_TS,
    },
    {
      id: 'tool_solution_comparator',
      name: 'Two-Solution Efficiency Comparator',
      description: 'Compares a standard solution and an alternative method by step count, algebraic density, and exam-clock suitability.',
      category: 'Utility',
      input_fields: [
        { name: 'method_a_steps', type: 'number', required: true, default_value: '6', description: 'Step count of Method A' },
        { name: 'method_b_steps', type: 'number', required: true, default_value: '3', description: 'Step count of Method B' },
      ],
      code: `const a = Number(input?.method_a_steps ?? 5);
const b = Number(input?.method_b_steps ?? 3);
const faster = b < a ? 'Method B' : a < b ? 'Method A' : 'Tie';
const saved = Math.abs(a - b);
return {
  recommended_under_exam_clock: faster,
  steps_saved: saved,
  recommendation: faster === 'Tie' ? 'Both methods have equal length; prefer the one with clearer dimensional check.' : faster + ' saves ' + saved + ' intermediate step(s), lowering arithmetic slip risk.',
};`,
      output_format: 'json',
      permissions: ['pure_math'],
      test_cases: [
        {
          id: 'tc_sol_1',
          name: 'Prefers 3-step shortcut over 6-step standard',
          input_json: '{"method_a_steps":6,"method_b_steps":3}',
          expected_substring: 'Method B',
        },
      ],
      enabled: true,
      is_builtin: true,
      updated_at: SEED_TS,
    },
  ];
}

export function buildInitialStudioData(): {
  projects: StudioProjectRecord[];
  files: StudioFileRecord[];
} {
  const projects: StudioProjectRecord[] = [
    {
      id: 'proj_jee_physics_tools',
      name: 'JEE Physics & Olympiad Solvers',
      description: 'Custom deterministic JavaScript solver modules and reusable QIE tools for Mechanics, Electrodynamics, and Optics.',
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
    {
      id: 'proj_math_heuristics',
      name: 'JEE Math Custom Tools',
      description: 'User-built calculators for Conic Sections, Progressions, and Numerical Verification.',
      created_at: SEED_TS,
      updated_at: SEED_TS,
    },
  ];

  const files: StudioFileRecord[] = [
    {
      id: 'file_atwood_tool',
      project_id: 'proj_jee_physics_tools',
      folder: 'solvers/mechanics',
      name: 'atwood_machine_solver.js',
      language: 'javascript',
      is_registered_tool: true,
      tool_name: 'custom_atwood_solver',
      tool_description: 'Computes acceleration & string tension for an ideal two-mass Atwood machine.',
      content: `// Q-FORGE Custom Solver Tool: Ideal Two-Mass Atwood Machine
// Runs inside an isolated Web Worker sandbox with hard timeout protection.

function run(input) {
  const m1 = Number(input?.m1 ?? 3);
  const m2 = Number(input?.m2 ?? 5);
  const g = Number(input?.g ?? 9.8);

  if (m1 <= 0 || m2 <= 0 || g <= 0) {
    return { verified: false, error: 'Masses and g must be positive numbers.' };
  }

  const acceleration = Math.abs(m2 - m1) * g / (m1 + m2);
  const tension = (2 * m1 * m2 * g) / (m1 + m2);

  // Independent check: heavier mass equation m_heavy * (g - a) === T
  const heavy = Math.max(m1, m2);
  const tensionCheck = heavy * (g - acceleration);
  const residual = Math.abs(tension - tensionCheck);

  return {
    tool: 'custom_atwood_solver',
    inputs: { m1, m2, g },
    acceleration_m_s2: Number(acceleration.toFixed(4)),
    tension_N: Number(tension.toFixed(4)),
    verification_residual: Number(residual.toExponential(2)),
    verified: residual < 1e-9,
  };
}

return run(input);
`,
      revisions: [],
      updated_at: SEED_TS,
    },
    {
      id: 'file_elastic_collision_tool',
      project_id: 'proj_jee_physics_tools',
      folder: 'solvers/mechanics',
      name: 'elastic_collision_1d.ts',
      language: 'typescript',
      is_registered_tool: true,
      tool_name: 'custom_1d_collision',
      tool_description: 'Computes post-collision velocities in 1D elastic/inelastic head-on collision and verifies momentum & KE.',
      content: `// Q-FORGE TypeScript Tool: 1D Head-On Collision (with restitution e)
function run(input: any) {
  const m1: number = Number(input?.m1 ?? 2);
  const u1: number = Number(input?.u1 ?? 6);
  const m2: number = Number(input?.m2 ?? 4);
  const u2: number = Number(input?.u2 ?? 0);
  const e: number = Number(input?.e ?? 1);

  const v1 = ((m1 - e * m2) * u1 + (1 + e) * m2 * u2) / (m1 + m2);
  const v2 = ((m2 - e * m1) * u2 + (1 + e) * m1 * u1) / (m1 + m2);

  const pBefore = m1 * u1 + m2 * u2;
  const pAfter = m1 * v1 + m2 * v2;
  const keBefore = 0.5 * m1 * u1 * u1 + 0.5 * m2 * u2 * u2;
  const keAfter = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;

  return {
    v1_m_s: Number(v1.toFixed(4)),
    v2_m_s: Number(v2.toFixed(4)),
    momentum_conserved: Math.abs(pBefore - pAfter) < 1e-9,
    ke_loss_J: Number((keBefore - keAfter).toFixed(4)),
    verified: Math.abs(pBefore - pAfter) < 1e-9,
  };
}

return run(input);
`,
      revisions: [],
      updated_at: SEED_TS,
    },
    {
      id: 'file_conic_eccentricity',
      project_id: 'proj_math_heuristics',
      folder: 'solvers/conics',
      name: 'conic_eccentricity.js',
      language: 'javascript',
      is_registered_tool: true,
      tool_name: 'custom_conic_analyzer',
      tool_description: 'Computes eccentricity, foci, and latus rectum for an ellipse or hyperbola from semi-axes a and b.',
      content: `// Q-FORGE Custom Math Tool: Ellipse & Hyperbola Eccentricity
function run(input) {
  const type = String(input?.type ?? 'ellipse').toLowerCase();
  const a = Number(input?.a ?? 5);
  const b = Number(input?.b ?? 3);

  if (a <= 0 || b <= 0) {
    return { verified: false, error: 'Semi-axes a and b must be positive.' };
  }

  if (type === 'hyperbola') {
    const e = Math.sqrt(1 + (b * b) / (a * a));
    return {
      conic: 'Hyperbola (x^2/a^2 - y^2/b^2 = 1)',
      eccentricity: Number(e.toFixed(4)),
      foci: \`(±\${(a * e).toFixed(3)}, 0)\`,
      latus_rectum: Number(((2 * b * b) / a).toFixed(4)),
      verified: e > 1,
    };
  }

  const major = Math.max(a, b);
  const minor = Math.min(a, b);
  const e = Math.sqrt(1 - (minor * minor) / (major * major));
  return {
    conic: 'Ellipse',
    eccentricity: Number(e.toFixed(4)),
    foci_distance_from_center: Number((major * e).toFixed(4)),
    latus_rectum: Number(((2 * minor * minor) / major).toFixed(4)),
    verified: e >= 0 && e < 1,
  };
}

return run(input);
`,
      revisions: [],
      updated_at: SEED_TS,
    },
    {
      id: 'file_python_sympy_template',
      project_id: 'proj_jee_physics_tools',
      folder: 'python_backend',
      name: 'sympy_jee_verifier.py',
      language: 'python',
      is_registered_tool: false,
      tool_name: 'sympy_verifier_py',
      tool_description: 'Exportable Python / SymPy reference module for local or self-hosted symbolic JEE verification.',
      content: `# Q-FORGE Python Module (Exportable for Local Python / Self-Hosted Server)
# Note: Browser Web Worker executes JS/TS offline; run Python modules on your local Python runtime.

from math import sin, cos, radians

def rolling_incline_verify(theta_deg: float, shape_factor: float = 0.4, g: float = 9.8) -> dict:
    """Computes pure rolling acceleration and minimum static friction coefficient."""
    theta = radians(theta_deg)
    a = (g * sin(theta)) / (1.0 + shape_factor)
    mu_min = (shape_factor / (1.0 + shape_factor)) * (sin(theta) / cos(theta))
    return {
        "acceleration_m_s2": round(a, 4),
        "mu_min": round(mu_min, 4),
        "verified": 0.0 <= mu_min <= 1.0,
    }

if __name__ == "__main__":
    print(rolling_incline_verify(45.0, shape_factor=2/5))
`,
      revisions: [],
      updated_at: SEED_TS,
    },
  ];

  return { projects, files };
}
