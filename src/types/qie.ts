import type { DifficultyLevel, ExamType, QuestionType } from './qforge';

export type AIInferenceMode =
  | 'non_generative_qie'
  | 'local_ai'
  | 'self_hosted_ai'
  | 'external_api';

export type KnowledgeSourcePriority =
  | 1 // Official syllabus & exam info
  | 2 // NCERT & foundational material
  | 3 // User-supplied books & coaching modules
  | 4 // User personal notes
  | 5 // Verified question solutions
  | 6; // AI-generated supplementary explanations

export type SyllabusCoverageStatus =
  | 'verified_solver'
  | 'formula_and_concepts'
  | 'syllabus_mapped';

export interface KnowledgeFormula {
  id: string;
  name: string;
  latex: string;
  variables: string;
  conditions_and_limitations: string;
  derivation_summary?: string;
}

export interface KnowledgeWorkedExample {
  id: string;
  title: string;
  statement: string;
  solution_steps: string[];
  final_answer: string;
  source_citation: string;
}

export interface KnowledgeConceptNode {
  id: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic?: string;
  title: string;
  coverage_status: SyllabusCoverageStatus;
  exam_relevance: ('JEE Main' | 'JEE Advanced' | 'Physics Olympiad')[];
  is_olympiad_enrichment?: boolean;
  definition: string;
  core_principles: string[];
  theorems: string[];
  formulas: KnowledgeFormula[];
  derivation_outline: string;
  worked_examples: KnowledgeWorkedExample[];
  common_mistakes: string[];
  prerequisite_ids: string[];
  next_concept_ids: string[];
  related_concept_ids: string[];
  keywords: string[];
  source_priority: KnowledgeSourcePriority;
  source_citation: string;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeResourceDocument {
  id: string;
  title: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'General';
  chapter?: string;
  source_priority: KnowledgeSourcePriority;
  source_type:
    | 'official_syllabus'
    | 'ncert'
    | 'reference_book'
    | 'coaching_module'
    | 'personal_notes'
    | 'pdf_text'
    | 'handwritten_notes'
    | 'formula_sheet'
    | 'pyq_collection'
    | 'solutions'
    | 'personal_research';
  author_or_publisher: string;
  filename?: string;
  raw_content: string;
  chunks: {
    id: string;
    heading: string;
    page_ref?: string;
    text: string;
    keywords: string[];
    semantic_vector?: number[];
  }[];
  linked_concept_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface QIEComponentDescriptor {
  index: number;
  id: string;
  name: string;
  layer: 'Q-FORGE Core' | 'Q-FORGE Intelligence Engine' | 'Q-FORGE Knowledge Engine' | 'Q-FORGE AI Studio';
  responsibility: string;
  offline_capable: boolean;
  status: 'operational' | 'hybrid_optional_online';
}

export interface ExtractedQuantity {
  symbol: string;
  value: number;
  unit: string;
  raw: string;
}

export interface QuestionIdentification {
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic: string;
  difficulty: DifficultyLevel;
  question_type: QuestionType;
  exam_level: ExamType;
  prerequisites: string[];
  matched_concept_ids: string[];
  given_items: string[];
  required_items: string[];
  extracted_quantities: ExtractedQuantity[];
  detected_expressions: string[];
}

export interface AlternativeApproach {
  method_type: 'Standard' | 'Short' | 'Conceptual' | 'Mathematical' | 'Graphical' | 'Advanced';
  title: string;
  steps: string[];
  when_useful: string;
}

export interface VerificationReport {
  verified: boolean;
  checks_passed: string[];
  warnings: string[];
  inconsistencies: string[];
  dimensional_check?: string;
  independent_check_method?: string;
}

export interface ConfidenceEstimate {
  score: number; // 0..100
  band: 'High' | 'Moderate' | 'Low' | 'Abstained';
  can_solve_reliably_offline: boolean;
  reasons: string[];
  limitations: string[];
}

export interface PlotPoint {
  x: number;
  y: number;
}

export interface GeneratedVariationItem {
  id: string;
  variation_type:
    | 'Basic conceptual'
    | 'Same-concept'
    | 'Calculation'
    | 'Multi-concept'
    | 'JEE Main-level'
    | 'JEE Advanced-level'
    | 'Olympiad-style';
  statement: string;
  question_type: QuestionType;
  difficulty: DifficultyLevel;
  correct_answer: string;
  solution_steps: string[];
  minimum_knowledge_needed: string[];
  consistency_checked: boolean;
  consistency_note: string;
  ai_generated_label: 'AI-Generated Variation (Not an Official PYQ)';
}

export interface AgentMessage {
  agent_id: string;
  agent_name: string;
  role: string;
  summary: string;
  duration_ms: number;
  used_tools: string[];
}

export interface QIEAnalysisResult {
  request_id: string;
  question_text: string;
  inference_mode_used: AIInferenceMode;
  engine_version: string;
  latency_ms: number;
  workflow_trace: { step: number; name: string; detail: string; status: 'done' | 'partial' | 'abstained' }[];
  agents_invoked: AgentMessage[];
  tools_used: string[];

  // Section 21 A-G
  identification: QuestionIdentification;
  concept_explanation: {
    fundamental_concept: string;
    why_it_applies: string;
    principles: string[];
    definitions: string[];
    formulas: KnowledgeFormula[];
    source_citations: string[];
  };
  solution: {
    solved: boolean;
    strategy: string[];
    steps: string[];
    derivations: string[];
    calculations: string[];
    final_answer: string;
    units: string;
    verification: VerificationReport;
    abstention_explanation?: string;
  };
  alternative_approaches: AlternativeApproach[];
  hidden_concepts: {
    hidden_ideas: string[];
    indirect_applications: string[];
    assumptions: string[];
    tricky_conditions: string[];
    common_misconceptions: string[];
    key_observations: string[];
  };
  exam_intelligence: {
    why_challenging: string;
    skills_tested: string[];
    typical_mistake: string;
    recognition_cues: string[];
    time_pressure_approach: string;
    generalizable_pattern: string;
  };
  related_learning: {
    important_formulas: string[];
    related_concepts: string[];
    prerequisite_revision: string[];
    similar_patterns: string[];
    revision_notes: string[];
    graph_plot?: {
      expression: string;
      x_label: string;
      y_label: string;
      points: PlotPoint[];
    };
  };
  confidence: ConfidenceEstimate;
  knowledge_citations: { title: string; priority: KnowledgeSourcePriority; citation: string }[];
  created_at: string;
}

export interface SpecialistAgentRecord {
  id: string;
  name: string;
  role: string;
  subject_scope: 'All' | 'Physics' | 'Chemistry' | 'Mathematics' | 'System';
  description: string;
  system_instructions: string;
  allowed_tools: string[];
  trigger_keywords: string[];
  enabled: boolean;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudioFileRecord {
  id: string;
  project_id: string;
  folder?: string;
  name: string;
  language: 'javascript' | 'typescript' | 'python' | 'json' | 'markdown';
  content: string;
  is_registered_tool?: boolean;
  tool_name?: string;
  tool_description?: string;
  revisions?: StudioFileRevision[];
  updated_at: string;
}

export interface StudioProjectRecord {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface ModelExecutionLog {
  id: string;
  timestamp: string;
  task: string;
  mode: AIInferenceMode;
  duration_ms: number;
  success: boolean;
  tokens?: number;
  message: string;
}

export interface AIModelConfigRecord {
  id: string; // 'default_ai_config'
  default_mode: AIInferenceMode;
  fallback_mode?: AIInferenceMode;
  max_retries?: number;
  self_hosted_url: string;
  self_hosted_model: string;
  self_hosted_api_key_header: string;
  local_model_name: string;
  task_routing: {
    mathematics: AIInferenceMode;
    physics: AIInferenceMode;
    chemistry: AIInferenceMode;
    ocr: AIInferenceMode;
    analytics: AIInferenceMode;
    question_search: AIInferenceMode;
    classification?: AIInferenceMode;
  };
  disabled_component_ids?: string[];
  provider_health?: Partial<Record<AIInferenceMode, ProviderHealthState>>;
  recent_logs: ModelExecutionLog[];
  updated_at: string;
}

export interface BenchmarkQuestionCase {
  id: string;
  title: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  exam_level: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';
  question_type: QuestionType;
  difficulty: DifficultyLevel;
  statement: string;
  expected_answer: string;
  expected_numeric?: number;
  tolerance?: number;
  expected_abstention?: boolean; // Tests honesty: should NOT fabricate an answer!
  expected_concept_keyword: string;
}

export interface BenchmarkCaseResult {
  case_id: string;
  title: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  exam_level: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';
  passed_answer: boolean;
  passed_classification: boolean;
  passed_retrieval: boolean;
  passed_math_validity: boolean;
  hallucinated: boolean;
  abstained: boolean;
  predicted_answer: string;
  expected_answer: string;
  confidence: number;
  latency_ms: number;
}

export interface BenchmarkRunRecord {
  id: string;
  engine_version: string;
  run_at: string;
  total_cases: number;
  answer_accuracy_pct: number;
  solution_validity_pct: number;
  math_accuracy_pct: number;
  classification_accuracy_pct: number;
  retrieval_accuracy_pct: number;
  hallucination_rate_pct: number;
  failure_rate_pct: number;
  avg_latency_ms: number;
  by_exam_level: {
    exam_level: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';
    total: number;
    passed: number;
    accuracy_pct: number;
  }[];
  results: BenchmarkCaseResult[];
}

export interface ProfessorSessionRecord {
  id: string;
  title: string;
  concept_id?: string;
  question_text: string;
  last_analysis: QIEAnalysisResult;
  messages: {
    id: string;
    sender: 'user' | 'professor';
    text: string;
    timestamp: string;
    action_tag?: string;
  }[];
  updated_at: string;
}

export type DashboardWidgetId =
  | 'hero_focus'
  | 'kpi_summary'
  | 'active_targets'
  | 'quick_actions'
  | 'priority_queue'
  | 'subject_performance'
  | 'weak_topics'
  | 'recent_tests';

export interface DashboardLayoutConfig {
  order: DashboardWidgetId[];
  hidden: DashboardWidgetId[];
}

// ============================================================
// JEE KNOWLEDGE & AI TRAINING DATASET TYPES (PARTS 1–9)
// ============================================================

export type ExamTierTag = 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';

export interface SyllabusHierarchyNode {
  id: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic: string;
  concept: string;
  prerequisites: string[];
  cross_topic_links: string[];
  exam_tiers: ExamTierTag[];
  coverage_status: SyllabusCoverageStatus;
  concept_card?: {
    precise_definition: string;
    intuitive_explanation: string;
    mathematical_formulation: string;
    physical_interpretation: string;
    important_formulas: string[];
    formula_derivation: string;
    conditions_of_applicability: string;
    limitations: string;
    common_misconceptions: string[];
    typical_exam_applications: string[];
    advanced_applications: string[];
  };
}

export type DatasetSourceType =
  | 'Original_Practice'
  | 'Verified_Practice'
  | 'Official_PYQ_User_Entered'
  | 'User_Coaching_Module'
  | 'User_Reference_Book'
  | 'AI_Generated';

export type DatasetVerificationStatus = 'Verified' | 'Pending' | 'Uncertain' | 'Rejected';

export type DatasetCopyrightStatus =
  | 'Original'
  | 'Public_Exam_Metadata_Only'
  | 'User_Personal_Study_Only'
  | 'AI_Generated_Original';

export interface JEEDatasetRecord {
  id: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic?: string;
  exam_level: ExamTierTag;
  exam_year?: number | null;
  difficulty: 'Foundation' | 'Moderate' | 'Advanced' | 'Olympiad';
  source_type: DatasetSourceType;
  source_reference: string | null;
  question_type: 'MCQ_Single' | 'MCQ_Multi' | 'Numerical' | 'Integer' | 'Subjective';
  question: string;
  concepts: string[];
  prerequisites: string[];
  solution_steps: string[];
  alternative_methods: string[];
  final_answer: string;
  units?: string;
  verification_status: DatasetVerificationStatus;
  common_mistakes: string[];
  learning_objectives: string[];
  related_concepts: string[];
  copyright_status: DatasetCopyrightStatus;
  // Part 7: Structured AI Reasoning fields
  reasoning?: {
    problem_interpretation: string;
    possible_approaches: string[];
    selected_approach_justification: string;
    verification_method: string;
    limitations: string;
  };
  // Part 15 & 16: Strict dataset split separation (never mix hidden_test into train)
  dataset_split?: 'train' | 'validation' | 'hidden_test';
  created_at?: string;
  updated_at?: string;
}

export interface AITeachingExampleRecord {
  id: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  concept_name: string;
  exam_level: ExamTierTag;
  beginner_explanation: string;
  prerequisite_diagnosis: string[];
  conceptual_explanation: string;
  guided_example: {
    statement: string;
    walkthrough: string[];
    answer: string;
  };
  graduated_hints: [string, string, string];
  independent_practice_prompt: string;
  error_diagnosis_case: {
    student_wrong_step: string;
    root_misconception: string;
    corrective_guidance: string;
  };
  advanced_explanation: string;
  delayed_revision_prompt: string;
  mastery_evaluation_criteria: string[];
  verification_status: 'Verified' | 'Pending';
}

export type PatternRelationClass =
  | 'Exact duplicate'
  | 'Near duplicate'
  | 'Same concept, different structure'
  | 'Same underlying mathematical pattern'
  | 'Multi-concept variation';

export interface DatasetPatternMatch {
  id: string;
  record_a_id: string;
  record_b_id: string;
  record_a_preview: string;
  record_b_preview: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  relation_class: PatternRelationClass;
  similarity_score: number;
  shared_concepts: string[];
  rationale: string;
}

export interface DatasetQualityIssue {
  record_id: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface DatasetQualityReport {
  total_records: number;
  accepted_count: number;
  pending_count: number;
  duplicate_count: number;
  rejected_count: number;
  ai_generated_count: number;
  verified_pct: number;
  issues: DatasetQualityIssue[];
  record_verdicts: Record<string, 'Accepted' | 'Pending' | 'Duplicate' | 'Rejected'>;
}

// ============================================================
// AI STUDIO EXTENSIONS (CODE HISTORY, TOOL BUILDER, CONTROL CENTER)
// ============================================================

export interface StudioFileRevision {
  id: string;
  saved_at: string;
  note: string;
  content: string;
}

export interface AIToolInputField {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'json';
  required: boolean;
  default_value: string;
  description: string;
}

export interface AIToolTestCase {
  id: string;
  name: string;
  input_json: string;
  expected_substring: string;
}

export type AIToolPermission =
  | 'pure_math'
  | 'read_questions'
  | 'read_analytics'
  | 'read_knowledge';

export interface AIToolDefinition {
  id: string;
  name: string;
  description: string;
  category: 'Solver' | 'Classifier' | 'Evaluator' | 'Analytics' | 'Revision' | 'Utility';
  input_fields: AIToolInputField[];
  code: string;
  output_format: 'json' | 'text' | 'table';
  permissions: AIToolPermission[];
  test_cases: AIToolTestCase[];
  enabled: boolean;
  is_builtin: boolean;
  updated_at: string;
}

export interface ProviderHealthState {
  provider: AIInferenceMode;
  consecutive_failures: number;
  circuit_open: boolean;
  last_error?: string;
  last_checked_at?: string;
  tokens_used: number;
  total_calls: number;
  avg_latency_ms: number;
}

// ============================================================
// YODHA KNOWLEDGE INTELLIGENCE, BOOK HIERARCHY & VERIFICATION CENTRE (PARTS 7–12, 19)
// ============================================================

export type VerificationWorkflowStatus =
  | 'Uploaded'
  | 'Processing'
  | 'Extracted'
  | 'AI Classified'
  | 'Needs Review'
  | 'Verified'
  | 'Rejected'
  | 'Duplicate';

export interface DetectedBookHierarchy {
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'General';
  book_title: string;
  author: string;
  edition?: string;
  volume?: string;
  chapter?: string;
  exercise?: string;
  section?: string;
  needs_review_fields: string[];
  confidence_estimate: number; // 0..100 estimate, never a guarantee
}

export interface DocumentPageRecord {
  page_number: number;
  text: string;
  char_count: number;
  is_scanned_candidate: boolean;
  preview_data_url?: string;
}

export interface UploadedBookDocumentRecord {
  id: string;
  filename: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_hash: string;
  page_count: number;
  pages_processed: number;
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'General';
  hierarchy: DetectedBookHierarchy;
  pages: DocumentPageRecord[];
  processing_status: 'Uploaded' | 'Processing' | 'Extracted' | 'Needs Review' | 'Completed' | 'Failed';
  processing_history: { timestamp: string; stage: string; detail: string }[];
  error_report?: string;
  extracted_question_count: number;
  extracted_concept_count: number;
  copyright_private_only: boolean;
  linked_resource_id?: string;
  created_at: string;
  updated_at: string;
}

export interface VerificationQualityChecks {
  ocr_accuracy: 'pass' | 'warning' | 'needs_review';
  math_notation: 'pass' | 'warning';
  subject_classification: 'pass' | 'needs_review';
  chapter_classification: 'pass' | 'needs_review';
  source_metadata: 'pass' | 'needs_review';
  pyq_metadata: 'not_pyq' | 'detected' | 'needs_review';
  unit_consistency: 'pass' | 'warning';
  duplicate_status: 'unique' | 'near_duplicate' | 'exact_duplicate';
  notes: string[];
}

export interface VerificationAuditEntry {
  timestamp: string;
  actor: 'YODHA Engine' | 'User';
  action: string;
  changes_summary: string;
}

export interface VerificationQueueItem {
  id: string;
  document_id: string;
  document_name: string;
  item_kind: 'question' | 'concept';
  status: VerificationWorkflowStatus;
  confidence_estimate: number; // Estimate only, never a guarantee
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic: string;
  concept_tags: string[]; // Multi-concept tagging (Part 7C & 8E)
  difficulty: DifficultyLevel;
  question_type: QuestionType;
  statement: string;
  options?: string[];
  answer?: string;
  solution_excerpt?: string;
  // Book hierarchy preservation (Part 7B)
  book_title?: string;
  author?: string;
  edition?: string;
  volume?: string;
  book_chapter?: string;
  exercise?: string;
  section?: string;
  page_number?: number;
  question_number?: string;
  // PYQ metadata (Part 8A–D)
  is_pyq: boolean;
  pyq_exam?: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';
  pyq_year?: number | null;
  pyq_session?: string;
  pyq_shift?: string;
  pyq_paper?: string;
  pyq_question_number?: string;
  // Source verification & OCR fallback (Part 9 & 11)
  source_excerpt: string;
  source_image_data_url?: string;
  ocr_uncertain: boolean;
  content_hash: string;
  duplicate_of_code?: string;
  duplicate_similarity_pct?: number;
  quality_checks: VerificationQualityChecks;
  audit_history: VerificationAuditEntry[];
  published_question_id?: string;
  published_concept_id?: string;
  created_at: string;
  updated_at: string;
}

// ============================================================
// YODHA EXTERNAL AI PROVIDER CENTRE, AI CHAT & DIAGRAM INTELLIGENCE (V6)
// ============================================================

export type ExternalProviderType =
  | 'gemini'
  | 'openai'
  | 'claude'
  | 'openai_compatible'
  | 'local_llm'
  | 'self_hosted';

export type ProviderConnectionStatus =
  | 'untested'
  | 'connected'
  | 'error'
  | 'disabled';

/**
 * Safe client-facing provider summary.
 * Secret API keys NEVER live in frontend state, localStorage, or IndexedDB —
 * they remain strictly on the backend server vault / process.env.
 */
export interface ExternalProviderRecord {
  id: string;
  name: string;
  providerType: ExternalProviderType;
  baseUrl?: string;
  defaultModel: string;
  availableModels: string[];
  enabled: boolean;
  hasApiKey: boolean;
  maskedKeyPreview: string | null;
  keySource: 'env' | 'session_vault' | 'none';
  connectionStatus: ProviderConnectionStatus;
  lastConnectedAt: string | null;
  lastTestedAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
  lastModelsRefreshedAt?: string | null;
  discoveredModelCount?: number;
  supportsStreaming: boolean;
  supportsVision: boolean;
  requiresApiKey: boolean;
  updatedAt: string;
}

export type AIChatMode =
  | 'general'
  | 'solve'
  | 'concept_explain'
  | 'step_by_step'
  | 'alternative_methods'
  | 'graduated_hints'
  | 'mistake_analysis'
  | 'practice_generator';

export interface AIChatAttachment {
  id: string;
  type: 'image' | 'document' | 'question' | 'diagram';
  name: string;
  mimeType?: string;
  previewDataUrl?: string;
  textContent?: string;
  questionId?: string;
  diagramId?: string;
}

export type ChatIntentCategory =
  | 'greeting_casual'
  | 'general_knowledge'
  | 'simple_math'
  | 'advanced_math'
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'jee_problem'
  | 'olympiad_problem'
  | 'document_qa'
  | 'research'
  | 'summarization'
  | 'follow_up'
  | 'app_command'
  | 'ambiguous_unsupported';

export type ChatVerificationStatusLabel =
  | 'Answer generated'
  | 'Answer computationally checked'
  | 'Answer source-supported'
  | 'Answer independently verified';

export interface AIChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: AIChatMode;
  attachments?: AIChatAttachment[];
  // Explicit source attribution so deterministic tools, knowledge retrieval, local LLM, and external providers are never conflated
  providerId: string; // 'yodha_local' or external provider id
  providerLabel: string; // e.g., 'YODHA Computational Engine', 'YODHA Local LLM', or 'Google Gemini'
  modelUsed: string;
  isExternalAI: boolean;
  intentCategory?: ChatIntentCategory;
  sourceSystems?: string[]; // e.g., ['YODHA Computational Engine', 'YODHA Knowledge Retrieval']
  verificationStatusLabel?: ChatVerificationStatusLabel;
  knowledgeCitations?: string[];
  aborted?: boolean;
  error?: string;
  structuredError?: StructuredProviderError;
  fallbackNotice?: string;
  createdAt: string;
}

export interface AIChatConversation {
  id: string;
  title: string;
  folder: string;
  pinned: boolean;
  archived: boolean;
  activeProviderId: string; // 'yodha_local' or provider id
  activeModel: string;
  ragEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DiagramSubject = 'Physics' | 'Mathematics' | 'Chemistry';

export interface SavedDiagramRecord {
  id: string;
  title: string;
  subject: DiagramSubject;
  diagramKind: string;
  sourceType: 'auto_generated' | 'manual_canvas' | 'uploaded_annotated';
  svgMarkup?: string;
  pngDataUrl?: string;
  sourceQuestionId?: string | null;
  sourceQuestionText?: string;
  notToScaleNote: string;
  labelsJson?: string;
  linkedEntityType?: 'question' | 'concept' | 'solution' | 'note' | 'pyq' | 'chat';
  linkedEntityId?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================
// YODHA UNIVERSAL MODEL DISCOVERY, ROUTER & AI TRAINING LAB (V7)
// ============================================================

export type ModelLifecycleState =
  | 'active'
  | 'deprecated'
  | 'retired'
  | 'unavailable'
  | 'unknown';

export type ModelAvailabilityStatus =
  | 'discovered'
  | 'accessible'
  | 'tested_ok'
  | 'unsupported_operation'
  | 'permission_denied'
  | 'unavailable'
  | 'deprecated'
  | 'retired'
  | 'unknown';

export type CapabilityVerification = 'supported' | 'unsupported' | 'not_verified';

export interface DiscoveredModelCapabilities {
  textGeneration: CapabilityVerification;
  reasoning: CapabilityVerification;
  imageInput: CapabilityVerification;
  imageGeneration: CapabilityVerification;
  videoInput: CapabilityVerification;
  audioInput: CapabilityVerification;
  audioGeneration: CapabilityVerification;
  documentProcessing: CapabilityVerification;
  toolCalling: CapabilityVerification;
  structuredOutput: CapabilityVerification;
  embeddings: CapabilityVerification;
  streaming: CapabilityVerification;
}

export type ProviderErrorCategory =
  | 'auth_401'
  | 'permission_403'
  | 'not_found_404'
  | 'rate_limit_429'
  | 'server_5xx'
  | 'network'
  | 'invalid_config';

export interface StructuredProviderError {
  category: ProviderErrorCategory;
  httpStatus?: number;
  title: string;
  message: string;
  correctiveAction: string;
}

export interface DiscoveredModelRecord {
  /** Composite stable primary key: `${providerId}::${modelId}` */
  id: string;
  providerId: string;
  providerName: string;
  providerType: ExternalProviderType;
  modelId: string;
  displayName: string;
  family: string;
  description?: string;
  lifecycle: ModelLifecycleState;
  availabilityStatus: ModelAvailabilityStatus;
  capabilities: DiscoveredModelCapabilities;
  contextWindowTokens?: number;
  outputTokenLimit?: number;
  inputModalities: string[];
  outputModalities: string[];
  supportedMethods?: string[];
  isNew: boolean;
  isAvailable: boolean;
  firstDiscoveredAt: string;
  lastDiscoveredAt: string;
  lastTestedAt?: string | null;
  lastTestLatencyMs?: number | null;
  lastTestError?: StructuredProviderError | null;
  deprecationNote?: string | null;
}

export interface ProviderDiscoveryResult {
  providerId: string;
  providerName: string;
  providerType: ExternalProviderType;
  fetchedAt: string;
  models: DiscoveredModelRecord[];
  newModelIds: string[];
  removedModelIds: string[];
  pagesFetched: number;
  error?: StructuredProviderError;
}

export type RouterTaskCategory =
  | 'simple_concept'
  | 'difficult_jee'
  | 'advanced_math'
  | 'physics_solving'
  | 'chemistry_solving'
  | 'document_analysis'
  | 'diagram_generation'
  | 'coding'
  | 'analytics'
  | 'ocr';

export interface ModelRouterConfigRecord {
  id: string; // 'default_model_router'
  mode: 'manual' | 'auto';
  preferredProviderId: string; // 'yodha_local' or external provider id
  fallbackProviderId: string; // 'yodha_local' or external provider id
  allowFallbackWithDisclosure: boolean;
  periodicRefreshEnabled: boolean;
  periodicRefreshMinutes: number;
  favoriteModelKeys: string[]; // `${providerId}::${modelId}`
  defaultModelKey: string | null; // `${providerId}::${modelId}`
  taskOverrides: Partial<Record<RouterTaskCategory, { providerId: string; modelId?: string }>>;
  updatedAt: string;
}

export type TrainingPipelineKind =
  | 'knowledge_ingestion'
  | 'rag_indexing'
  | 'dataset_curation'
  | 'fine_tune_export'
  | 'fine_tune_api'
  | 'unseen_evaluation';

export interface TrainingPipelineJobRecord {
  id: string;
  kind: TrainingPipelineKind;
  title: string;
  status: 'completed' | 'running' | 'failed' | 'exported' | 'not_supported_locally';
  providerId?: string;
  baseModel?: string;
  externalJobId?: string;
  datasetSplitCounts?: {
    train: number;
    validation: number;
    test: number;
    rejected: number;
    duplicates: number;
  };
  metricsSummary?: Record<string, number | string>;
  notes: string;
  startedAt: string;
  completedAt?: string;
}

export type JEESpecialistId =
  | 'mathematics'
  | 'physics'
  | 'physical_chemistry'
  | 'organic_chemistry'
  | 'inorganic_chemistry'
  | 'jee_main_analyst'
  | 'jee_advanced_analyst'
  | 'olympiad_enrichment'
  | 'concept_explanation'
  | 'question_classification'
  | 'solution_verification'
  | 'mistake_analysis'
  | 'revision';

export interface StructuredTenStepSolve {
  question: string;
  routedSpecialists: {
    id: JEESpecialistId;
    name: string;
    role: 'primary' | 'supporting' | 'verifier';
    contribution: string;
  }[];
  steps: {
    stepNumber: number;
    title: string;
    detail: string;
    status: 'verified' | 'completed' | 'abstained';
  }[];
  solved: boolean;
  finalAnswer: string;
  units: string;
  confidencePct: number;
  citations: string[];
  professorHintOnlyMode: boolean;
}

export interface UnseenJEEBenchmarkCaseResult {
  caseId: string;
  category:
    | 'Unseen JEE Main'
    | 'Unseen JEE Advanced'
    | 'Multi-Concept'
    | 'Difficult Math'
    | 'Physics Numerical'
    | 'Chemistry Calculation'
    | 'Conceptual'
    | 'Novel Variation';
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  statement: string;
  expectedAnswer: string;
  predictedAnswer: string;
  answerCorrect: boolean;
  solutionCorrect: boolean;
  conceptIdentified: boolean;
  calculationCorrect: boolean;
  unitConsistent: boolean;
  explanationQualityScore: number; // 0..100
  retrievalRelevant: boolean;
  hallucinated: boolean;
  abstained: boolean;
  solvedIndependently: boolean;
  latencyMs: number;
}

export interface UnseenJEEBenchmarkSummary {
  id: string;
  runAt: string;
  engineVersion: string;
  totalCases: number;
  metrics: {
    answerAccuracyPct: number;
    solutionCorrectnessPct: number;
    conceptIdentificationPct: number;
    calculationCorrectnessPct: number;
    unitConsistencyPct: number;
    explanationQualityPct: number;
    retrievalRelevancePct: number;
    hallucinationRatePct: number;
    independentPerformancePct: number;
  };
  byCategory: {
    category: UnseenJEEBenchmarkCaseResult['category'];
    total: number;
    correct: number;
    abstained: number;
    accuracyPct: number;
  }[];
  results: UnseenJEEBenchmarkCaseResult[];
}



