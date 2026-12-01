import Dexie, { type Table } from 'dexie';
import type {
  ActiveTestSession,
  AIAnalysisRecord,
  AttemptRecord,
  AttemptStep,
  Chapter,
  HintRecord,
  ImportJob,
  MasteryRecord,
  MasteryStage,
  MistakeRecord,
  MockTest,
  PracticeDraft,
  Question,
  QuestionAsset,
  QuestionOption,
  RevisionScheduleRecord,
  SolutionRecord,
  SourceClassification,
  SourceRecord,
  Subject,
  SyncQueueItem,
  TargetRecord,
  TestAttempt,
  Topic,
  UserSettings,
} from '../types/qforge';
import type {
  AIChatConversation,
  AIChatMessage,
  AIModelConfigRecord,
  AITeachingExampleRecord,
  AIToolDefinition,
  BenchmarkRunRecord,
  DiscoveredModelRecord,
  JEEDatasetRecord,
  KnowledgeConceptNode,
  KnowledgeResourceDocument,
  ModelRouterConfigRecord,
  ProfessorSessionRecord,
  SavedDiagramRecord,
  SpecialistAgentRecord,
  StudioFileRecord,
  StudioProjectRecord,
  TrainingPipelineJobRecord,
  UploadedBookDocumentRecord,
  VerificationQueueItem,
} from '../types/qie';
import type {
  AutonomyActivityRecord,
  DebateTranscriptRecord,
  GeneratedStudyArtifact,
  IndependentVerificationRecord,
  InstalledPluginRecord,
  KGEdge,
  KGNode,
  ResearchComparisonRecord,
  SyncConflictRecord,
  UnifiedMemoryRecord,
} from '../types/ecosystem';
import { buildSeedData, LOCAL_USER_ID } from './seed';
export { LOCAL_USER_ID };
import { computeQuestionMastery, isIndependentAttempt } from '../engine/mastery';
import { calculateNextRevision } from '../engine/revision';
import { computeContentHash } from '../engine/dedup';
import { getPeriodDateBounds } from '../engine/targets';
import { buildInitialKnowledgeConcepts } from '../qie/knowledge/jeeKnowledgeSeed';
import {
  buildInitialDatasetRecords,
  buildInitialTeachingExamples,
} from '../qie/dataset/jeeDatasetSeed';
import {
  buildBuiltinAgents,
  buildBuiltinAITools,
  buildDefaultAIModelConfig,
  buildInitialStudioData,
} from '../qie/qieRegistry';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

class QForgeDatabase extends Dexie {
  subjects!: Table<Subject, string>;
  chapters!: Table<Chapter, string>;
  topics!: Table<Topic, string>;
  sources!: Table<SourceRecord, string>;
  questions!: Table<Question, string>;
  questionAssets!: Table<QuestionAsset, string>;
  questionOptions!: Table<QuestionOption, string>;
  solutions!: Table<SolutionRecord, string>;
  hints!: Table<HintRecord, string>;
  attempts!: Table<AttemptRecord, string>;
  attemptSteps!: Table<AttemptStep, string>;
  mistakes!: Table<MistakeRecord, string>;
  revisionSchedule!: Table<RevisionScheduleRecord, string>;
  masteryRecords!: Table<MasteryRecord, string>;
  tests!: Table<MockTest, string>;
  testAttempts!: Table<TestAttempt, string>;
  aiAnalysis!: Table<AIAnalysisRecord, string>;
  importJobs!: Table<ImportJob, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  userSettings!: Table<UserSettings, string>;
  practiceDrafts!: Table<PracticeDraft, string>;
  targets!: Table<TargetRecord, string>;
  activeTestSessions!: Table<ActiveTestSession, string>;
  knowledgeConcepts!: Table<KnowledgeConceptNode, string>;
  knowledgeResources!: Table<KnowledgeResourceDocument, string>;
  specialistAgents!: Table<SpecialistAgentRecord, string>;
  studioProjects!: Table<StudioProjectRecord, string>;
  studioFiles!: Table<StudioFileRecord, string>;
  aiModelConfig!: Table<AIModelConfigRecord, string>;
  benchmarkRuns!: Table<BenchmarkRunRecord, string>;
  professorSessions!: Table<ProfessorSessionRecord, string>;
  datasetRecords!: Table<JEEDatasetRecord, string>;
  teachingExamples!: Table<AITeachingExampleRecord, string>;
  aiTools!: Table<AIToolDefinition, string>;
  uploadedDocuments!: Table<UploadedBookDocumentRecord, string>;
  verificationQueue!: Table<VerificationQueueItem, string>;
  chatConversations!: Table<AIChatConversation, string>;
  chatMessages!: Table<AIChatMessage, string>;
  savedDiagrams!: Table<SavedDiagramRecord, string>;
  discoveredModels!: Table<DiscoveredModelRecord, string>;
  modelRouterConfig!: Table<ModelRouterConfigRecord, string>;
  trainingJobs!: Table<TrainingPipelineJobRecord, string>;
  unifiedMemory!: Table<UnifiedMemoryRecord, string>;
  kgNodes!: Table<KGNode, string>;
  kgEdges!: Table<KGEdge, string>;
  verificationRecords!: Table<IndependentVerificationRecord, string>;
  debateTranscripts!: Table<DebateTranscriptRecord, string>;
  autonomyLogs!: Table<AutonomyActivityRecord, string>;
  syncConflicts!: Table<SyncConflictRecord, string>;
  studyArtifacts!: Table<GeneratedStudyArtifact, string>;
  installedPlugins!: Table<InstalledPluginRecord, string>;
  researchReports!: Table<ResearchComparisonRecord, string>;

  constructor() {
    super('qforge_local_v1');
    // Preserve v1 schema verbatim for safe upgrades
    this.version(1).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
    });

    // Safe non-destructive v2 upgrade adding targets and active CBT test session recovery
    this.version(2).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type, classification',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at, book_name, source_classification',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
      targets: 'id, user_id, period_type, scope_type, start_date, end_date, active',
      activeTestSessions: 'test_id, updated_at',
    });

    // Safe non-destructive v3 upgrade adding Q-FORGE AI Studio, Knowledge Engine & Professor persistence
    this.version(3).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type, classification',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at, book_name, source_classification',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
      targets: 'id, user_id, period_type, scope_type, start_date, end_date, active',
      activeTestSessions: 'test_id, updated_at',
      knowledgeConcepts: 'id, subject, chapter, coverage_status, source_priority',
      knowledgeResources: 'id, subject, source_priority, source_type, created_at',
      specialistAgents: 'id, subject_scope, enabled, is_builtin',
      studioProjects: 'id, created_at',
      studioFiles: 'id, project_id, is_registered_tool, updated_at',
      aiModelConfig: 'id',
      benchmarkRuns: 'id, run_at',
      professorSessions: 'id, updated_at',
    });

    // Safe non-destructive v4 upgrade adding JEE Training Dataset, AI Teaching Examples & AI Tool Builder
    this.version(4).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type, classification',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at, book_name, source_classification',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
      targets: 'id, user_id, period_type, scope_type, start_date, end_date, active',
      activeTestSessions: 'test_id, updated_at',
      knowledgeConcepts: 'id, subject, chapter, coverage_status, source_priority',
      knowledgeResources: 'id, subject, source_priority, source_type, created_at',
      specialistAgents: 'id, subject_scope, enabled, is_builtin',
      studioProjects: 'id, created_at',
      studioFiles: 'id, project_id, is_registered_tool, updated_at',
      aiModelConfig: 'id',
      benchmarkRuns: 'id, run_at',
      professorSessions: 'id, updated_at',
      datasetRecords: 'id, subject, chapter, verification_status, source_type, difficulty',
      teachingExamples: 'id, subject, chapter, verification_status',
      aiTools: 'id, category, enabled, is_builtin, updated_at',
    });

    // Safe non-destructive v5 upgrade adding YODHA Book Intelligence Documents & Verification Queue
    this.version(5).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type, classification',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at, book_name, source_classification',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
      targets: 'id, user_id, period_type, scope_type, start_date, end_date, active',
      activeTestSessions: 'test_id, updated_at',
      knowledgeConcepts: 'id, subject, chapter, coverage_status, source_priority',
      knowledgeResources: 'id, subject, source_priority, source_type, created_at',
      specialistAgents: 'id, subject_scope, enabled, is_builtin',
      studioProjects: 'id, created_at',
      studioFiles: 'id, project_id, is_registered_tool, updated_at',
      aiModelConfig: 'id',
      benchmarkRuns: 'id, run_at',
      professorSessions: 'id, updated_at',
      datasetRecords: 'id, subject, chapter, verification_status, source_type, difficulty',
      teachingExamples: 'id, subject, chapter, verification_status',
      aiTools: 'id, category, enabled, is_builtin, updated_at',
      uploadedDocuments: 'id, subject, processing_status, sha256_hash, created_at',
      verificationQueue: 'id, document_id, status, subject, chapter, content_hash, created_at',
    });

    // Safe non-destructive v6 upgrade adding YODHA AI Chat & Question Diagram Intelligence persistence
    this.version(6).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type, classification',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at, book_name, source_classification',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
      targets: 'id, user_id, period_type, scope_type, start_date, end_date, active',
      activeTestSessions: 'test_id, updated_at',
      knowledgeConcepts: 'id, subject, chapter, coverage_status, source_priority',
      knowledgeResources: 'id, subject, source_priority, source_type, created_at',
      specialistAgents: 'id, subject_scope, enabled, is_builtin',
      studioProjects: 'id, created_at',
      studioFiles: 'id, project_id, is_registered_tool, updated_at',
      aiModelConfig: 'id',
      benchmarkRuns: 'id, run_at',
      professorSessions: 'id, updated_at',
      datasetRecords: 'id, subject, chapter, verification_status, source_type, difficulty',
      teachingExamples: 'id, subject, chapter, verification_status',
      aiTools: 'id, category, enabled, is_builtin, updated_at',
      uploadedDocuments: 'id, subject, processing_status, sha256_hash, created_at',
      verificationQueue: 'id, document_id, status, subject, chapter, content_hash, created_at',
      chatConversations: 'id, folder, pinned, archived, updatedAt',
      chatMessages: 'id, conversationId, createdAt',
      savedDiagrams: 'id, subject, sourceType, sourceQuestionId, updatedAt',
    });

    // Safe non-destructive v7 upgrade adding Universal Model Discovery Cache, Intelligent Router & Training Pipeline Jobs
    this.version(7).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type, classification',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at, book_name, source_classification',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
      targets: 'id, user_id, period_type, scope_type, start_date, end_date, active',
      activeTestSessions: 'test_id, updated_at',
      knowledgeConcepts: 'id, subject, chapter, coverage_status, source_priority',
      knowledgeResources: 'id, subject, source_priority, source_type, created_at',
      specialistAgents: 'id, subject_scope, enabled, is_builtin',
      studioProjects: 'id, created_at',
      studioFiles: 'id, project_id, is_registered_tool, updated_at',
      aiModelConfig: 'id',
      benchmarkRuns: 'id, run_at',
      professorSessions: 'id, updated_at',
      datasetRecords: 'id, subject, chapter, verification_status, source_type, difficulty',
      teachingExamples: 'id, subject, chapter, verification_status',
      aiTools: 'id, category, enabled, is_builtin, updated_at',
      uploadedDocuments: 'id, subject, processing_status, sha256_hash, created_at',
      verificationQueue: 'id, document_id, status, subject, chapter, content_hash, created_at',
      chatConversations: 'id, folder, pinned, archived, updatedAt',
      chatMessages: 'id, conversationId, createdAt',
      savedDiagrams: 'id, subject, sourceType, sourceQuestionId, updatedAt',
      discoveredModels: 'id, providerId, modelId, lifecycle, availabilityStatus, isNew, isAvailable',
      modelRouterConfig: 'id',
      trainingJobs: 'id, kind, status, startedAt',
    });

    // Safe non-destructive v8 upgrade adding Personal AI Ecosystem stores
    // (4-Layer Memory, Knowledge Graph, Independent 6-State Verifier, Multi-Professor Debate,
    //  Research Intelligence, Autonomy Log, Sync Conflicts, Study Artifacts, Plugins)
    this.version(8).stores({
      subjects: 'id, sort_order',
      chapters: 'id, subject_id, syllabus_order',
      topics: 'id, chapter_id, parent_topic_id',
      sources: 'id, source_type, classification',
      questions: 'id, code, subject_id, chapter_id, topic_id, exam_type, exam_year, difficulty, question_type, content_hash, deleted_at, book_name, source_classification',
      questionAssets: 'id, question_id',
      questionOptions: 'id, question_id, option_order',
      solutions: 'id, question_id, verified',
      hints: 'id, question_id, hint_level',
      attempts: 'id, user_id, question_id, submitted_at, attempt_mode, test_attempt_id',
      attemptSteps: 'id, attempt_id, step_order',
      mistakes: 'id, attempt_id, question_id, mistake_category, resolved',
      revisionSchedule: 'id, user_id, question_id, next_review_at, review_status',
      masteryRecords: 'id, user_id, question_id, mastery_stage',
      tests: 'id, user_id, test_type, created_at',
      testAttempts: 'id, test_id, user_id, submitted_at',
      aiAnalysis: 'id, question_id, analysis_type, created_at',
      importJobs: 'id, user_id, processing_status, created_at',
      syncQueue: 'id, entity_type, entity_id, sync_status, created_at',
      userSettings: 'id, user_id',
      practiceDrafts: 'question_id, updated_at',
      targets: 'id, user_id, period_type, scope_type, start_date, end_date, active',
      activeTestSessions: 'test_id, updated_at',
      knowledgeConcepts: 'id, subject, chapter, coverage_status, source_priority',
      knowledgeResources: 'id, subject, source_priority, source_type, created_at',
      specialistAgents: 'id, subject_scope, enabled, is_builtin',
      studioProjects: 'id, created_at',
      studioFiles: 'id, project_id, is_registered_tool, updated_at',
      aiModelConfig: 'id',
      benchmarkRuns: 'id, run_at',
      professorSessions: 'id, updated_at',
      datasetRecords: 'id, subject, chapter, verification_status, source_type, difficulty',
      teachingExamples: 'id, subject, chapter, verification_status',
      aiTools: 'id, category, enabled, is_builtin, updated_at',
      uploadedDocuments: 'id, subject, processing_status, sha256_hash, created_at',
      verificationQueue: 'id, document_id, status, subject, chapter, content_hash, created_at',
      chatConversations: 'id, folder, pinned, archived, updatedAt',
      chatMessages: 'id, conversationId, createdAt',
      savedDiagrams: 'id, subject, sourceType, sourceQuestionId, updatedAt',
      discoveredModels: 'id, providerId, modelId, lifecycle, availabilityStatus, isNew, isAvailable',
      modelRouterConfig: 'id',
      trainingJobs: 'id, kind, status, startedAt',
      unifiedMemory: 'id, layer, subject, trustLevel, updatedAt',
      kgNodes: 'id, subject, nodeType, verificationStatus, label',
      kgEdges: 'id, fromNodeId, toNodeId, edgeType',
      verificationRecords: 'id, targetType, targetId, status, createdAt',
      debateTranscripts: 'id, subject, createdAt',
      autonomyLogs: 'id, actionType, status, createdAt',
      syncConflicts: 'id, entityType, entityId, status, detectedAt',
      studyArtifacts: 'id, kind, subject, chapter, verificationStatus, createdAt',
      installedPlugins: 'id, enabled, sandboxStatus, updatedAt',
      researchReports: 'id, topic, createdAt',
    });
  }
}

export const db = new QForgeDatabase();

let initPromise: Promise<void> | null = null;

export function ensureDatabaseSeeded(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const existingSubjects = await db.subjects.count();
      if (existingSubjects === 0) {
        const seed = buildSeedData();
        await db.transaction(
          'rw',
          [
            db.subjects,
            db.chapters,
            db.topics,
            db.sources,
            db.questions,
            db.questionOptions,
            db.hints,
            db.solutions,
            db.attempts,
            db.mistakes,
            db.revisionSchedule,
            db.masteryRecords,
            db.userSettings,
          ],
          async () => {
            await db.subjects.bulkPut(seed.subjects);
            await db.chapters.bulkPut(seed.chapters);
            await db.topics.bulkPut(seed.topics);
            await db.sources.bulkPut(seed.sources);
            await db.questions.bulkPut(seed.questions);
            await db.questionOptions.bulkPut(seed.options);
            await db.hints.bulkPut(seed.hints);
            await db.solutions.bulkPut(seed.solutions);
            await db.attempts.bulkPut(seed.attempts);
            await db.mistakes.bulkPut(seed.mistakes);
            await db.revisionSchedule.bulkPut(seed.revisions);
            await db.userSettings.put(seed.defaultSettings);

            const masteryList: MasteryRecord[] = seed.questions.map((q) => {
              const qAttempts = seed.attempts.filter((a) => a.question_id === q.id);
              return computeQuestionMastery(LOCAL_USER_ID, q.id, qAttempts, 0, false);
            });
            await db.masteryRecords.bulkPut(masteryList);
          }
        );
      }

      // Ensure baseline editable targets exist for current day/week/month without touching user data
      const existingTargets = await db.targets.count();
      if (existingTargets === 0) {
        const settings = await db.userSettings.get('settings_default');
        const dailyCount = settings?.daily_question_target ?? 8;
        const now = new Date();
        const nowIso = now.toISOString();
        const daily = getPeriodDateBounds('daily', now);
        const weekly = getPeriodDateBounds('weekly', now);
        const monthly = getPeriodDateBounds('monthly', now);
        const yearly = getPeriodDateBounds('yearly', now);

        const defaultTargets: TargetRecord[] = [
          {
            id: 'target_daily_default',
            user_id: LOCAL_USER_ID,
            title: 'Daily Unique Question Target',
            period_type: 'daily',
            scope_type: 'all',
            scope_id: null,
            scope_label: 'All Questions',
            target_count: dailyCount,
            start_date: daily.startDate,
            end_date: daily.endDate,
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          },
          {
            id: 'target_weekly_default',
            user_id: LOCAL_USER_ID,
            title: 'Weekly Question Sprint',
            period_type: 'weekly',
            scope_type: 'all',
            scope_id: null,
            scope_label: 'All Questions',
            target_count: dailyCount * 7,
            start_date: weekly.startDate,
            end_date: weekly.endDate,
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          },
          {
            id: 'target_monthly_default',
            user_id: LOCAL_USER_ID,
            title: 'Monthly Mastery Goal',
            period_type: 'monthly',
            scope_type: 'all',
            scope_id: null,
            scope_label: 'All Questions',
            target_count: dailyCount * 25,
            start_date: monthly.startDate,
            end_date: monthly.endDate,
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          },
          {
            id: 'target_yearly_default',
            user_id: LOCAL_USER_ID,
            title: 'Yearly Examination Goal',
            period_type: 'yearly',
            scope_type: 'all',
            scope_id: null,
            scope_label: 'All Questions',
            target_count: dailyCount * 300,
            start_date: yearly.startDate,
            end_date: yearly.endDate,
            active: true,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ];
        await db.targets.bulkPut(defaultTargets);
      }

      // Idempotently seed Q-FORGE Knowledge Engine & AI Studio defaults without modifying user records
      if ((await db.knowledgeConcepts.count()) === 0) {
        await db.knowledgeConcepts.bulkPut(buildInitialKnowledgeConcepts());
      }
      // Ensure all 14 built-in specialist agents exist without overwriting user-edited or custom agents
      const existingAgents = await db.specialistAgents.toArray();
      const existingAgentIds = new Set(existingAgents.map((a) => a.id));
      const missingBuiltins = buildBuiltinAgents().filter((a) => !existingAgentIds.has(a.id));
      if (missingBuiltins.length > 0) {
        await db.specialistAgents.bulkPut(missingBuiltins);
      }
      if ((await db.studioProjects.count()) === 0) {
        const studio = buildInitialStudioData();
        await db.studioProjects.bulkPut(studio.projects);
        await db.studioFiles.bulkPut(studio.files);
      }
      if (!(await db.aiModelConfig.get('default_ai_config'))) {
        await db.aiModelConfig.put(buildDefaultAIModelConfig());
      }
      if ((await db.datasetRecords.count()) === 0) {
        await db.datasetRecords.bulkPut(buildInitialDatasetRecords());
      }
      if ((await db.teachingExamples.count()) === 0) {
        await db.teachingExamples.bulkPut(buildInitialTeachingExamples());
      }
      if ((await db.aiTools.count()) === 0) {
        await db.aiTools.bulkPut(buildBuiltinAITools());
      }
    })();
  }
  return initPromise;
}

export async function enqueueSync(
  entityType: string,
  entityId: string,
  operation: SyncQueueItem['operation']
): Promise<void> {
  await db.syncQueue.put({
    id: generateUuid(),
    entity_type: entityType,
    entity_id: entityId,
    operation,
    created_at: new Date().toISOString(),
    retry_count: 0,
    sync_status: 'local_queued',
  });
}

export async function recomputeAndSaveMastery(questionId: string): Promise<MasteryRecord> {
  const attempts = await db.attempts.where('question_id').equals(questionId).toArray();
  const variations = await db.questions.filter((q) => q.is_variation_of === questionId && !q.deleted_at).toArray();
  let variationIndependentSuccesses = 0;

  for (const v of variations) {
    const vAttempts = await db.attempts.where('question_id').equals(v.id).toArray();
    if (vAttempts.some((a) => isIndependentAttempt(a) && a.is_correct)) {
      variationIndependentSuccesses += 1;
    }
  }

  const existing = await db.masteryRecords.get(`mastery_${questionId}`);
  const mastery = computeQuestionMastery(
    LOCAL_USER_ID,
    questionId,
    attempts,
    variationIndependentSuccesses,
    existing?.explanation_recorded ?? false,
    existing
  );
  await db.masteryRecords.put(mastery);
  await enqueueSync('mastery_records', mastery.id, 'update');
  return mastery;
}

export async function setManualMasteryStage(
  questionId: string,
  overrideStage: MasteryStage | null
): Promise<MasteryRecord> {
  const existing = await db.masteryRecords.get(`mastery_${questionId}`);
  const attempts = await db.attempts.where('question_id').equals(questionId).toArray();
  const base: MasteryRecord = existing ?? computeQuestionMastery(LOCAL_USER_ID, questionId, attempts, 0, false);
  const updatedBase: MasteryRecord = {
    ...base,
    manual_override_stage: overrideStage,
  };
  const recomputed = computeQuestionMastery(
    LOCAL_USER_ID,
    questionId,
    attempts,
    updatedBase.variation_successes,
    updatedBase.explanation_recorded,
    updatedBase
  );
  await db.masteryRecords.put(recomputed);
  await enqueueSync('mastery_records', recomputed.id, 'update');
  return recomputed;
}

/**
 * Append-only attempt recording + automatic sequential attempt_number + mastery & revision update.
 */
export async function recordAttemptAndUpdateEngines(params: {
  attempt: Omit<AttemptRecord, 'id' | 'user_id'>;
  difficulty: Question['difficulty'];
  steps?: string[];
}): Promise<{
  attempt: AttemptRecord;
  mastery: MasteryRecord;
  revision: RevisionScheduleRecord;
}> {
  const existingCount = await db.attempts.where('question_id').equals(params.attempt.question_id).count();
  const inferredStatus =
    params.attempt.status ??
    (!params.attempt.answer_submitted?.trim()
      ? 'unanswered'
      : params.attempt.is_correct
        ? 'correct'
        : 'incorrect');

  const attempt: AttemptRecord = {
    ...params.attempt,
    id: generateUuid(),
    user_id: LOCAL_USER_ID,
    attempt_number: params.attempt.attempt_number ?? existingCount + 1,
    status: inferredStatus,
  };

  await db.attempts.add(attempt); // Strictly append-only!
  if (params.steps && params.steps.length > 0) {
    const stepRecords: AttemptStep[] = params.steps
      .filter((s) => s.trim().length > 0)
      .map((s, idx) => ({
        id: generateUuid(),
        attempt_id: attempt.id,
        step_content: s.trim(),
        step_order: idx + 1,
        timestamp: attempt.submitted_at,
      }));
    await db.attemptSteps.bulkAdd(stepRecords);
  }

  const question = await db.questions.get(attempt.question_id);
  const mastery = await recomputeAndSaveMastery(attempt.question_id);
  if (question?.is_variation_of) {
    await recomputeAndSaveMastery(question.is_variation_of);
  }

  const existingRev = await db.revisionSchedule.where('question_id').equals(attempt.question_id).first();
  const revision = calculateNextRevision({
    userId: LOCAL_USER_ID,
    questionId: attempt.question_id,
    currentSchedule: existingRev,
    wasIndependent: isIndependentAttempt(attempt),
    isCorrect: attempt.is_correct,
    timeSpentSeconds: attempt.time_spent,
    difficulty: params.difficulty,
    masteryStage: mastery.mastery_stage,
  });
  await db.revisionSchedule.put(revision);
  await db.practiceDrafts.delete(attempt.question_id);
  await enqueueSync('attempts', attempt.id, 'create');

  return { attempt, mastery, revision };
}

export async function createQuestionWithDetails(input: {
  code?: string;
  subject_id: string;
  chapter_id: string;
  topic_id: string;
  subtopic?: string;
  source_name: string;
  source_type?: SourceRecord['source_type'];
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
  question_type: Question['question_type'];
  difficulty: Question['difficulty'];
  exam_type: Question['exam_type'];
  exam_year: number | null;
  correct_answer: string;
  numerical_tolerance?: number;
  verification_status: Question['verification_status'];
  is_variation_of?: string | null;
  personal_notes?: string;
  is_important?: boolean;
  tags: string[];
  options?: { label: 'A' | 'B' | 'C' | 'D'; content: string }[];
  verified_solution?: string;
  hints?: string[];
  images?: { dataUrl: string; caption?: string; assetType?: QuestionAsset['asset_type'] }[];
  allowDuplicate?: boolean;
}): Promise<{ question: Question; isDuplicate: boolean; existingCode?: string }> {
  const hash = computeContentHash(input.question_text);
  if (!input.allowDuplicate) {
    const dup = await db.questions
      .where('content_hash')
      .equals(hash)
      .filter((q) => !q.deleted_at)
      .first();

    if (dup) {
      return { question: dup, isDuplicate: true, existingCode: dup.code };
    }
  }

  const now = new Date().toISOString();
  const qId = generateUuid();
  const count = await db.questions.count();
  const code = input.code?.trim() || `QF-USR-${String(count + 1).padStart(2, '0')}`;

  const effectiveSourceName =
    input.source_name.trim() || input.book_name?.trim() || 'User Authored Entry';

  let source = await db.sources
    .filter(
      (s) =>
        s.name.toLowerCase() === effectiveSourceName.toLowerCase() &&
        (s.book_name ?? '').toLowerCase() === (input.book_name?.trim() ?? '').toLowerCase() &&
        (s.author ?? '').toLowerCase() === (input.author?.trim() ?? '').toLowerCase()
    )
    .first();

  if (!source) {
    source = {
      id: generateUuid(),
      name: effectiveSourceName,
      source_type: input.source_type ?? (input.book_name?.trim() ? 'textbook' : 'personal_note'),
      classification: input.source_classification,
      publication: input.book_name?.trim() || effectiveSourceName,
      year: input.exam_year,
      attribution: `Added locally on ${now.slice(0, 10)}`,
      book_name: input.book_name?.trim() || undefined,
      author: input.author?.trim() || undefined,
      edition: input.edition?.trim() || undefined,
      volume: input.volume?.trim() || undefined,
      book_chapter: input.book_chapter?.trim() || undefined,
      exercise: input.exercise?.trim() || undefined,
      question_number: input.question_number?.trim() || undefined,
      page_number: input.page_number?.trim() || undefined,
      exam_name: input.exam_type,
      exam_session: input.exam_session?.trim() || undefined,
      exam_paper: input.exam_paper?.trim() || undefined,
      pyq_question_number: input.pyq_question_number?.trim() || undefined,
    };
    await db.sources.put(source);
  }

  const question: Question = {
    id: qId,
    code,
    subject_id: input.subject_id,
    chapter_id: input.chapter_id,
    topic_id: input.topic_id,
    subtopic: input.subtopic?.trim() || undefined,
    source_id: source.id,
    source_classification: input.source_classification,
    book_name: input.book_name?.trim() || undefined,
    author: input.author?.trim() || undefined,
    edition: input.edition?.trim() || undefined,
    volume: input.volume?.trim() || undefined,
    book_chapter: input.book_chapter?.trim() || undefined,
    exercise: input.exercise?.trim() || undefined,
    question_number: input.question_number?.trim() || undefined,
    page_number: input.page_number?.trim() || undefined,
    exam_session: input.exam_session?.trim() || undefined,
    exam_paper: input.exam_paper?.trim() || undefined,
    pyq_question_number: input.pyq_question_number?.trim() || undefined,
    question_text: input.question_text.trim(),
    question_type: input.question_type,
    difficulty: input.difficulty,
    exam_type: input.exam_type,
    exam_year: input.exam_year,
    correct_answer: input.correct_answer.trim(),
    numerical_tolerance: input.numerical_tolerance,
    explanation_status: input.verified_solution?.trim() ? 'verified' : 'pending',
    verification_status: input.verification_status,
    content_hash: hash,
    is_bookmarked: false,
    is_important: Boolean(input.is_important),
    personal_notes: input.personal_notes?.trim() || undefined,
    is_variation_of: input.is_variation_of ?? null,
    tags: input.tags,
    deleted_at: null,
    audit_trail: [],
    created_at: now,
    updated_at: now,
  };

  await db.questions.add(question);

  if (input.options && input.options.length > 0) {
    const optRows: QuestionOption[] = input.options.map((o, idx) => ({
      id: generateUuid(),
      question_id: qId,
      option_label: o.label,
      option_content: o.content.trim(),
      option_order: idx + 1,
    }));
    await db.questionOptions.bulkAdd(optRows);
  }

  if (input.images && input.images.length > 0) {
    const assetRows: QuestionAsset[] = input.images.map((img, idx) => ({
      id: generateUuid(),
      question_id: qId,
      asset_type: img.assetType ?? 'uploaded_image',
      local_data_url: img.dataUrl,
      caption: img.caption,
      sort_order: idx + 1,
    }));
    await db.questionAssets.bulkAdd(assetRows);
  }

  if (input.verified_solution?.trim()) {
    await db.solutions.add({
      id: generateUuid(),
      question_id: qId,
      solution_type: 'primary',
      title: 'User-Verified Solution',
      solution_content: input.verified_solution.trim(),
      verified: input.verification_status === 'verified' || input.verification_status === 'user_created',
      contributor: 'User Entry',
      created_at: now,
    });
  }

  if (input.hints && input.hints.length > 0) {
    const hintRows: HintRecord[] = input.hints
      .slice(0, 4)
      .filter((h) => h.trim().length > 0)
      .map((h, idx) => ({
        id: generateUuid(),
        question_id: qId,
        hint_level: (idx + 1) as 1 | 2 | 3 | 4,
        hint_content: h.trim(),
        source: input.verification_status === 'ai_unverified' ? 'ai_generated' : 'verified',
      }));
    if (hintRows.length > 0) await db.hints.bulkAdd(hintRows);
  }

  await recomputeAndSaveMastery(qId);
  await enqueueSync('questions', qId, 'create');

  return { question, isDuplicate: false };
}

export async function duplicateQuestionById(questionId: string): Promise<Question | null> {
  const orig = await db.questions.get(questionId);
  if (!orig) return null;

  const [origOpts, origAssets, origSols, origHints] = await Promise.all([
    db.questionOptions.where('question_id').equals(questionId).toArray(),
    db.questionAssets.where('question_id').equals(questionId).toArray(),
    db.solutions.where('question_id').equals(questionId).toArray(),
    db.hints.where('question_id').equals(questionId).toArray(),
  ]);

  const now = new Date().toISOString();
  const newId = generateUuid();
  const count = await db.questions.count();
  const copy: Question = {
    ...orig,
    id: newId,
    code: `${orig.code}-COPY-${count + 1}`,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    audit_trail: [{ edited_at: now, summary: `Duplicated intentionally from ${orig.code}` }],
  };

  await db.questions.add(copy);
  if (origOpts.length > 0) {
    await db.questionOptions.bulkAdd(origOpts.map((o) => ({ ...o, id: generateUuid(), question_id: newId })));
  }
  if (origAssets.length > 0) {
    await db.questionAssets.bulkAdd(origAssets.map((a) => ({ ...a, id: generateUuid(), question_id: newId })));
  }
  if (origSols.length > 0) {
    await db.solutions.bulkAdd(origSols.map((s) => ({ ...s, id: generateUuid(), question_id: newId })));
  }
  if (origHints.length > 0) {
    await db.hints.bulkAdd(origHints.map((h) => ({ ...h, id: generateUuid(), question_id: newId })));
  }

  await recomputeAndSaveMastery(newId);
  await enqueueSync('questions', newId, 'create');
  return copy;
}

export async function exportFullBackupJson(): Promise<string> {
  const payload = {
    schema_version: 2,
    exported_at: new Date().toISOString(),
    app: 'Q-FORGE',
    subjects: await db.subjects.toArray(),
    chapters: await db.chapters.toArray(),
    topics: await db.topics.toArray(),
    sources: await db.sources.toArray(),
    questions: await db.questions.toArray(),
    questionAssets: await db.questionAssets.toArray(),
    questionOptions: await db.questionOptions.toArray(),
    solutions: await db.solutions.toArray(),
    hints: await db.hints.toArray(),
    attempts: await db.attempts.toArray(),
    attemptSteps: await db.attemptSteps.toArray(),
    mistakes: await db.mistakes.toArray(),
    revisionSchedule: await db.revisionSchedule.toArray(),
    masteryRecords: await db.masteryRecords.toArray(),
    tests: await db.tests.toArray(),
    testAttempts: await db.testAttempts.toArray(),
    targets: await db.targets.toArray(),
    aiAnalysis: await db.aiAnalysis.toArray(),
    importJobs: await db.importJobs.toArray(),
    userSettings: await db.userSettings.toArray(),
    knowledgeConcepts: await db.knowledgeConcepts.toArray(),
    knowledgeResources: await db.knowledgeResources.toArray(),
    specialistAgents: await db.specialistAgents.toArray(),
    studioProjects: await db.studioProjects.toArray(),
    studioFiles: await db.studioFiles.toArray(),
    aiModelConfig: await db.aiModelConfig.toArray(),
    benchmarkRuns: await db.benchmarkRuns.toArray(),
    professorSessions: await db.professorSessions.toArray(),
    datasetRecords: await db.datasetRecords.toArray(),
    teachingExamples: await db.teachingExamples.toArray(),
    aiTools: await db.aiTools.toArray(),
    uploadedDocuments: await db.uploadedDocuments.toArray(),
    verificationQueue: await db.verificationQueue.toArray(),
    chatConversations: await db.chatConversations.toArray(),
    chatMessages: await db.chatMessages.toArray(),
    savedDiagrams: await db.savedDiagrams.toArray(),
    discoveredModels: await db.discoveredModels.toArray(),
    modelRouterConfig: await db.modelRouterConfig.toArray(),
    trainingJobs: await db.trainingJobs.toArray(),
  };
  return JSON.stringify(payload, null, 2);
}

export async function exportQuestionsCsv(): Promise<string> {
  const questions = (await db.questions.toArray()).filter((q) => !q.deleted_at);
  const subjects = new Map((await db.subjects.toArray()).map((s) => [s.id, s.name]));
  const chapters = new Map((await db.chapters.toArray()).map((c) => [c.id, c.name]));
  const topics = new Map((await db.topics.toArray()).map((t) => [t.id, t.name]));
  const sources = new Map((await db.sources.toArray()).map((s) => [s.id, s]));
  const mastery = new Map((await db.masteryRecords.toArray()).map((m) => [m.question_id, m.mastery_stage]));

  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Code',
    'Subject',
    'Chapter',
    'Topic',
    'Source',
    'Book',
    'Author',
    'Exercise',
    'QuestionNo',
    'Exam',
    'Year',
    'Type',
    'Difficulty',
    'Mastery',
    'Verification',
    'CorrectAnswer',
    'QuestionText',
  ];
  const rows = questions.map((q) => {
    const src = sources.get(q.source_id);
    return [
      q.code,
      subjects.get(q.subject_id) ?? '',
      chapters.get(q.chapter_id) ?? '',
      topics.get(q.topic_id) ?? '',
      src?.name ?? '',
      q.book_name ?? src?.book_name ?? '',
      q.author ?? src?.author ?? '',
      q.exercise ?? src?.exercise ?? '',
      q.question_number ?? q.pyq_question_number ?? '',
      q.exam_type,
      q.exam_year ?? '',
      q.question_type,
      q.difficulty,
      mastery.get(q.id) ?? 'unseen',
      q.verification_status,
      q.correct_answer,
      q.question_text,
    ]
      .map(esc)
      .join(',');
  });
  return [headers.join(','), ...rows].join('\n');
}

export async function importBackupJson(rawJson: string): Promise<{
  importedQuestions: number;
  importedAttempts: number;
  importedTargets: number;
}> {
  const data = JSON.parse(rawJson);
  if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) {
    throw new Error('Invalid Q-FORGE backup file format.');
  }

  await db.transaction(
    'rw',
    [
      db.subjects,
      db.chapters,
      db.topics,
      db.sources,
      db.questions,
      db.questionAssets,
      db.questionOptions,
      db.solutions,
      db.hints,
      db.attempts,
      db.attemptSteps,
      db.mistakes,
      db.revisionSchedule,
      db.masteryRecords,
      db.tests,
      db.testAttempts,
      db.targets,
      db.aiAnalysis,
      db.userSettings,
      db.knowledgeConcepts,
      db.knowledgeResources,
      db.specialistAgents,
      db.studioProjects,
      db.studioFiles,
      db.aiModelConfig,
      db.benchmarkRuns,
      db.professorSessions,
      db.datasetRecords,
      db.teachingExamples,
      db.aiTools,
      db.uploadedDocuments,
      db.verificationQueue,
      db.chatConversations,
      db.chatMessages,
      db.savedDiagrams,
      db.discoveredModels,
      db.modelRouterConfig,
      db.trainingJobs,
    ],
    async () => {
      if (Array.isArray(data.subjects)) await db.subjects.bulkPut(data.subjects);
      if (Array.isArray(data.chapters)) await db.chapters.bulkPut(data.chapters);
      if (Array.isArray(data.topics)) await db.topics.bulkPut(data.topics);
      if (Array.isArray(data.sources)) await db.sources.bulkPut(data.sources);
      if (Array.isArray(data.questions)) await db.questions.bulkPut(data.questions);
      if (Array.isArray(data.questionAssets)) await db.questionAssets.bulkPut(data.questionAssets);
      if (Array.isArray(data.questionOptions)) await db.questionOptions.bulkPut(data.questionOptions);
      if (Array.isArray(data.solutions)) await db.solutions.bulkPut(data.solutions);
      if (Array.isArray(data.hints)) await db.hints.bulkPut(data.hints);
      if (Array.isArray(data.attempts)) await db.attempts.bulkPut(data.attempts);
      if (Array.isArray(data.attemptSteps)) await db.attemptSteps.bulkPut(data.attemptSteps);
      if (Array.isArray(data.mistakes)) await db.mistakes.bulkPut(data.mistakes);
      if (Array.isArray(data.revisionSchedule)) await db.revisionSchedule.bulkPut(data.revisionSchedule);
      if (Array.isArray(data.masteryRecords)) await db.masteryRecords.bulkPut(data.masteryRecords);
      if (Array.isArray(data.tests)) await db.tests.bulkPut(data.tests);
      if (Array.isArray(data.testAttempts)) await db.testAttempts.bulkPut(data.testAttempts);
      if (Array.isArray(data.targets)) await db.targets.bulkPut(data.targets);
      if (Array.isArray(data.aiAnalysis)) await db.aiAnalysis.bulkPut(data.aiAnalysis);
      if (Array.isArray(data.userSettings)) await db.userSettings.bulkPut(data.userSettings);
      if (Array.isArray(data.knowledgeConcepts)) await db.knowledgeConcepts.bulkPut(data.knowledgeConcepts);
      if (Array.isArray(data.knowledgeResources)) await db.knowledgeResources.bulkPut(data.knowledgeResources);
      if (Array.isArray(data.specialistAgents)) await db.specialistAgents.bulkPut(data.specialistAgents);
      if (Array.isArray(data.studioProjects)) await db.studioProjects.bulkPut(data.studioProjects);
      if (Array.isArray(data.studioFiles)) await db.studioFiles.bulkPut(data.studioFiles);
      if (Array.isArray(data.aiModelConfig)) await db.aiModelConfig.bulkPut(data.aiModelConfig);
      if (Array.isArray(data.benchmarkRuns)) await db.benchmarkRuns.bulkPut(data.benchmarkRuns);
      if (Array.isArray(data.professorSessions)) await db.professorSessions.bulkPut(data.professorSessions);
      if (Array.isArray(data.datasetRecords)) await db.datasetRecords.bulkPut(data.datasetRecords);
      if (Array.isArray(data.teachingExamples)) await db.teachingExamples.bulkPut(data.teachingExamples);
      if (Array.isArray(data.aiTools)) await db.aiTools.bulkPut(data.aiTools);
      if (Array.isArray(data.uploadedDocuments)) await db.uploadedDocuments.bulkPut(data.uploadedDocuments);
      if (Array.isArray(data.verificationQueue)) await db.verificationQueue.bulkPut(data.verificationQueue);
      if (Array.isArray(data.chatConversations)) await db.chatConversations.bulkPut(data.chatConversations);
      if (Array.isArray(data.chatMessages)) await db.chatMessages.bulkPut(data.chatMessages);
      if (Array.isArray(data.savedDiagrams)) await db.savedDiagrams.bulkPut(data.savedDiagrams);
      if (Array.isArray(data.discoveredModels)) await db.discoveredModels.bulkPut(data.discoveredModels);
      if (Array.isArray(data.modelRouterConfig)) await db.modelRouterConfig.bulkPut(data.modelRouterConfig);
      if (Array.isArray(data.trainingJobs)) await db.trainingJobs.bulkPut(data.trainingJobs);
    }
  );

  return {
    importedQuestions: Array.isArray(data.questions) ? data.questions.length : 0,
    importedAttempts: Array.isArray(data.attempts) ? data.attempts.length : 0,
    importedTargets: Array.isArray(data.targets) ? data.targets.length : 0,
  };
}
