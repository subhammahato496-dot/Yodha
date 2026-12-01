import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { db, ensureDatabaseSeeded, generateUuid } from '../database/local-db';
import type {
  AIChatConversation,
  AIChatMessage,
  AIInferenceMode,
  AIModelConfigRecord,
  AITeachingExampleRecord,
  AIToolDefinition,
  BenchmarkRunRecord,
  DiscoveredModelRecord,
  JEEDatasetRecord,
  KnowledgeConceptNode,
  KnowledgeResourceDocument,
  ModelExecutionLog,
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
import { buildDefaultAIModelConfig } from '../qie/qieRegistry';
import { chunkResourceText } from '../qie/knowledge/knowledgeRetrieval';

function upsertById<T extends { id: string }>(
  list: T[],
  item: T,
  sortFn?: (a: T, b: T) => number
): T[] {
  const next = list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [item, ...list];
  return sortFn ? [...next].sort(sortFn) : next;
}

export function buildDefaultModelRouterConfig(): ModelRouterConfigRecord {
  return {
    id: 'default_model_router',
    mode: 'manual',
    preferredProviderId: 'yodha_local',
    fallbackProviderId: 'yodha_local',
    allowFallbackWithDisclosure: true,
    periodicRefreshEnabled: false,
    periodicRefreshMinutes: 30,
    favoriteModelKeys: [],
    defaultModelKey: null,
    taskOverrides: {},
    updatedAt: new Date().toISOString(),
  };
}

export interface QIEContextValue {
  qieReady: boolean;
  concepts: KnowledgeConceptNode[];
  resources: KnowledgeResourceDocument[];
  agents: SpecialistAgentRecord[];
  studioProjects: StudioProjectRecord[];
  studioFiles: StudioFileRecord[];
  modelConfig: AIModelConfigRecord;
  benchmarkRuns: BenchmarkRunRecord[];
  professorSessions: ProfessorSessionRecord[];
  datasetRecords: JEEDatasetRecord[];
  teachingExamples: AITeachingExampleRecord[];
  aiTools: AIToolDefinition[];
  uploadedDocuments: UploadedBookDocumentRecord[];
  verificationQueue: VerificationQueueItem[];
  chatConversations: AIChatConversation[];
  chatMessages: AIChatMessage[];
  savedDiagrams: SavedDiagramRecord[];
  discoveredModels: DiscoveredModelRecord[];
  modelRouterConfig: ModelRouterConfigRecord;
  trainingJobs: TrainingPipelineJobRecord[];
  refreshQIE: () => Promise<void>;
  saveConcept: (concept: KnowledgeConceptNode) => Promise<void>;
  addResourceDocument: (doc: {
    title: string;
    subject: KnowledgeResourceDocument['subject'];
    chapter?: string;
    source_priority: KnowledgeResourceDocument['source_priority'];
    source_type: KnowledgeResourceDocument['source_type'];
    author_or_publisher: string;
    filename?: string;
    raw_content: string;
  }) => Promise<KnowledgeResourceDocument>;
  deleteResourceDocument: (id: string) => Promise<void>;
  saveAgent: (agent: SpecialistAgentRecord) => Promise<void>;
  deleteAgent: (id: string) => Promise<void>;
  saveStudioFile: (file: StudioFileRecord, revisionNote?: string) => Promise<void>;
  createStudioFile: (
    projectId: string,
    name: string,
    language: StudioFileRecord['language'],
    content: string,
    folder?: string
  ) => Promise<StudioFileRecord>;
  deleteStudioFile: (id: string) => Promise<void>;
  createStudioProject: (name: string, description: string) => Promise<StudioProjectRecord>;
  importStudioBundle: (bundle: {
    projects?: StudioProjectRecord[];
    files?: StudioFileRecord[];
    tools?: AIToolDefinition[];
  }) => Promise<{ filesImported: number; toolsImported: number }>;
  updateModelConfig: (patch: Partial<AIModelConfigRecord>) => Promise<void>;
  toggleComponentEnabled: (componentId: string) => Promise<void>;
  resetProviderCircuit: (provider: AIInferenceMode) => Promise<void>;
  appendModelLog: (entry: Omit<ModelExecutionLog, 'id' | 'timestamp'>) => Promise<void>;
  saveBenchmarkRun: (run: BenchmarkRunRecord) => Promise<void>;
  saveProfessorSession: (session: ProfessorSessionRecord) => Promise<void>;
  deleteProfessorSession: (id: string) => Promise<void>;
  saveDatasetRecord: (record: JEEDatasetRecord) => Promise<void>;
  bulkImportDatasetRecords: (records: JEEDatasetRecord[]) => Promise<number>;
  deleteDatasetRecord: (id: string) => Promise<void>;
  saveTeachingExample: (example: AITeachingExampleRecord) => Promise<void>;
  saveAITool: (tool: AIToolDefinition) => Promise<void>;
  deleteAITool: (id: string) => Promise<void>;
  saveUploadedDocument: (doc: UploadedBookDocumentRecord) => Promise<void>;
  deleteUploadedDocument: (id: string) => Promise<void>;
  saveVerificationItems: (items: VerificationQueueItem[]) => Promise<void>;
  updateVerificationItem: (item: VerificationQueueItem) => Promise<void>;
  deleteVerificationItem: (id: string) => Promise<void>;
  // v6 AI Chat & Diagram CRUD (incremental updates — zero full-DB reload)
  saveChatConversation: (conv: AIChatConversation) => Promise<void>;
  deleteChatConversation: (id: string) => Promise<void>;
  saveChatMessage: (msg: AIChatMessage) => Promise<void>;
  deleteChatMessagesAfter: (conversationId: string, messageId: string, inclusive?: boolean) => Promise<void>;
  saveDiagramRecord: (diagram: SavedDiagramRecord) => Promise<void>;
  deleteDiagramRecord: (id: string) => Promise<void>;
  // v7 Model Discovery Cache, Router & Training Lab CRUD
  upsertDiscoveredModels: (models: DiscoveredModelRecord[]) => Promise<void>;
  saveModelRouterConfig: (patch: Partial<ModelRouterConfigRecord>) => Promise<void>;
  saveTrainingJob: (job: TrainingPipelineJobRecord) => Promise<void>;
  deleteTrainingJob: (id: string) => Promise<void>;
}

const QIEContext = createContext<QIEContextValue | null>(null);

export const QIEProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [qieReady, setQieReady] = useState(false);
  const [concepts, setConcepts] = useState<KnowledgeConceptNode[]>([]);
  const [resources, setResources] = useState<KnowledgeResourceDocument[]>([]);
  const [agents, setAgents] = useState<SpecialistAgentRecord[]>([]);
  const [studioProjects, setStudioProjects] = useState<StudioProjectRecord[]>([]);
  const [studioFiles, setStudioFiles] = useState<StudioFileRecord[]>([]);
  const [modelConfig, setModelConfig] = useState<AIModelConfigRecord>(buildDefaultAIModelConfig());
  const [benchmarkRuns, setBenchmarkRuns] = useState<BenchmarkRunRecord[]>([]);
  const [professorSessions, setProfessorSessions] = useState<ProfessorSessionRecord[]>([]);
  const [datasetRecords, setDatasetRecords] = useState<JEEDatasetRecord[]>([]);
  const [teachingExamples, setTeachingExamples] = useState<AITeachingExampleRecord[]>([]);
  const [aiTools, setAiTools] = useState<AIToolDefinition[]>([]);
  const [uploadedDocuments, setUploadedDocuments] = useState<UploadedBookDocumentRecord[]>([]);
  const [verificationQueue, setVerificationQueue] = useState<VerificationQueueItem[]>([]);
  const [chatConversations, setChatConversations] = useState<AIChatConversation[]>([]);
  const [chatMessages, setChatMessages] = useState<AIChatMessage[]>([]);
  const [savedDiagrams, setSavedDiagrams] = useState<SavedDiagramRecord[]>([]);
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModelRecord[]>([]);
  const [modelRouterConfig, setModelRouterConfig] = useState<ModelRouterConfigRecord>(
    buildDefaultModelRouterConfig()
  );
  const [trainingJobs, setTrainingJobs] = useState<TrainingPipelineJobRecord[]>([]);

  const refreshQIE = useCallback(async () => {
    await ensureDatabaseSeeded();
    const [c, r, a, sp, sf, mc, bm, ps, ds, te, tools, docs, vq, convs, msgs, diags, dm, rc, tj] =
      await Promise.all([
        db.knowledgeConcepts.toArray(),
        db.knowledgeResources.toArray(),
        db.specialistAgents.toArray(),
        db.studioProjects.toArray(),
        db.studioFiles.toArray(),
        db.aiModelConfig.get('default_ai_config'),
        db.benchmarkRuns.toArray(),
        db.professorSessions.toArray(),
        db.datasetRecords.toArray(),
        db.teachingExamples.toArray(),
        db.aiTools.toArray(),
        db.uploadedDocuments.toArray(),
        db.verificationQueue.toArray(),
        db.chatConversations.toArray(),
        db.chatMessages.toArray(),
        db.savedDiagrams.toArray(),
        db.discoveredModels.toArray(),
        db.modelRouterConfig.get('default_model_router'),
        db.trainingJobs.toArray(),
      ]);

    setConcepts(c.sort((x, y) => x.subject.localeCompare(y.subject) || x.chapter.localeCompare(y.chapter)));
    setResources(r.sort((x, y) => x.source_priority - y.source_priority || y.created_at.localeCompare(x.created_at)));
    setAgents(a.sort((x, y) => Number(y.is_builtin) - Number(x.is_builtin) || x.name.localeCompare(y.name)));
    setStudioProjects(sp.sort((x, y) => x.created_at.localeCompare(y.created_at)));
    setStudioFiles(sf.sort((x, y) => (x.folder ?? '').localeCompare(y.folder ?? '') || x.name.localeCompare(y.name)));
    setModelConfig(mc ?? buildDefaultAIModelConfig());
    setBenchmarkRuns(bm.sort((x, y) => y.run_at.localeCompare(x.run_at)));
    setProfessorSessions(ps.sort((x, y) => y.updated_at.localeCompare(x.updated_at)));
    setDatasetRecords(ds.sort((x, y) => x.subject.localeCompare(y.subject) || x.id.localeCompare(y.id)));
    setTeachingExamples(te.sort((x, y) => x.subject.localeCompare(y.subject) || x.chapter.localeCompare(y.chapter)));
    setAiTools(tools.sort((x, y) => Number(y.is_builtin) - Number(x.is_builtin) || x.name.localeCompare(y.name)));
    setUploadedDocuments(docs.sort((x, y) => y.created_at.localeCompare(x.created_at)));
    setVerificationQueue(vq.sort((x, y) => y.created_at.localeCompare(x.created_at)));
    setChatConversations(
      convs.sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.updatedAt.localeCompare(x.updatedAt))
    );
    setChatMessages(msgs.sort((x, y) => x.createdAt.localeCompare(y.createdAt)));
    setSavedDiagrams(diags.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)));
    setDiscoveredModels(
      dm.sort((x, y) => x.providerName.localeCompare(y.providerName) || x.displayName.localeCompare(y.displayName))
    );
    setModelRouterConfig(rc ?? buildDefaultModelRouterConfig());
    setTrainingJobs(tj.sort((x, y) => y.startedAt.localeCompare(x.startedAt)));
    setQieReady(true);
  }, []);

  useEffect(() => {
    void refreshQIE();
  }, [refreshQIE]);

  // Targeted incremental writes below — avoids reloading 16 Dexie tables on every mutation (Part 6 perf fix)

  const saveConcept = useCallback(async (concept: KnowledgeConceptNode) => {
    const updated = { ...concept, updated_at: new Date().toISOString() };
    await db.knowledgeConcepts.put(updated);
    setConcepts((prev) =>
      upsertById(prev, updated, (x, y) => x.subject.localeCompare(y.subject) || x.chapter.localeCompare(y.chapter))
    );
  }, []);

  const addResourceDocument: QIEContextValue['addResourceDocument'] = useCallback(async (doc) => {
    const now = new Date().toISOString();
    const chunks = chunkResourceText(doc.raw_content, doc.title);
    const record: KnowledgeResourceDocument = {
      id: `res_${generateUuid()}`,
      title: doc.title.trim(),
      subject: doc.subject,
      chapter: doc.chapter?.trim() || undefined,
      source_priority: doc.source_priority,
      source_type: doc.source_type,
      author_or_publisher: doc.author_or_publisher.trim() || 'Personal Resource',
      filename: doc.filename,
      raw_content: doc.raw_content,
      chunks,
      linked_concept_ids: [],
      created_at: now,
      updated_at: now,
    };
    await db.knowledgeResources.put(record);
    setResources((prev) =>
      upsertById(
        prev,
        record,
        (x, y) => x.source_priority - y.source_priority || y.created_at.localeCompare(x.created_at)
      )
    );
    return record;
  }, []);

  const deleteResourceDocument = useCallback(async (id: string) => {
    await db.knowledgeResources.delete(id);
    setResources((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveAgent = useCallback(async (agent: SpecialistAgentRecord) => {
    const updated = { ...agent, updated_at: new Date().toISOString() };
    await db.specialistAgents.put(updated);
    setAgents((prev) =>
      upsertById(prev, updated, (x, y) => Number(y.is_builtin) - Number(x.is_builtin) || x.name.localeCompare(y.name))
    );
  }, []);

  const deleteAgent = useCallback(async (id: string) => {
    await db.specialistAgents.delete(id);
    setAgents((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveStudioFile = useCallback(async (file: StudioFileRecord, revisionNote?: string) => {
    const now = new Date().toISOString();
    const existing = await db.studioFiles.get(file.id);
    const prevRevs = file.revisions ?? existing?.revisions ?? [];
    const nextRevs =
      existing && existing.content !== file.content
        ? [
            {
              id: `rev_${generateUuid().slice(0, 8)}`,
              saved_at: now,
              note: revisionNote || 'Saved snapshot',
              content: existing.content,
            },
            ...prevRevs,
          ].slice(0, 15)
        : prevRevs;

    const updated: StudioFileRecord = {
      ...file,
      revisions: nextRevs,
      updated_at: now,
    };
    await db.studioFiles.put(updated);
    setStudioFiles((prev) =>
      upsertById(
        prev,
        updated,
        (x, y) => (x.folder ?? '').localeCompare(y.folder ?? '') || x.name.localeCompare(y.name)
      )
    );
  }, []);

  const createStudioFile = useCallback(
    async (
      projectId: string,
      name: string,
      language: StudioFileRecord['language'],
      content: string,
      folder?: string
    ) => {
      const record: StudioFileRecord = {
        id: `file_${generateUuid()}`,
        project_id: projectId,
        folder: folder?.trim() || 'solvers/custom',
        name: name.trim(),
        language,
        content,
        is_registered_tool: false,
        revisions: [],
        updated_at: new Date().toISOString(),
      };
      await db.studioFiles.put(record);
      setStudioFiles((prev) =>
        upsertById(
          prev,
          record,
          (x, y) => (x.folder ?? '').localeCompare(y.folder ?? '') || x.name.localeCompare(y.name)
        )
      );
      return record;
    },
    []
  );

  const deleteStudioFile = useCallback(async (id: string) => {
    await db.studioFiles.delete(id);
    setStudioFiles((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const createStudioProject = useCallback(async (name: string, description: string) => {
    const now = new Date().toISOString();
    const record: StudioProjectRecord = {
      id: `proj_${generateUuid()}`,
      name: name.trim(),
      description: description.trim(),
      created_at: now,
      updated_at: now,
    };
    await db.studioProjects.put(record);
    setStudioProjects((prev) => upsertById(prev, record, (x, y) => x.created_at.localeCompare(y.created_at)));
    return record;
  }, []);

  const importStudioBundle = useCallback(
    async (bundle: {
      projects?: StudioProjectRecord[];
      files?: StudioFileRecord[];
      tools?: AIToolDefinition[];
    }) => {
      if (Array.isArray(bundle.projects) && bundle.projects.length > 0) {
        await db.studioProjects.bulkPut(bundle.projects);
      }
      const filesCount = Array.isArray(bundle.files) ? bundle.files.length : 0;
      if (filesCount > 0 && bundle.files) {
        await db.studioFiles.bulkPut(bundle.files);
      }
      const toolsCount = Array.isArray(bundle.tools) ? bundle.tools.length : 0;
      if (toolsCount > 0 && bundle.tools) {
        await db.aiTools.bulkPut(bundle.tools);
      }
      await refreshQIE();
      return { filesImported: filesCount, toolsImported: toolsCount };
    },
    [refreshQIE]
  );

  const updateModelConfig = useCallback(async (patch: Partial<AIModelConfigRecord>) => {
    const current = (await db.aiModelConfig.get('default_ai_config')) ?? buildDefaultAIModelConfig();
    const updated: AIModelConfigRecord = {
      ...current,
      ...patch,
      id: 'default_ai_config',
      updated_at: new Date().toISOString(),
    };
    await db.aiModelConfig.put(updated);
    setModelConfig(updated);
  }, []);

  const toggleComponentEnabled = useCallback(async (componentId: string) => {
    const current = (await db.aiModelConfig.get('default_ai_config')) ?? buildDefaultAIModelConfig();
    const disabled = new Set(current.disabled_component_ids ?? []);
    if (disabled.has(componentId)) {
      disabled.delete(componentId);
    } else {
      disabled.add(componentId);
    }
    const updated: AIModelConfigRecord = {
      ...current,
      disabled_component_ids: Array.from(disabled),
      updated_at: new Date().toISOString(),
    };
    await db.aiModelConfig.put(updated);
    setModelConfig(updated);
  }, []);

  const resetProviderCircuit = useCallback(async (provider: AIInferenceMode) => {
    const current = (await db.aiModelConfig.get('default_ai_config')) ?? buildDefaultAIModelConfig();
    const health = { ...(current.provider_health ?? {}) };
    const existing = health[provider];
    health[provider] = {
      provider,
      consecutive_failures: 0,
      circuit_open: false,
      last_error: undefined,
      last_checked_at: new Date().toISOString(),
      tokens_used: existing?.tokens_used ?? 0,
      total_calls: existing?.total_calls ?? 0,
      avg_latency_ms: existing?.avg_latency_ms ?? 0,
    };
    const updated: AIModelConfigRecord = {
      ...current,
      provider_health: health,
      updated_at: new Date().toISOString(),
    };
    await db.aiModelConfig.put(updated);
    setModelConfig(updated);
  }, []);

  const appendModelLog = useCallback(async (entry: Omit<ModelExecutionLog, 'id' | 'timestamp'>) => {
    const current = (await db.aiModelConfig.get('default_ai_config')) ?? buildDefaultAIModelConfig();
    const now = new Date().toISOString();
    const log: ModelExecutionLog = {
      ...entry,
      id: `log_${generateUuid()}`,
      timestamp: now,
    };

    const healthMap = { ...(current.provider_health ?? {}) };
    const prev = healthMap[entry.mode] ?? {
      provider: entry.mode,
      consecutive_failures: 0,
      circuit_open: false,
      tokens_used: 0,
      total_calls: 0,
      avg_latency_ms: 0,
    };
    const nextCalls = prev.total_calls + 1;
    const nextAvg = Math.round(((prev.avg_latency_ms * prev.total_calls + entry.duration_ms) / nextCalls) * 100) / 100;
    const nextFailures = entry.success ? 0 : prev.consecutive_failures + 1;
    const retryLimit = current.max_retries ?? 2;

    healthMap[entry.mode] = {
      provider: entry.mode,
      consecutive_failures: nextFailures,
      circuit_open: entry.mode !== 'non_generative_qie' && nextFailures >= retryLimit,
      last_error: entry.success ? prev.last_error : entry.message,
      last_checked_at: now,
      tokens_used: prev.tokens_used + (entry.tokens ?? 0),
      total_calls: nextCalls,
      avg_latency_ms: nextAvg,
    };

    const updated: AIModelConfigRecord = {
      ...current,
      provider_health: healthMap,
      recent_logs: [log, ...(current.recent_logs ?? [])].slice(0, 50),
      updated_at: now,
    };
    await db.aiModelConfig.put(updated);
    setModelConfig(updated);
  }, []);

  const saveBenchmarkRun = useCallback(async (run: BenchmarkRunRecord) => {
    await db.benchmarkRuns.put(run);
    setBenchmarkRuns((prev) => upsertById(prev, run, (x, y) => y.run_at.localeCompare(x.run_at)));
  }, []);

  const saveProfessorSession = useCallback(async (session: ProfessorSessionRecord) => {
    const updated = { ...session, updated_at: new Date().toISOString() };
    await db.professorSessions.put(updated);
    setProfessorSessions((prev) =>
      upsertById(prev, updated, (x, y) => y.updated_at.localeCompare(x.updated_at))
    );
  }, []);

  const deleteProfessorSession = useCallback(async (id: string) => {
    await db.professorSessions.delete(id);
    setProfessorSessions((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveDatasetRecord = useCallback(async (record: JEEDatasetRecord) => {
    const now = new Date().toISOString();
    const updated: JEEDatasetRecord = {
      ...record,
      created_at: record.created_at ?? now,
      updated_at: now,
    };
    await db.datasetRecords.put(updated);
    setDatasetRecords((prev) =>
      upsertById(prev, updated, (x, y) => x.subject.localeCompare(y.subject) || x.id.localeCompare(y.id))
    );
  }, []);

  const bulkImportDatasetRecords = useCallback(async (records: JEEDatasetRecord[]) => {
    if (records.length === 0) return 0;
    await db.datasetRecords.bulkPut(records);
    const fresh = await db.datasetRecords.toArray();
    setDatasetRecords(fresh.sort((x, y) => x.subject.localeCompare(y.subject) || x.id.localeCompare(y.id)));
    return records.length;
  }, []);

  const deleteDatasetRecord = useCallback(async (id: string) => {
    await db.datasetRecords.delete(id);
    setDatasetRecords((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveTeachingExample = useCallback(async (example: AITeachingExampleRecord) => {
    await db.teachingExamples.put(example);
    setTeachingExamples((prev) =>
      upsertById(prev, example, (x, y) => x.subject.localeCompare(y.subject) || x.chapter.localeCompare(y.chapter))
    );
  }, []);

  const saveAITool = useCallback(async (tool: AIToolDefinition) => {
    const updated = { ...tool, updated_at: new Date().toISOString() };
    await db.aiTools.put(updated);
    setAiTools((prev) =>
      upsertById(prev, updated, (x, y) => Number(y.is_builtin) - Number(x.is_builtin) || x.name.localeCompare(y.name))
    );
  }, []);

  const deleteAITool = useCallback(async (id: string) => {
    await db.aiTools.delete(id);
    setAiTools((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveUploadedDocument = useCallback(async (doc: UploadedBookDocumentRecord) => {
    const updated = { ...doc, updated_at: new Date().toISOString() };
    await db.uploadedDocuments.put(updated);
    setUploadedDocuments((prev) =>
      upsertById(prev, updated, (x, y) => y.created_at.localeCompare(x.created_at))
    );
  }, []);

  const deleteUploadedDocument = useCallback(async (id: string) => {
    await db.uploadedDocuments.delete(id);
    await db.verificationQueue.where('document_id').equals(id).delete();
    setUploadedDocuments((prev) => prev.filter((x) => x.id !== id));
    setVerificationQueue((prev) => prev.filter((x) => x.document_id !== id));
  }, []);

  const saveVerificationItems = useCallback(async (items: VerificationQueueItem[]) => {
    if (items.length === 0) return;
    await db.verificationQueue.bulkPut(items);
    const fresh = await db.verificationQueue.toArray();
    setVerificationQueue(fresh.sort((x, y) => y.created_at.localeCompare(x.created_at)));
  }, []);

  const updateVerificationItem = useCallback(async (item: VerificationQueueItem) => {
    const updated = { ...item, updated_at: new Date().toISOString() };
    await db.verificationQueue.put(updated);
    setVerificationQueue((prev) =>
      upsertById(prev, updated, (x, y) => y.created_at.localeCompare(x.created_at))
    );
  }, []);

  const deleteVerificationItem = useCallback(async (id: string) => {
    await db.verificationQueue.delete(id);
    setVerificationQueue((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveChatConversation = useCallback(async (conv: AIChatConversation) => {
    const updated = { ...conv, updatedAt: new Date().toISOString() };
    await db.chatConversations.put(updated);
    setChatConversations((prev) =>
      upsertById(prev, updated, (x, y) => Number(y.pinned) - Number(x.pinned) || y.updatedAt.localeCompare(x.updatedAt))
    );
  }, []);

  const deleteChatConversation = useCallback(async (id: string) => {
    await db.chatConversations.delete(id);
    await db.chatMessages.where('conversationId').equals(id).delete();
    setChatConversations((prev) => prev.filter((x) => x.id !== id));
    setChatMessages((prev) => prev.filter((x) => x.conversationId !== id));
  }, []);

  const saveChatMessage = useCallback(async (msg: AIChatMessage) => {
    await db.chatMessages.put(msg);
    setChatMessages((prev) => upsertById(prev, msg, (x, y) => x.createdAt.localeCompare(y.createdAt)));
  }, []);

  const deleteChatMessagesAfter = useCallback(
    async (conversationId: string, messageId: string, inclusive = false) => {
      const convMsgs = (await db.chatMessages.where('conversationId').equals(conversationId).toArray()).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt)
      );
      const idx = convMsgs.findIndex((m) => m.id === messageId);
      if (idx < 0) return;
      const toRemove = convMsgs.slice(inclusive ? idx : idx + 1).map((m) => m.id);
      if (toRemove.length === 0) return;
      await db.chatMessages.bulkDelete(toRemove);
      const removeSet = new Set(toRemove);
      setChatMessages((prev) => prev.filter((m) => !removeSet.has(m.id)));
    },
    []
  );

  const saveDiagramRecord = useCallback(async (diagram: SavedDiagramRecord) => {
    const updated = { ...diagram, updatedAt: new Date().toISOString() };
    await db.savedDiagrams.put(updated);
    setSavedDiagrams((prev) => upsertById(prev, updated, (x, y) => y.updatedAt.localeCompare(x.updatedAt)));
  }, []);

  const deleteDiagramRecord = useCallback(async (id: string) => {
    await db.savedDiagrams.delete(id);
    setSavedDiagrams((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const upsertDiscoveredModels = useCallback(async (models: DiscoveredModelRecord[]) => {
    if (models.length === 0) return;
    await db.discoveredModels.bulkPut(models);
    setDiscoveredModels((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      for (const m of models) {
        map.set(m.id, m);
      }
      return Array.from(map.values()).sort(
        (x, y) => x.providerName.localeCompare(y.providerName) || x.displayName.localeCompare(y.displayName)
      );
    });
  }, []);

  const saveModelRouterConfig = useCallback(async (patch: Partial<ModelRouterConfigRecord>) => {
    const current = (await db.modelRouterConfig.get('default_model_router')) ?? buildDefaultModelRouterConfig();
    const updated: ModelRouterConfigRecord = {
      ...current,
      ...patch,
      id: 'default_model_router',
      updatedAt: new Date().toISOString(),
    };
    await db.modelRouterConfig.put(updated);
    setModelRouterConfig(updated);
  }, []);

  const saveTrainingJob = useCallback(async (job: TrainingPipelineJobRecord) => {
    await db.trainingJobs.put(job);
    setTrainingJobs((prev) => upsertById(prev, job, (x, y) => y.startedAt.localeCompare(x.startedAt)));
  }, []);

  const deleteTrainingJob = useCallback(async (id: string) => {
    await db.trainingJobs.delete(id);
    setTrainingJobs((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const value = useMemo<QIEContextValue>(
    () => ({
      qieReady,
      concepts,
      resources,
      agents,
      studioProjects,
      studioFiles,
      modelConfig,
      benchmarkRuns,
      professorSessions,
      datasetRecords,
      teachingExamples,
      aiTools,
      uploadedDocuments,
      verificationQueue,
      chatConversations,
      chatMessages,
      savedDiagrams,
      discoveredModels,
      modelRouterConfig,
      trainingJobs,
      refreshQIE,
      saveConcept,
      addResourceDocument,
      deleteResourceDocument,
      saveAgent,
      deleteAgent,
      saveStudioFile,
      createStudioFile,
      deleteStudioFile,
      createStudioProject,
      importStudioBundle,
      updateModelConfig,
      toggleComponentEnabled,
      resetProviderCircuit,
      appendModelLog,
      saveBenchmarkRun,
      saveProfessorSession,
      deleteProfessorSession,
      saveDatasetRecord,
      bulkImportDatasetRecords,
      deleteDatasetRecord,
      saveTeachingExample,
      saveAITool,
      deleteAITool,
      saveUploadedDocument,
      deleteUploadedDocument,
      saveVerificationItems,
      updateVerificationItem,
      deleteVerificationItem,
      saveChatConversation,
      deleteChatConversation,
      saveChatMessage,
      deleteChatMessagesAfter,
      saveDiagramRecord,
      deleteDiagramRecord,
      upsertDiscoveredModels,
      saveModelRouterConfig,
      saveTrainingJob,
      deleteTrainingJob,
    }),
    [
      qieReady,
      concepts,
      resources,
      agents,
      studioProjects,
      studioFiles,
      modelConfig,
      benchmarkRuns,
      professorSessions,
      datasetRecords,
      teachingExamples,
      aiTools,
      uploadedDocuments,
      verificationQueue,
      chatConversations,
      chatMessages,
      savedDiagrams,
      discoveredModels,
      modelRouterConfig,
      trainingJobs,
      refreshQIE,
      saveConcept,
      addResourceDocument,
      deleteResourceDocument,
      saveAgent,
      deleteAgent,
      saveStudioFile,
      createStudioFile,
      deleteStudioFile,
      createStudioProject,
      importStudioBundle,
      updateModelConfig,
      toggleComponentEnabled,
      resetProviderCircuit,
      appendModelLog,
      saveBenchmarkRun,
      saveProfessorSession,
      deleteProfessorSession,
      saveDatasetRecord,
      bulkImportDatasetRecords,
      deleteDatasetRecord,
      saveTeachingExample,
      saveAITool,
      deleteAITool,
      saveUploadedDocument,
      deleteUploadedDocument,
      saveVerificationItems,
      updateVerificationItem,
      deleteVerificationItem,
      saveChatConversation,
      deleteChatConversation,
      saveChatMessage,
      deleteChatMessagesAfter,
      saveDiagramRecord,
      deleteDiagramRecord,
      upsertDiscoveredModels,
      saveModelRouterConfig,
      saveTrainingJob,
      deleteTrainingJob,
    ]
  );

  return <QIEContext.Provider value={value}>{children}</QIEContext.Provider>;
};

export function useQIE(): QIEContextValue {
  const ctx = useContext(QIEContext);
  if (!ctx) throw new Error('useQIE must be used within QIEProvider');
  return ctx;
}
