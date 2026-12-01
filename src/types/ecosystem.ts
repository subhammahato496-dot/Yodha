/**
 * YODHA Personal AI Intelligence Ecosystem — Unified Domain Types
 * Covers Phases 1–10: Personal Server, Sync & Conflicts, 4-Layer Unified Memory,
 * Knowledge Graph, 6-State Independent Verification, Multi-Professor Debate,
 * Research Intelligence, Continuous Verified Learning & Autonomy Log,
 * Voice Study, Content Generation Studio, Live Command Centre, and Plugins.
 */

export type OperatingMode = 'full_offline' | 'personal_server' | 'external_ai';

export interface PersonalServerTelemetry {
  serverVersion: string;
  hostname: string;
  platform: string;
  arch: string;
  nodeVersion: string;
  uptimeSeconds: number;
  cpuModel: string;
  cpuCores: number;
  cpuLoad1m: number;
  cpuLoadPercent: number;
  memoryTotalMb: number;
  memoryUsedMb: number;
  memoryFreeMb: number;
  memoryUsagePercent: number;
  storageDir: string;
  dbSizeKb: number;
  sqliteWalMode: boolean;
  pairedDeviceCount: number;
  activeJobCount: number;
  queuedJobCount: number;
  ollamaReachable: boolean;
  ollamaBaseUrl: string;
  pythonWorkerReachable: boolean;
  studyPriorityMode: boolean;
  thermalGuardPaused: boolean;
  collectedAt: string;
}

export interface PairedDeviceSummary {
  deviceId: string;
  deviceName: string;
  platform: string;
  pairedAt: string;
  lastSeenAt: string;
  revoked: boolean;
}

export type ServerJobStatus = 'queued' | 'running' | 'paused_for_study' | 'completed' | 'failed' | 'cancelled';

export interface ServerJobRecord {
  id: string;
  kind: 'book_index' | 'embedding_build' | 'ocr_batch' | 'benchmark_run' | 'backup_snapshot' | 'graph_link';
  title: string;
  status: ServerJobStatus;
  progress: number;
  priority: 'study_interactive' | 'background';
  detail: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncItemEnvelope {
  entityType: 'unifiedMemory' | 'kgNodes' | 'verificationRecords' | 'debateTranscripts' | 'studyArtifacts' | 'notes';
  entityId: string;
  deviceId: string;
  baseHash: string | null;
  contentHash: string;
  updatedAt: string;
  payload: Record<string, unknown>;
}

export interface SyncConflictRecord {
  id: string;
  entityType: SyncItemEnvelope['entityType'];
  entityId: string;
  localVersion: Record<string, unknown>;
  serverVersion: Record<string, unknown>;
  localHash: string;
  serverHash: string;
  localUpdatedAt: string;
  serverUpdatedAt: string;
  status: 'open' | 'resolved_local' | 'resolved_server' | 'resolved_merged';
  detectedAt: string;
  resolvedAt: string | null;
}

export interface SyncPushResult {
  applied: number;
  conflicts: SyncConflictRecord[];
  serverTimestamp: string;
}

// ============================================================
// PHASE 3: 4-LAYER UNIFIED MEMORY & KNOWLEDGE GRAPH
// ============================================================

export type MemoryLayer = 'student' | 'academic' | 'reasoning' | 'system';

export interface MemoryVersionEntry {
  version: number;
  content: string;
  updatedAt: string;
  reason: string;
}

export interface UnifiedMemoryRecord {
  id: string;
  layer: MemoryLayer;
  title: string;
  content: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'Biology' | 'General' | 'System';
  tags: string[];
  trustLevel: 'verified_fact' | 'student_observation' | 'hypothesis' | 'system_metric';
  sourceCitation?: string;
  version: number;
  history: MemoryVersionEntry[];
  locked: boolean;
  createdAt: string;
  updatedAt: string;
}

export type KGNodeType = 'subject' | 'chapter' | 'topic' | 'concept' | 'formula' | 'theorem' | 'trap' | 'example';
export type KGEdgeType = 'prerequisite' | 'derivation' | 'formula_link' | 'example_of' | 'contradicts' | 'related';

export interface KGNode {
  id: string;
  label: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'Biology' | 'General';
  nodeType: KGNodeType;
  summary: string;
  formulaLatex?: string;
  sourceRef?: string;
  verificationStatus: FormalVerificationStatus;
  masteryWeight: number;
  createdAt: string;
}

export interface KGEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  edgeType: KGEdgeType;
  weight: number;
  note?: string;
  createdAt: string;
}

// ============================================================
// PHASE 4: INDEPENDENT 6-STATE VERIFICATION ENGINE
// ============================================================

export type FormalVerificationStatus =
  | 'Verified'
  | 'Partially Verified'
  | 'Needs Review'
  | 'Disputed'
  | 'Rejected'
  | 'Insufficient Evidence';

export interface VerificationCheckItem {
  id: string;
  checker:
    | 'math_symbolic_numeric'
    | 'dimensional_analysis'
    | 'boundary_limit_check'
    | 'conservation_consistency'
    | 'source_citation_audit'
    | 'prompt_injection_guard'
    | 'abstention_honesty';
  passed: boolean;
  severity: 'critical' | 'warning' | 'info';
  detail: string;
  computedEvidence?: string;
}

export interface IndependentVerificationRecord {
  id: string;
  targetType: 'solution' | 'debate' | 'book_extract' | 'research_claim' | 'study_artifact';
  targetId: string;
  promptOrClaim: string;
  proposedAnswer: string;
  status: FormalVerificationStatus;
  confidenceScore: number;
  checks: VerificationCheckItem[];
  discrepancies: string[];
  citationRefs: string[];
  verifiedBy: 'deterministic_engine' | 'hybrid_verifier' | 'human_audited';
  createdAt: string;
}

// ============================================================
// PHASE 5: CENTRAL COORDINATOR, SPECIALISTS & MULTI-PROFESSOR DEBATE
// ============================================================

export type SpecialistProfessorId =
  | 'central_coordinator'
  | 'physics_professor'
  | 'math_professor'
  | 'physical_chem_professor'
  | 'organic_chem_professor'
  | 'inorganic_chem_professor'
  | 'biology_professor'
  | 'olympiad_strategist'
  | 'prerequisite_foundation'
  | 'research_professor'
  | 'exam_coach'
  | 'independent_verifier';

export interface SpecialistProfessorProfile {
  id: SpecialistProfessorId;
  name: string;
  domain: string;
  roleSummary: string;
  strengths: string[];
  canParticipateInDebate: boolean;
}

export interface DebateRound1Entry {
  professorId: SpecialistProfessorId;
  professorName: string;
  domain: string;
  independentAnswer: string;
  keySteps: string[];
  assumptions: string[];
  confidence: number;
  evidenceUsed: string[];
  abstentionTriggered: boolean;
}

export interface DebateCrossExamination {
  reviewerId: SpecialistProfessorId;
  reviewerName: string;
  targetProfessorId: SpecialistProfessorId;
  targetProfessorName: string;
  stance: 'agrees' | 'challenges' | 'refines';
  critique: string;
  flaggedAssumption?: string;
}

export interface DebateTranscriptRecord {
  id: string;
  question: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'Biology' | 'General';
  mode: 'offline_deterministic' | 'hybrid_personal_server' | 'external_assisted';
  participatingProfessors: SpecialistProfessorId[];
  round1Independent: DebateRound1Entry[];
  round2CrossExam: DebateCrossExamination[];
  minorityDissentPreserved: string[];
  independentVerification: IndependentVerificationRecord;
  centralAdjudication: {
    finalConclusion: string;
    verdictBasis: string;
    rejectedClaims: string[];
    neverUsedMajorityVote: true;
    recommendedNextStep: string;
  };
  createdAt: string;
}

// ============================================================
// PHASE 6: RESEARCH INTELLIGENCE ENGINE
// ============================================================

export type ResearchClaimLabel = 'Fact' | 'Claim' | 'Hypothesis' | 'Speculation';

export interface ResearchSourceSnippet {
  id: string;
  title: string;
  sourceType: 'NCERT' | 'Reference Book' | 'Personal Notes' | 'Paper / Article' | 'Web Clip';
  pageRef?: string;
  trustTier: number;
  excerpt: string;
  injectionWarnings: string[];
}

export interface ResearchClaimAnalysis {
  id: string;
  statement: string;
  label: ResearchClaimLabel;
  supportingSources: string[];
  contradictingSources: string[];
  contradictionDetail?: string;
  verificationStatus: FormalVerificationStatus;
}

export interface ResearchComparisonRecord {
  id: string;
  topic: string;
  sources: ResearchSourceSnippet[];
  claims: ResearchClaimAnalysis[];
  contradictionsFound: number;
  synthesisSummary: string;
  createdAt: string;
}

// ============================================================
// PHASE 7: CONTINUOUS VERIFIED LEARNING LOOP & CONTROLLED AUTONOMY
// ============================================================

export type AutonomyPermissionTier = 'suggest_only' | 'auto_reversible' | 'require_approval';

export interface AutonomyActivityRecord {
  id: string;
  actionType:
    | 'memory_rule_proposal'
    | 'weak_topic_plan'
    | 'verification_recheck'
    | 'kg_edge_suggestion'
    | 'benchmark_regression_check';
  title: string;
  detail: string;
  permissionTier: AutonomyPermissionTier;
  status: 'pending_approval' | 'applied' | 'rolled_back' | 'rejected';
  beforeSnapshot?: Record<string, unknown> | null;
  afterSnapshot?: Record<string, unknown> | null;
  targetTable?: string;
  targetId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LearningLoopStageRecord {
  stage: 'Observe' | 'Diagnose' | 'Correct' | 'Verify' | 'Approve' | 'Benchmark' | 'Measure';
  status: 'completed' | 'awaiting_approval' | 'skipped';
  summary: string;
  metricDelta?: string;
}

export interface LearningLoopRun {
  id: string;
  trigger: string;
  stages: LearningLoopStageRecord[];
  baselineScore: number;
  candidateScore: number;
  promoted: boolean;
  createdAt: string;
}

// ============================================================
// PHASE 8: AI CONTENT GENERATION STUDIO
// ============================================================

export type StudyArtifactKind = 'chapter_notes' | 'formula_sheet' | 'flashcards' | 'worksheet' | 'zero_to_advanced_lesson';

export interface StudyFlashcardItem {
  front: string;
  back: string;
  prerequisiteHint?: string;
}

export interface GeneratedStudyArtifact {
  id: string;
  kind: StudyArtifactKind;
  title: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'Biology' | 'General';
  chapter: string;
  difficultyLevel: 'Absolute Zero' | 'Foundation' | 'JEE Main' | 'JEE Advanced' | 'Olympiad';
  markdownContent: string;
  flashcards?: StudyFlashcardItem[];
  verificationStatus: FormalVerificationStatus;
  sourceCitations: string[];
  createdAt: string;
}

// ============================================================
// PHASE 9: LIVE COMMAND CENTRE & PLUGIN ECOSYSTEM
// ============================================================

export interface LiveSystemEvent {
  id: string;
  source:
    | 'server'
    | 'sync'
    | 'coordinator'
    | 'debate'
    | 'verifier'
    | 'memory'
    | 'autonomy'
    | 'plugin'
    | 'security';
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
  meta?: Record<string, string | number | boolean>;
  timestamp: string;
}

export type PluginPermission =
  | 'read:bank_summary'
  | 'read:memory_academic'
  | 'compute:math_sandbox'
  | 'export:markdown';

export interface YodhaPluginManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  minYodhaApiVersion: string;
  permissions: PluginPermission[];
  entryCode: string;
}

export interface InstalledPluginRecord {
  id: string;
  manifest: YodhaPluginManifest;
  enabled: boolean;
  approvedPermissions: PluginPermission[];
  sandboxStatus: 'verified_safe' | 'blocked_violation' | 'disabled' | 'crashed';
  lastRunMs: number | null;
  lastRunOutput: string | null;
  lastError: string | null;
  installedAt: string;
  updatedAt: string;
}
