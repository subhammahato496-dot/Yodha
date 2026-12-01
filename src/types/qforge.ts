import type { YodhaAnimationSettings } from '../theme/yodhaMotion';
import type { BackgroundPreferences } from '../theme/backgroundPreferences';

export type ExamType = 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad' | 'Practice Set';

export type QuestionType =
  | 'mcq_single'
  | 'mcq_multi'
  | 'numerical'
  | 'integer'
  | 'subjective'
  | 'assertion_reason'
  | 'match_column'
  | 'image_based';

export type DifficultyLevel = 'Foundation' | 'Moderate' | 'Challenging' | 'Olympiad';
export type VerificationStatus = 'verified' | 'user_created' | 'ai_unverified' | 'ocr_draft';

export type MasteryStage =
  | 'unseen'
  | 'attempted'
  | 'incorrect'
  | 'assisted_solved'
  | 'under_revision'
  | 'independent_solved'
  | 'retained'
  | 'mastered';

export type RevisionStatus = 'New' | 'Learning' | 'Weak' | 'Due' | 'Reattempted' | 'Mastered';

export type MistakeCategory =
  | 'Conceptual mistake'
  | 'Calculation mistake'
  | 'Formula mistake'
  | 'Misreading'
  | 'Silly mistake'
  | 'Time-management issue'
  | 'Guessing error'
  | 'Unresolved doubt'
  // Legacy v1 categories preserved for backward compatibility
  | 'Conceptual error'
  | 'Formula error'
  | 'Calculation error'
  | 'Logical error'
  | 'Interpretation error'
  | 'Strategy error'
  | 'Time-management error';

export type AssistanceLevel =
  | 'independent'
  | 'hint_1'
  | 'hint_2'
  | 'hint_3'
  | 'hint_4'
  | 'solution_viewed';

export type SourceClassification =
  | 'jee_main_pyq'
  | 'jee_advanced_pyq'
  | 'physics_olympiad'
  | 'normal_practice'
  | 'allen_module'
  | 'coaching_material'
  | 'ncert'
  | 'hc_verma'
  | 'cengage'
  | 'ie_irodov'
  | 'other_book'
  | 'custom';

export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type AttemptStatus = 'correct' | 'incorrect' | 'unanswered' | 'skipped';

export interface Subject {
  id: string;
  name: 'Physics' | 'Chemistry' | 'Mathematics';
  description: string;
  sort_order: number;
}

export interface Chapter {
  id: string;
  subject_id: string;
  name: string;
  syllabus_order: number;
  syllabus_version: string;
  is_olympiad_enrichment?: boolean;
}

export interface Topic {
  id: string;
  chapter_id: string;
  parent_topic_id: string | null;
  name: string;
  description: string;
}

export interface SourceRecord {
  id: string;
  name: string;
  source_type: 'practice_set' | 'official_exam' | 'textbook' | 'coaching_module' | 'personal_note' | 'ai_variation';
  classification?: SourceClassification;
  publication: string;
  year: number | null;
  attribution: string;
  // Detailed Book metadata
  book_name?: string;
  author?: string;
  edition?: string;
  volume?: string;
  book_chapter?: string;
  exercise?: string;
  question_number?: string;
  page_number?: string;
  // Detailed PYQ metadata
  exam_name?: string;
  exam_session?: string;
  exam_paper?: string;
  pyq_question_number?: string;
}

export interface QuestionOption {
  id: string;
  question_id: string;
  option_label: 'A' | 'B' | 'C' | 'D';
  option_content: string;
  option_order: number;
}

export interface QuestionAsset {
  id: string;
  question_id: string;
  asset_type: 'svg_diagram' | 'uploaded_image' | 'handwritten_work' | 'pdf_page' | 'ocr_original';
  local_data_url?: string;
  diagram_key?: string;
  caption?: string;
  sort_order?: number;
  metadata?: Record<string, string | number>;
}

export interface SolutionRecord {
  id: string;
  question_id: string;
  solution_type: 'primary' | 'alternative' | 'concept_note';
  title: string;
  solution_content: string;
  calculation_checks?: string;
  common_mistakes?: string;
  why_wrong_fails?: string;
  verified: boolean;
  contributor: string;
  provider?: string;
  model?: string;
  created_at: string;
}

export interface HintRecord {
  id: string;
  question_id: string;
  hint_level: 1 | 2 | 3 | 4;
  hint_content: string;
  source: 'verified' | 'ai_generated';
}

export interface QuestionAuditEntry {
  edited_at: string;
  summary: string;
  previous_text?: string;
}

export interface Question {
  id: string;
  code: string;
  subject_id: string;
  chapter_id: string;
  topic_id: string;
  subtopic?: string;
  source_id: string;
  // Denormalized immutable link to source details for fast filtering & analytics integrity
  source_classification?: SourceClassification;
  book_name?: string;
  author?: string;
  edition?: string;
  volume?: string;
  book_chapter?: string;
  exercise?: string;
  question_number?: string;
  page_number?: string;
  exam_session?: string;
  exam_paper?: string;
  pyq_question_number?: string;
  question_text: string;
  question_type: QuestionType;
  difficulty: DifficultyLevel;
  exam_type: ExamType;
  exam_year: number | null;
  /** For mcq_single / assertion_reason: 'A'; mcq_multi: 'A,C'; numerical/integer: '4.5'; match_column: 'A-2,B-1,C-4,D-3'; subjective: key summary */
  correct_answer: string;
  numerical_tolerance?: number;
  explanation_status: 'verified' | 'ai_only' | 'pending';
  verification_status: VerificationStatus;
  content_hash: string;
  is_bookmarked: boolean;
  is_important?: boolean;
  personal_notes?: string;
  is_variation_of?: string | null;
  diagram_key?: string | null;
  tags: string[];
  deleted_at: string | null;
  audit_trail: QuestionAuditEntry[];
  created_at: string;
  updated_at: string;
}

export interface AttemptStep {
  id: string;
  attempt_id: string;
  step_content: string;
  step_order: number;
  timestamp: string;
}

export interface AttemptRecord {
  id: string;
  user_id: string;
  question_id: string;
  attempt_number?: number;
  started_at: string;
  submitted_at: string;
  time_spent: number; // seconds
  answer_submitted: string;
  is_correct: boolean;
  is_partial?: boolean;
  status?: AttemptStatus;
  confidence_level?: ConfidenceLevel;
  mistake_category?: MistakeCategory;
  assistance_level: AssistanceLevel;
  hints_used: number[]; // e.g. [1, 2]
  attempt_mode: 'practice' | 'revision' | 'mock_test' | 'learning';
  rough_notes: string;
  handwritten_image_data_url?: string | null;
  test_attempt_id?: string | null;
}

export interface MistakeRecord {
  id: string;
  attempt_id: string;
  question_id: string;
  mistake_category: MistakeCategory;
  mistake_description: string;
  user_attempted_summary: string;
  correction_note: string;
  personal_notes?: string;
  ai_diagnosis?: string | null;
  resolved: boolean;
  created_at: string;
  resolved_at: string | null;
}

export interface RevisionScheduleRecord {
  id: string;
  user_id: string;
  question_id: string;
  next_review_at: string; // ISO date string
  interval_days: number;
  review_status: RevisionStatus;
  previous_performance: 'independent_correct' | 'assisted_correct' | 'incorrect' | 'new';
  review_count: number;
  updated_at: string;
}

export interface MasteryHistoryEntry {
  changed_at: string;
  stage: MasteryStage;
  reason: string;
  manual?: boolean;
}

export interface MasteryRecord {
  id: string;
  user_id: string;
  question_id: string;
  mastery_stage: MasteryStage;
  manual_override_stage?: MasteryStage | null;
  independent_successes: number;
  assisted_attempts: number;
  delayed_successes: number;
  variation_successes: number;
  explanation_recorded: boolean;
  last_assessed_at: string;
  audit_note: string;
  history?: MasteryHistoryEntry[];
}

export interface MarkingConfiguration {
  scheme_name: string;
  correct_marks: number;
  incorrect_marks: number; // negative or 0, e.g. -1
  unattempted_marks: number;
  partial_marking: boolean;
}

export interface MockTestSection {
  id: string;
  name: string;
  question_ids: string[];
  correct_marks: number;
  incorrect_marks: number;
  unattempted_marks: number;
  partial_marking: boolean;
  time_limit_seconds?: number | null;
}

export interface MockTest {
  id: string;
  user_id: string;
  title: string;
  test_type: 'full_length' | 'subject_wise' | 'chapter_wise' | 'custom';
  exam_type: ExamType;
  duration_seconds: number;
  marking_configuration: MarkingConfiguration;
  question_ids: string[];
  sections?: MockTestSection[];
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  instructions?: string;
  scheduled_start_at?: string | null;
  created_at: string;
}

export interface TestAttemptResponse {
  question_id: string;
  section_id?: string;
  answer_submitted: string;
  time_spent: number;
  marked_for_review: boolean;
  visited?: boolean;
  marks_awarded: number;
  is_correct: boolean;
  is_partial: boolean;
  // Snapshot fields so soft-deleting a question never corrupts test history
  question_code?: string;
  subject_id?: string;
  chapter_id?: string;
  topic_id?: string;
  difficulty?: DifficultyLevel;
  correct_answer_snapshot?: string;
  source_label_snapshot?: string;
  book_name_snapshot?: string;
  is_pyq_snapshot?: boolean;
}

export interface TestAttempt {
  id: string;
  test_id: string;
  user_id: string;
  title: string;
  exam_type: ExamType;
  retake_number?: number;
  started_at: string;
  submitted_at: string;
  score: number;
  max_score: number;
  accuracy: number; // percentage 0..100
  time_taken: number;
  correct_count?: number;
  incorrect_count?: number;
  unattempted_count?: number;
  partial_count?: number;
  responses: TestAttemptResponse[];
}

export interface ActiveTestSession {
  test_id: string;
  test: MockTest;
  started_at: string;
  active_index: number;
  remaining_seconds: number;
  answers_by_q: Record<string, string>;
  time_spent_by_q: Record<string, number>;
  marked_by_q: Record<string, boolean>;
  visited_by_q: Record<string, boolean>;
  option_order_by_q?: Record<string, ('A' | 'B' | 'C' | 'D')[]>;
  updated_at: string;
}

export type TargetPeriodType = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export type TargetScopeType = 'all' | 'subject' | 'chapter' | 'topic' | 'book' | 'pyq';

export interface TargetRecord {
  id: string;
  user_id: string;
  title: string;
  period_type: TargetPeriodType;
  scope_type: TargetScopeType;
  scope_id?: string | null; // subject_id / chapter_id / topic_id / book_name
  scope_label?: string;
  target_count: number;
  start_date: string; // YYYY-MM-DD in local timezone
  end_date: string; // YYYY-MM-DD in local timezone
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuestionXRayContent {
  core_concepts: string[];
  prerequisite_concepts: string[];
  hidden_observations: string[];
  mathematical_principles: string[];
  difficulty_explanation: string;
  common_traps: string[];
  solving_strategy: string[];
  related_concepts: string[];
  potential_variations: string[];
}

export interface AIAnalysisRecord {
  id: string;
  question_id: string;
  provider: string;
  model: string;
  analysis_type: 'xray' | 'hints' | 'solution' | 'mistake_analysis' | 'variation' | 'classification';
  analysis_content: unknown;
  confidence_note: string;
  verification_status: 'ai_unverified' | 'user_verified';
  created_at: string;
}

export interface ImportJob {
  id: string;
  user_id: string;
  filename: string;
  file_type: 'pdf' | 'image' | 'camera' | 'direct_image' | 'json' | 'manual';
  processing_status: 'pending_review' | 'completed' | 'duplicate_flagged' | 'error';
  extracted_count: number;
  error_count: number;
  ocr_confidence_note?: string;
  created_at: string;
}

export interface SyncQueueItem {
  id: string;
  entity_type: string;
  entity_id: string;
  operation: 'create' | 'update' | 'soft_delete';
  created_at: string;
  retry_count: number;
  sync_status: 'local_queued' | 'synced' | 'conflict';
}

export interface PracticeDraft {
  question_id: string;
  answer_draft: string;
  rough_notes: string;
  elapsed_seconds: number;
  hints_revealed: number[];
  marked_for_review: boolean;
  confidence_level?: ConfidenceLevel;
  handwritten_image_data_url?: string | null;
  updated_at: string;
}

export interface UserSettings {
  id: string;
  user_id: string;
  display_name: string;
  selected_exam: ExamType;
  syllabus_version: string;
  default_subject_id: string;
  daily_question_target: number;
  weekly_question_target?: number;
  monthly_question_target?: number;
  yearly_question_target?: number;
  theme: 'light' | 'dark';
  yodha_theme_initialized?: boolean;
  animation_settings?: YodhaAnimationSettings;
  background_preferences?: BackgroundPreferences;
  require_independent_attempt_before_ai: boolean;
  updated_at: string;
}
