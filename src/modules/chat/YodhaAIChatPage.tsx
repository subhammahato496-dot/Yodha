import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Edit3,
  FileText,
  Folder,
  Image as ImageIcon,
  Layers,
  Menu,
  MessageSquare,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { useQIE } from '../../hooks/useQIEStore';
import { generateUuid } from '../../database/local-db';
import { MathText } from '../../components/common/MathText';
import {
  buildIntentAwareLLMPrompt,
  classifyChatIntent,
  formatProviderSourceLabel,
  getIntentDisplayLabel,
  resolveLocalChatResponse,
  validateChatInput,
} from '../../chat/chatPipeline';
import {
  discoverProviderModelsApi,
  fetchExternalProviders,
  fetchModelCatalogue,
  ProviderClientError,
  streamExternalProviderChat,
  testSingleModelApi,
} from '../../services/providerClient';
import { useBackOverlay } from '../../navigation/YodhaNavigationContext';
import { UniversalModelSelectorModal } from '../../components/ai/UniversalModelSelectorModal';
import {
  findAlternativeModels,
  isCacheStale,
  isModelSelectableForNewRequests,
  LOCAL_MODEL_ID,
  LOCAL_PROVIDER_ID,
  resolveRoutedModel,
  ROUTER_TASK_META,
} from '../../engine/modelRouter';
import type {
  AIChatAttachment,
  AIChatConversation,
  AIChatMessage,
  AIChatMode,
  ChatVerificationStatusLabel,
  DiscoveredModelRecord,
  ExternalProviderRecord,
  RouterTaskCategory,
  StructuredProviderError,
} from '../../types/qie';

const CHAT_FOLDERS = [
  'All',
  'General',
  'Physics',
  'Chemistry',
  'Mathematics',
  'PYQ Doubt',
  'Mock Analysis',
] as const;

const MODE_OPTIONS: { id: AIChatMode; label: string; promptHint: string }[] = [
  { id: 'general', label: 'General', promptHint: 'Adaptive conversational and academic mode.' },
  { id: 'solve', label: 'Solve', promptHint: 'Solve accurately with complete equations and SI unit checks.' },
  { id: 'concept_explain', label: 'Concept Explain', promptHint: 'Explain core principles, physical intuition, and formula limits.' },
  { id: 'step_by_step', label: 'Step-by-Step', promptHint: 'Break into numbered logical steps with intermediate verifications.' },
  { id: 'alternative_methods', label: 'Alt Methods', promptHint: 'Show standard method plus faster exam/symmetry shortcuts.' },
  { id: 'graduated_hints', label: 'Hints Only', promptHint: 'Give 3 graduated hints without spoiling the final answer.' },
  { id: 'mistake_analysis', label: 'Mistake Check', promptHint: 'Identify conceptual, sign, unit, or assumption traps.' },
  { id: 'practice_generator', label: 'Similar Practice', promptHint: 'Create 2 related JEE practice variations with answer keys.' },
];

export const YodhaAIChatPage: React.FC = () => {
  const { questions, subjects, chapters } = useQForge();
  const {
    concepts,
    resources,
    uploadedDocuments,
    agents,
    modelConfig,
    chatConversations,
    chatMessages,
    savedDiagrams,
    discoveredModels: cachedDiscoveredModels,
    modelRouterConfig,
    saveChatConversation,
    deleteChatConversation,
    saveChatMessage,
    deleteChatMessagesAfter,
    upsertDiscoveredModels,
    saveModelRouterConfig,
  } = useQIE();

  const [providers, setProviders] = useState<ExternalProviderRecord[]>([]);
  const [serverModels, setServerModels] = useState<DiscoveredModelRecord[]>([]);
  const [lastCatalogRefreshedAt, setLastCatalogRefreshedAt] = useState<string | null>(null);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [selectedMode, setSelectedMode] = useState<AIChatMode>('general');
  const [selectedTask, setSelectedTask] = useState<RouterTaskCategory>('difficult_jee');
  const [selectedProviderId, setSelectedProviderId] = useState<string>(LOCAL_PROVIDER_ID);
  const [selectedModel, setSelectedModel] = useState<string>(LOCAL_MODEL_ID);
  const [ragEnabled, setRagEnabled] = useState<boolean>(true);
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [testingModelKey, setTestingModelKey] = useState<string | null>(null);

  // Sidebar & filters
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('All');
  const [showArchived, setShowArchived] = useState(false);
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Composer state
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<AIChatAttachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingDraft, setStreamingDraft] = useState('');
  const [streamingMeta, setStreamingMeta] = useState<{ providerLabel: string; modelUsed: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [chatError, setChatError] = useState<StructuredProviderError | null>(null);

  // Picker modals
  const [questionPickerOpen, setQuestionPickerOpen] = useState(false);
  const [questionPickerSearch, setQuestionPickerSearch] = useState('');
  const [diagramPickerOpen, setDiagramPickerOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  useBackOverlay(sidebarOpen, () => setSidebarOpen(false), 'chat-sidebar-drawer');
  useBackOverlay(questionPickerOpen, () => setQuestionPickerOpen(false), 'chat-question-picker');
  useBackOverlay(diagramPickerOpen, () => setDiagramPickerOpen(false), 'chat-diagram-picker');

  // Merge server models + IndexedDB cache
  const allDiscoveredModels = useMemo(() => {
    const map = new Map<string, DiscoveredModelRecord>();
    for (const m of cachedDiscoveredModels) map.set(m.id, m);
    for (const m of serverModels) map.set(m.id, m);
    return Array.from(map.values());
  }, [cachedDiscoveredModels, serverModels]);

  // Load external providers & cached model catalogue from backend
  useEffect(() => {
    Promise.all([
      fetchExternalProviders().catch(() => [] as ExternalProviderRecord[]),
      fetchModelCatalogue().catch(() => ({ models: [], providers: [], lastRefreshedByProvider: {} })),
    ]).then(([list, cat]) => {
      const mergedProviders = cat.providers.length > 0 ? cat.providers : list;
      setProviders(mergedProviders);
      if (cat.models.length > 0) {
        setServerModels(cat.models);
        void upsertDiscoveredModels(cat.models);
      }
      const timestamps = Object.values(cat.lastRefreshedByProvider).filter((x): x is string => Boolean(x));
      if (timestamps.length > 0) {
        setLastCatalogRefreshedAt(timestamps.sort().reverse()[0]);
      }
    });
  }, [upsertDiscoveredModels]);

  // Select most recent active conversation on initial load
  useEffect(() => {
    if (!activeConvId && chatConversations.length > 0) {
      const firstActive = chatConversations.find((c) => !c.archived) ?? chatConversations[0];
      if (firstActive) {
        setActiveConvId(firstActive.id);
        setSelectedProviderId(firstActive.activeProviderId || LOCAL_PROVIDER_ID);
        setSelectedModel(firstActive.activeModel || LOCAL_MODEL_ID);
        setRagEnabled(firstActive.ragEnabled ?? true);
      }
    }
  }, [activeConvId, chatConversations]);

  const activeConversation = useMemo(
    () => chatConversations.find((c) => c.id === activeConvId) ?? null,
    [chatConversations, activeConvId]
  );

  const activeMessages = useMemo(
    () =>
      chatMessages
        .filter((m) => m.conversationId === activeConvId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [chatMessages, activeConvId]
  );

  const enabledExternalProviders = useMemo(
    () => providers.filter((p) => p.enabled),
    [providers]
  );

  const activeExternalProvider = useMemo(
    () => enabledExternalProviders.find((p) => p.id === selectedProviderId) ?? null,
    [enabledExternalProviders, selectedProviderId]
  );

  // Detect if the active conversation's historical model is now unavailable or retired
  const unavailableSelectedModel = useMemo(() => {
    if (selectedProviderId === LOCAL_PROVIDER_ID) return null;
    const found = allDiscoveredModels.find(
      (m) => m.providerId === selectedProviderId && m.modelId === selectedModel
    );
    if (found && !isModelSelectableForNewRequests(found)) {
      return found;
    }
    return null;
  }, [allDiscoveredModels, selectedProviderId, selectedModel]);

  const suggestedAlternatives = useMemo(
    () =>
      unavailableSelectedModel
        ? findAlternativeModels(allDiscoveredModels, providers, unavailableSelectedModel.id, 3)
        : [],
    [unavailableSelectedModel, allDiscoveredModels, providers]
  );

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return chatConversations.filter((c) => {
      if (showArchived ? !c.archived : c.archived) return false;
      if (folderFilter !== 'All' && c.folder !== folderFilter) return false;
      if (q && !c.title.toLowerCase().includes(q) && !c.folder.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [chatConversations, searchTerm, folderFilter, showArchived]);

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);

  const filteredQuestions = useMemo(() => {
    const q = questionPickerSearch.trim().toLowerCase();
    return questions
      .filter((item) => {
        if (!q) return true;
        return (
          item.code.toLowerCase().includes(q) ||
          item.question_text.toLowerCase().includes(q) ||
          (chapterById.get(item.chapter_id) ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [questions, questionPickerSearch, chapterById]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, streamingDraft]);

  const handleSelectConversation = (conv: AIChatConversation) => {
    setActiveConvId(conv.id);
    setSelectedProviderId(conv.activeProviderId || LOCAL_PROVIDER_ID);
    setSelectedModel(conv.activeModel || LOCAL_MODEL_ID);
    setRagEnabled(conv.ragEnabled ?? true);
    setSidebarOpen(false);
    setChatError(null);
  };

  const handleNewConversation = async (folder = folderFilter === 'All' ? 'General' : folderFilter) => {
    const now = new Date().toISOString();
    const conv: AIChatConversation = {
      id: generateUuid(),
      title: 'New JEE Session',
      folder,
      pinned: false,
      archived: false,
      activeProviderId: selectedProviderId,
      activeModel: selectedModel,
      ragEnabled,
      createdAt: now,
      updatedAt: now,
    };
    await saveChatConversation(conv);
    setActiveConvId(conv.id);
    setSidebarOpen(false);
    setChatError(null);
    return conv;
  };

  const handleRefreshDiscoveredModels = async (providerId?: string) => {
    setRefreshingModels(true);
    try {
      const res = await discoverProviderModelsApi(providerId);
      if (res.providers.length > 0) setProviders(res.providers);
      if (res.models.length > 0) {
        setServerModels(res.models);
        await upsertDiscoveredModels(res.models);
      }
      setLastCatalogRefreshedAt(new Date().toISOString());
    } catch {
      // Keep cached catalogue intact if offline or provider unreachable
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleOpenModelSelector = () => {
    setModelModalOpen(true);
    if (isCacheStale(lastCatalogRefreshedAt, 15) && !refreshingModels) {
      void handleRefreshDiscoveredModels();
    }
  };

  const handleTestSingleModel = async (providerId: string, modelId: string) => {
    const key = `${providerId}::${modelId}`;
    setTestingModelKey(key);
    try {
      const res = await testSingleModelApi(providerId, modelId);
      setServerModels((prev) => {
        const exists = prev.some((m) => m.id === res.model.id);
        return exists ? prev.map((m) => (m.id === res.model.id ? res.model : m)) : [res.model, ...prev];
      });
      await upsertDiscoveredModels([res.model]);
    } catch {
      // Handled gracefully
    } finally {
      setTestingModelKey(null);
    }
  };

  const handleSelectProviderAndModel = async (nextProviderId: string, nextModel: string) => {
    setSelectedProviderId(nextProviderId);
    setSelectedModel(nextModel);
    setChatError(null);
    if (activeConversation) {
      await saveChatConversation({
        ...activeConversation,
        activeProviderId: nextProviderId,
        activeModel: nextModel,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleToggleFavoriteModel = (modelKey: string) => {
    const exists = modelRouterConfig.favoriteModelKeys.includes(modelKey);
    const next = exists
      ? modelRouterConfig.favoriteModelKeys.filter((k) => k !== modelKey)
      : [modelKey, ...modelRouterConfig.favoriteModelKeys];
    void saveModelRouterConfig({ favoriteModelKeys: next });
  };

  const handleSetDefaultModel = (modelKey: string) => {
    void saveModelRouterConfig({ defaultModelKey: modelKey });
  };

  const handleToggleRag = async () => {
    const next = !ragEnabled;
    setRagEnabled(next);
    if (activeConversation) {
      await saveChatConversation({
        ...activeConversation,
        ragEnabled: next,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachments((prev) => [
          ...prev,
          {
            id: generateUuid(),
            type: 'image',
            name: file.name,
            mimeType: file.type,
            previewDataUrl: reader.result as string,
          },
        ]);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDocumentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result.slice(0, 4000) : '';
      setAttachments((prev) => [
        ...prev,
        {
          id: generateUuid(),
          type: 'document',
          name: file.name,
          mimeType: file.type || 'text/plain',
          textContent: text,
        },
      ]);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const generateAssistantResponse = async (
    conv: AIChatConversation,
    historyUpToUser: AIChatMessage[],
    mode: AIChatMode
  ) => {
    const lastUser = historyUpToUser[historyUpToUser.length - 1];
    if (!lastUser) return;

    const myRequestSeq = ++requestSeqRef.current;
    setChatError(null);
    setIsStreaming(true);
    setStreamingDraft('');

    const combinedPrompt = [
      lastUser.content,
      ...(lastUser.attachments ?? [])
        .filter((a) => a.textContent)
        .map((a) => `\n[Attached ${a.type}: ${a.name}]\n${a.textContent}`),
    ]
      .join('\n')
      .trim();

    const validation = validateChatInput(lastUser.content, lastUser.attachments);
    const detectedIntent = classifyChatIntent(
      validation.sanitizedText || combinedPrompt,
      historyUpToUser.slice(0, -1),
      lastUser.attachments ?? []
    );

    // Resolve provider & model through Intelligent Model Router (honoring manual vs auto + transparent fallback disclosure)
    const routing = resolveRoutedModel({
      task: selectedTask,
      config: modelRouterConfig,
      catalogue: allDiscoveredModels,
      providers,
      manualProviderId: selectedProviderId,
      manualModelId: selectedModel,
    });

    if (routing.blockedReason) {
      const blockedErr: StructuredProviderError = {
        category: 'not_found_404',
        httpStatus: 404,
        title: 'Selected Model Unavailable',
        message: routing.blockedReason,
        correctiveAction: 'Select an active model from the Universal Model Selector or enable Transparent Fallback in Model Router.',
      };
      setChatError(blockedErr);
      setIsStreaming(false);
      setStreamingDraft('');
      setStreamingMeta(null);
      return;
    }

    const useProviderApi = routing.isExternal && routing.providerId !== LOCAL_PROVIDER_ID;
    const routedProviderRecord = providers.find((p) => p.id === routing.providerId) ?? null;
    const isLocalLlmProvider =
      routedProviderRecord?.providerType === 'local_llm' ||
      routedProviderRecord?.providerType === 'self_hosted';
    const honestProviderLabel = useProviderApi
      ? formatProviderSourceLabel(routedProviderRecord, routing.providerLabel)
      : 'YODHA Local Tools';

    setStreamingMeta({ providerLabel: honestProviderLabel, modelUsed: routing.modelId });

    // Local deterministic tools / Knowledge Retrieval / Intent Router (NO fake local LLM claim!)
    if (!useProviderApi) {
      const localReply = resolveLocalChatResponse({
        prompt: lastUser.content,
        history: historyUpToUser,
        mode,
        ragEnabled,
        attachments: lastUser.attachments ?? [],
        concepts,
        resources,
        uploadedDocuments,
        agents,
        modelConfig,
      });

      // Drop stale response if user started a newer request
      if (myRequestSeq !== requestSeqRef.current) return;

      const assistantMsg: AIChatMessage = {
        id: generateUuid(),
        conversationId: conv.id,
        role: 'assistant',
        content: localReply.content,
        mode,
        providerId: LOCAL_PROVIDER_ID,
        providerLabel: localReply.providerLabel,
        modelUsed: localReply.modelUsed,
        isExternalAI: false,
        intentCategory: localReply.intent.category,
        sourceSystems: localReply.sourceSystems,
        verificationStatusLabel: localReply.verificationStatusLabel,
        knowledgeCitations: localReply.citations,
        fallbackNotice: routing.fallbackNotice ?? undefined,
        createdAt: new Date().toISOString(),
      };
      await saveChatMessage(assistantMsg);
      await saveChatConversation({
        ...conv,
        updatedAt: assistantMsg.createdAt,
      });
      setIsStreaming(false);
      setStreamingDraft('');
      setStreamingMeta(null);
      return;
    }

    // Connected Local LLM (Ollama) OR External AI Provider (Gemini / OpenAI / Claude / Compatible)
    const controller = new AbortController();
    abortRef.current = controller;

    const llmPromptBundle = buildIntentAwareLLMPrompt({
      prompt: combinedPrompt,
      intent: detectedIntent,
      mode,
      ragEnabled,
      concepts,
      resources,
      uploadedDocuments,
      attachments: lastUser.attachments ?? [],
      providerLabel: honestProviderLabel,
    });

    const apiMessages = historyUpToUser
      .filter((m) => !m.error)
      .slice(-16)
      .map((m) => {
        const textParts = [
          m.content,
          ...(m.attachments ?? [])
            .filter((a) => a.textContent)
            .map((a) => `\n[Attachment ${a.name}]: ${a.textContent}`),
        ].join('\n');

        const images = (m.attachments ?? [])
          .filter((a) => a.type === 'image' && a.previewDataUrl?.startsWith('data:image/'))
          .map((a) => {
            const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(a.previewDataUrl ?? '');
            return match ? { mimeType: match[1], base64Data: match[2] } : null;
          })
          .filter((x): x is { mimeType: string; base64Data: string } => x !== null);

        return {
          role: m.role,
          content: textParts,
          ...(images.length > 0 ? { images } : {}),
        };
      });

    let streamedText = '';
    let aborted = false;
    try {
      const result = await streamExternalProviderChat(
        {
          providerId: routing.providerId,
          model: routing.modelId,
          systemPrompt: llmPromptBundle.systemPrompt,
          messages: apiMessages,
        },
        {
          signal: controller.signal,
          onChunk: (delta) => {
            if (myRequestSeq !== requestSeqRef.current) return;
            streamedText += delta;
            setStreamingDraft(streamedText);
          },
        }
      );

      if (myRequestSeq !== requestSeqRef.current) return;

      const resolvedProviderName = formatProviderSourceLabel(
        routedProviderRecord,
        result.providerLabel || routing.providerLabel
      );
      const combinedSystems = Array.from(
        new Set([resolvedProviderName, ...llmPromptBundle.extraSourceSystems])
      );
      const verificationLabel: ChatVerificationStatusLabel = llmPromptBundle.computedCheck
        ? llmPromptBundle.computedCheck.verificationStatusLabel
        : llmPromptBundle.citations.length > 0
          ? 'Answer source-supported'
          : 'Answer generated';

      const finalMsg: AIChatMessage = {
        id: generateUuid(),
        conversationId: conv.id,
        role: 'assistant',
        content: result.text || streamedText || 'Empty response returned by provider.',
        mode,
        providerId: routing.providerId,
        providerLabel: resolvedProviderName,
        modelUsed: result.modelUsed || routing.modelId,
        isExternalAI: !isLocalLlmProvider,
        intentCategory: detectedIntent.category,
        sourceSystems: combinedSystems,
        verificationStatusLabel: verificationLabel,
        knowledgeCitations: llmPromptBundle.citations,
        fallbackNotice: routing.fallbackNotice ?? undefined,
        createdAt: new Date().toISOString(),
      };
      await saveChatMessage(finalMsg);
      await saveChatConversation({
        ...conv,
        updatedAt: finalMsg.createdAt,
      });
    } catch (err) {
      if (myRequestSeq !== requestSeqRef.current) return;

      if (err instanceof DOMException && err.name === 'AbortError') {
        if (streamedText.trim()) {
          const partialMsg: AIChatMessage = {
            id: generateUuid(),
            conversationId: conv.id,
            role: 'assistant',
            content: streamedText,
            mode,
            providerId: routing.providerId,
            providerLabel: honestProviderLabel,
            modelUsed: routing.modelId,
            isExternalAI: !isLocalLlmProvider,
            intentCategory: detectedIntent.category,
            sourceSystems: [honestProviderLabel],
            verificationStatusLabel: 'Answer generated',
            knowledgeCitations: llmPromptBundle.citations,
            aborted: true,
            fallbackNotice: routing.fallbackNotice ?? undefined,
            createdAt: new Date().toISOString(),
          };
          await saveChatMessage(partialMsg);
        }
      } else {
        const structured: StructuredProviderError =
          err instanceof ProviderClientError && err.structured
            ? err.structured
            : {
                category: 'network',
                title: 'Provider Request Failed',
                message: err instanceof Error ? err.message : 'AI provider request failed.',
                correctiveAction: 'Verify the provider in AI Provider Centre, retry, or switch to YODHA Local Tools.',
              };
        setChatError(structured);
        const errorRecord: AIChatMessage = {
          id: generateUuid(),
          conversationId: conv.id,
          role: 'assistant',
          content: `${structured.title}: ${structured.message}`,
          mode,
          providerId: routing.providerId,
          providerLabel: honestProviderLabel,
          modelUsed: routing.modelId,
          isExternalAI: !isLocalLlmProvider,
          intentCategory: detectedIntent.category,
          sourceSystems: [honestProviderLabel],
          verificationStatusLabel: 'Answer generated',
          error: structured.message,
          structuredError: structured,
          createdAt: new Date().toISOString(),
        };
        await saveChatMessage(errorRecord);
      }
    } finally {
      if (myRequestSeq === requestSeqRef.current) {
        abortRef.current = null;
        setIsStreaming(false);
        setStreamingMeta(null);
        setStreamingDraft('');
      }
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const validation = validateChatInput(inputText, attachments);
    if (!validation.valid || isStreaming) return;

    const trimmed = validation.sanitizedText;
    let conv = activeConversation;
    const isFreshConv = !conv;
    if (!conv) {
      conv = await handleNewConversation();
    }

    const now = new Date().toISOString();
    const userMsg: AIChatMessage = {
      id: generateUuid(),
      conversationId: conv.id,
      role: 'user',
      content: trimmed || 'Analyze attached item(s).',
      mode: selectedMode,
      attachments: attachments.length > 0 ? [...attachments] : undefined,
      providerId: selectedProviderId,
      providerLabel: activeExternalProvider
        ? formatProviderSourceLabel(activeExternalProvider)
        : 'YODHA Local Tools',
      modelUsed: selectedModel,
      isExternalAI:
        selectedProviderId !== LOCAL_PROVIDER_ID &&
        activeExternalProvider?.providerType !== 'local_llm' &&
        activeExternalProvider?.providerType !== 'self_hosted',
      createdAt: now,
    };

    const nextTitle =
      conv.title === 'New JEE Session' && trimmed
        ? trimmed.slice(0, 48) + (trimmed.length > 48 ? '…' : '')
        : conv.title;

    const updatedConv: AIChatConversation = {
      ...conv,
      title: nextTitle,
      activeProviderId: selectedProviderId,
      activeModel: selectedModel,
      ragEnabled,
      updatedAt: now,
    };

    setInputText('');
    setAttachments([]);
    await saveChatConversation(updatedConv);
    await saveChatMessage(userMsg);

    const history = isFreshConv ? [userMsg] : [...activeMessages, userMsg];
    await generateAssistantResponse(updatedConv, history, selectedMode);
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
  };

  const handleRegenerate = async (assistantMsg: AIChatMessage) => {
    if (!activeConversation || isStreaming) return;
    const idx = activeMessages.findIndex((m) => m.id === assistantMsg.id);
    if (idx <= 0) return;
    const historyBefore = activeMessages.slice(0, idx);
    await deleteChatMessagesAfter(activeConversation.id, assistantMsg.id, true);
    await generateAssistantResponse(activeConversation, historyBefore, assistantMsg.mode ?? selectedMode);
  };

  const handleSaveEditAndResend = async (userMsg: AIChatMessage) => {
    if (!activeConversation || !editDraft.trim() || isStreaming) return;
    const idx = activeMessages.findIndex((m) => m.id === userMsg.id);
    if (idx < 0) return;
    const updatedUserMsg: AIChatMessage = {
      ...userMsg,
      content: editDraft.trim(),
    };
    await deleteChatMessagesAfter(activeConversation.id, userMsg.id, false);
    await saveChatMessage(updatedUserMsg);
    setEditingMsgId(null);
    setEditDraft('');
    const historyUpToEdited = [...activeMessages.slice(0, idx), updatedUserMsg];
    await generateAssistantResponse(activeConversation, historyUpToEdited, updatedUserMsg.mode ?? selectedMode);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleRenameSubmit = async (conv: AIChatConversation) => {
    const next = renameDraft.trim();
    if (next) {
      await saveChatConversation({ ...conv, title: next, updatedAt: new Date().toISOString() });
    }
    setRenamingConvId(null);
    setRenameDraft('');
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={() => void handleNewConversation()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Conversation
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Filter by folder"
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-200"
          >
            {CHAT_FOLDERS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium border ${
              showArchived
                ? 'border-[#D8A84E] text-[#D8A84E] bg-[#D8A84E]/10'
                : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            {showArchived ? 'Archived' : 'Active'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredConversations.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 p-3 text-center">
            No {showArchived ? 'archived' : 'active'} conversations yet.
          </p>
        ) : (
          filteredConversations.map((conv) => {
            const isSelected = conv.id === activeConvId;
            return (
              <div
                key={conv.id}
                className={`rounded-lg border px-2.5 py-2 transition-colors ${
                  isSelected
                    ? 'border-[#D8A84E]/60 bg-[#9E1B1B]/12 dark:bg-[#9E1B1B]/20'
                    : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {renamingConvId === conv.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRenameSubmit(conv);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      autoFocus
                      className="flex-1 min-w-0 rounded border border-[#D8A84E] bg-white dark:bg-slate-950 px-1.5 py-0.5 text-xs"
                    />
                    <button
                      type="submit"
                      aria-label="Save title"
                      className="p-1 text-emerald-600 dark:text-emerald-400"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSelectConversation(conv)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6] truncate flex items-center gap-1">
                        {conv.pinned && <Pin className="w-3 h-3 text-[#D8A84E] shrink-0" />}
                        <span className="truncate">{conv.title}</span>
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <Folder className="w-2.5 h-2.5" />
                        <span>{conv.folder}</span>
                      </p>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void saveChatConversation({
                            ...conv,
                            pinned: !conv.pinned,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        aria-label={conv.pinned ? `Unpin ${conv.title}` : `Pin ${conv.title}`}
                        className="p-1 text-slate-400 hover:text-[#D8A84E]"
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingConvId(conv.id);
                          setRenameDraft(conv.title);
                        }}
                        aria-label={`Rename ${conv.title}`}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void saveChatConversation({
                            ...conv,
                            archived: !conv.archived,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        aria-label={conv.archived ? `Unarchive ${conv.title}` : `Archive ${conv.title}`}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                      >
                        <Archive className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void deleteChatConversation(conv.id);
                          if (activeConvId === conv.id) setActiveConvId(null);
                        }}
                        aria-label={`Delete ${conv.title}`}
                        className="p-1 text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800">
        <Link
          to="/ai-providers"
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E]"
        >
          <Settings2 className="w-3.5 h-3.5 text-[#D8A84E]" />
          Manage AI Providers ({enabledExternalProviders.length})
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-4 min-h-[calc(100vh-8.5rem)]">
      {/* Desktop Conversation Sidebar */}
      <aside className="hidden lg:flex lg:w-72 shrink-0 flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden max-h-[calc(100vh-8.5rem)]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Conversation History"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="w-72 max-w-[85vw] h-full bg-white dark:bg-[#110E10] border-r border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Conversations
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close conversation sidebar"
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="h-[calc(100%-2.75rem)]">{renderSidebarContent()}</div>
          </div>
          <button
            type="button"
            aria-label="Close sidebar backdrop"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-black/60"
          />
        </div>
      )}

      {/* Main Chat Canvas */}
      <div className="flex-1 min-w-0 flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden max-h-[calc(100vh-8.5rem)]">
        {/* Top Controls Bar */}
        <header className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open conversations"
              className="lg:hidden p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] truncate flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#D8A84E] shrink-0" />
                <span>{activeConversation?.title || 'YODHA AI Chat'}</span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-[#B9AD9F]">
                Live provider switching · Math KaTeX · Honest AI source attribution
              </p>
            </div>
          </div>

          {/* Live Universal Model Selector + Router Mode + RAG Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenModelSelector}
              aria-label="Open Universal AI Model Selector"
              className="inline-flex items-center gap-2 rounded-lg border border-[#D8A84E]/50 bg-white dark:bg-[#191516] px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-[#F4EFE6] hover:border-[#D8A84E] max-w-[260px]"
            >
              <Cpu className="w-3.5 h-3.5 text-[#D8A84E] shrink-0" />
              <span className="truncate">
                {selectedProviderId === LOCAL_PROVIDER_ID
                  ? 'YODHA Local Tools (Offline)'
                  : `${formatProviderSourceLabel(activeExternalProvider)} · ${selectedModel}`}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() =>
                void saveModelRouterConfig({
                  mode: modelRouterConfig.mode === 'auto' ? 'manual' : 'auto',
                })
              }
              title="Toggle between Manual Model Selection and Automatic Task Routing"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                modelRouterConfig.mode === 'auto'
                  ? 'border-[#D8A84E]/60 bg-[#9E1B1B]/15 text-[#9E1B1B] dark:text-[#F2CE82]'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <RouteIcon className="w-3.5 h-3.5" />
              {modelRouterConfig.mode === 'auto' ? 'Router: Auto' : 'Router: Manual'}
            </button>

            {modelRouterConfig.mode === 'auto' && (
              <select
                aria-label="Select JEE routing task"
                value={selectedTask}
                onChange={(e) => setSelectedTask(e.target.value as RouterTaskCategory)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200"
              >
                {ROUTER_TASK_META.map((t) => (
                  <option key={t.id} value={t.id}>
                    Task: {t.label}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => void handleToggleRag()}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                ragEnabled
                  ? 'border-[#D8A84E]/60 bg-[#D8A84E]/15 text-amber-900 dark:text-[#F2CE82]'
                  : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Knowledge RAG: {ragEnabled ? 'On' : 'Off'}
            </button>

            {activeConversation && (
              <select
                aria-label="Assign conversation folder"
                value={activeConversation.folder}
                onChange={(e) =>
                  void saveChatConversation({
                    ...activeConversation,
                    folder: e.target.value,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200"
              >
                {CHAT_FOLDERS.filter((f) => f !== 'All').map((f) => (
                  <option key={f} value={f}>
                    Folder: {f}
                  </option>
                ))}
              </select>
            )}
          </div>
        </header>

        {/* Non-destructive warning if conversation's historical model is retired/unavailable */}
        {unavailableSelectedModel && (
          <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-500/35 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-[#D8A84E] shrink-0" />
              <span>
                Historical model <code className="font-mono font-semibold">{unavailableSelectedModel.modelId}</code> is currently{' '}
                <strong>{unavailableSelectedModel.lifecycle === 'retired' ? 'Retired' : 'Unavailable'}</strong>. Your conversation history is preserved. Pick an active alternative:
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {suggestedAlternatives.map((alt) => (
                <button
                  key={`${alt.providerId}-${alt.modelId}`}
                  type="button"
                  onClick={() => void handleSelectProviderAndModel(alt.providerId, alt.modelId)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222]"
                >
                  Use {alt.providerId === LOCAL_PROVIDER_ID ? 'YODHA Local AI' : alt.modelId}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* JEE Mode Strip */}
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto bg-slate-50/70 dark:bg-[#100D0E]">
          {MODE_OPTIONS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMode(m.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                selectedMode === m.id
                  ? 'bg-[#9E1B1B] text-[#F4EFE6]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeMessages.length === 0 && !isStreaming && (
            <div className="max-w-2xl mx-auto my-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#9E1B1B]/15 border border-[#D8A84E]/40 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6 text-[#D8A84E]" />
              </div>
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                  YODHA AI Chat &amp; Reasoning Studio
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#B9AD9F] mt-1">
                  Chat naturally, run verified calculations, summarize your uploaded PDFs, or solve Physics, Chemistry, Biology &amp; JEE problems with live model switching.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {[
                  'What is 25 × 16?',
                  'Solve x² - 5x + 6 = 0.',
                  "Explain Newton's first law.",
                  'What is the difference between mass and weight?',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setInputText(sample)}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#141112] hover:border-[#D8A84E]/60 text-xs text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeMessages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <article
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 border ${
                    isUser
                      ? 'bg-[#9E1B1B] text-[#F4EFE6] border-[#D8A84E]/35'
                      : 'bg-slate-50 dark:bg-[#161213] text-slate-900 dark:text-[#F4EFE6] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {/* Honest Source Attribution & Verification Header on Assistant Messages */}
                  {!isUser && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold ${
                            msg.isExternalAI
                              ? 'text-amber-800 dark:text-[#F2CE82]'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          <Cpu className="w-3 h-3" />
                          Source:{' '}
                          {msg.sourceSystems && msg.sourceSystems.length > 0
                            ? msg.sourceSystems.join(' + ')
                            : msg.providerLabel}
                          {msg.isExternalAI && msg.modelUsed ? ` · ${msg.modelUsed}` : ''}
                        </span>
                        {msg.intentCategory && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {getIntentDisplayLabel(msg.intentCategory)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {msg.verificationStatusLabel && (
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                              msg.verificationStatusLabel === 'Answer independently verified'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : msg.verificationStatusLabel === 'Answer computationally checked'
                                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                                  : msg.verificationStatusLabel === 'Answer source-supported'
                                    ? 'border-[#D8A84E]/45 bg-[#D8A84E]/10 text-amber-800 dark:text-[#F2CE82]'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {msg.verificationStatusLabel}
                          </span>
                        )}
                        {msg.aborted && (
                          <span className="text-[10px] font-mono text-amber-600 dark:text-amber-300">
                            Stopped early
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Attachments preview */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      {msg.attachments.map((att) => (
                        <div
                          key={att.id}
                          className={`rounded-lg border px-2 py-1 text-[11px] flex items-center gap-1.5 ${
                            isUser
                              ? 'border-white/25 bg-black/20 text-[#F4EFE6]'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {att.previewDataUrl && att.type === 'image' ? (
                            <img
                              src={att.previewDataUrl}
                              alt={att.name}
                              className="w-10 h-10 object-cover rounded"
                            />
                          ) : (
                            <Paperclip className="w-3 h-3" />
                          )}
                          <span className="max-w-[160px] truncate">{att.name}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Transparent Fallback Disclosure Banner */}
                  {!isUser && msg.fallbackNotice && (
                    <div className="mb-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <RouteIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{msg.fallbackNotice}</span>
                    </div>
                  )}

                  {/* Editable User Message, Structured Error Card, or Rendered Content */}
                  {isUser && editingMsgId === msg.id ? (
                    <div className="space-y-2 min-w-[240px]">
                      <textarea
                        rows={3}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        className="w-full rounded-lg bg-black/25 border border-white/30 p-2 text-xs text-white"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          className="px-2 py-1 rounded text-[11px] bg-black/25"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveEditAndResend(msg)}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold bg-[#D8A84E] text-[#110D0C]"
                        >
                          Save &amp; Resend
                        </button>
                      </div>
                    </div>
                  ) : !isUser && msg.structuredError ? (
                    <div className="rounded-xl border border-red-500/35 bg-red-50/90 dark:bg-red-950/30 p-3 text-xs space-y-2">
                      <p className="font-bold text-red-800 dark:text-red-200 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        {msg.structuredError.title}
                        {msg.structuredError.httpStatus ? ` (HTTP ${msg.structuredError.httpStatus})` : ''}
                      </p>
                      <p className="text-red-700 dark:text-red-300">{msg.structuredError.message}</p>
                      <p className="text-red-600/90 dark:text-red-200/80 italic">
                        {msg.structuredError.correctiveAction}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() => void handleRegenerate(msg)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-40"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Retry
                        </button>
                        <Link
                          to="/ai-providers"
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-red-500/40 text-red-800 dark:text-red-200 hover:bg-red-500/10"
                        >
                          Open AI Provider Centre
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleSelectProviderAndModel(LOCAL_PROVIDER_ID, LOCAL_MODEL_ID)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-700 text-white hover:bg-emerald-600"
                        >
                          Switch to YODHA Local Tools
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      <MathText text={msg.content} />
                    </div>
                  )}

                  {/* Knowledge Citations */}
                  {!isUser && msg.knowledgeCitations && msg.knowledgeCitations.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#B9AD9F]">
                        Knowledge Engine Citations
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.knowledgeCitations.map((cit) => (
                          <span
                            key={cit}
                            className="text-[10px] px-2 py-0.5 rounded border border-[#D8A84E]/35 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-[#F2CE82]"
                          >
                            {cit}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Per-Message Action Toolbar */}
                  <div
                    className={`flex items-center gap-2 mt-2 pt-1.5 text-[11px] ${
                      isUser ? 'text-[#F4EFE6]/80 justify-end' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleCopy(msg.id, msg.content)}
                      className="inline-flex items-center gap-1 hover:text-[#D8A84E]"
                    >
                      {copiedId === msg.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId === msg.id ? 'Copied' : 'Copy'}
                    </button>

                    {isUser ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsgId(msg.id);
                          setEditDraft(msg.content);
                        }}
                        className="inline-flex items-center gap-1 hover:text-[#F2CE82]"
                      >
                        <Edit3 className="w-3 h-3" />
                        Edit &amp; Resend
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => void handleRegenerate(msg)}
                        className="inline-flex items-center gap-1 hover:text-[#D8A84E] disabled:opacity-40"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Regenerate
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {/* Live Streaming Draft Bubble */}
          {isStreaming && (
            <div className="flex flex-col items-start">
              <div className="max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 border border-[#D8A84E]/45 bg-slate-50 dark:bg-[#161213] text-slate-900 dark:text-[#F4EFE6]">
                <p className="text-[11px] font-mono text-[#D8A84E] mb-1.5">
                  Streaming from {streamingMeta?.providerLabel ?? activeExternalProvider?.name ?? 'YODHA Local AI'} ({streamingMeta?.modelUsed ?? selectedModel})...
                </p>
                <div className="text-sm leading-relaxed whitespace-pre-wrap">
                  <MathText text={streamingDraft || 'Thinking...'} />
                </div>
              </div>
            </div>
          )}

          {chatError && (
            <div className="rounded-xl border border-red-500/35 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{chatError.title}</p>
                <p>{chatError.message}</p>
                <p className="opacity-80 italic mt-0.5">{chatError.correctiveAction}</p>
              </div>
              <button
                type="button"
                onClick={() => setChatError(null)}
                aria-label="Dismiss error"
                className="p-1 opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Composer Area */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#100D0E] space-y-2.5"
        >
          {/* Pending Attachments */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D8A84E]/40 bg-white dark:bg-slate-900 text-xs"
                >
                  <span className="max-w-[180px] truncate">{att.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove attachment ${att.name}`}
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                    className="text-slate-400 hover:text-red-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Attachment Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <input
              ref={docInputRef}
              type="file"
              accept=".txt,.md,.json,.csv,.tex"
              onChange={handleDocumentUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E]"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#D8A84E]" />
              Image
            </button>
            <button
              type="button"
              onClick={() => docInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E]"
            >
              <FileText className="w-3.5 h-3.5 text-[#D8A84E]" />
              Document
            </button>
            <button
              type="button"
              onClick={() => setQuestionPickerOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E]"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#D8A84E]" />
              Attach Question
            </button>
            <button
              type="button"
              onClick={() => setDiagramPickerOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E]"
            >
              <Layers className="w-3.5 h-3.5 text-[#D8A84E]" />
              Attach Diagram ({savedDiagrams.length})
            </button>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Ask anything — chat, calculate (e.g. 25 × 16), solve equations, or ask about your PDFs..."
              aria-label="Chat message input"
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F4EFE6] resize-none focus:outline-none focus:border-[#D8A84E]"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopStreaming}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!inputText.trim() && attachments.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-45 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Attach Question from Bank Modal */}
      {questionPickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Attach Question from Bank"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[80vh] flex flex-col rounded-2xl border border-[#D8A84E]/40 bg-white dark:bg-[#131012] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Attach Question from Bank
              </h2>
              <button
                type="button"
                onClick={() => setQuestionPickerOpen(false)}
                aria-label="Close question picker"
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="search"
              value={questionPickerSearch}
              onChange={(e) => setQuestionPickerSearch(e.target.value)}
              placeholder="Search by code, chapter, or statement..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex-1 overflow-y-auto space-y-2">
              {filteredQuestions.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setAttachments((prev) => [
                      ...prev,
                      {
                        id: generateUuid(),
                        type: 'question',
                        name: `${q.code} · ${subjectById.get(q.subject_id) ?? 'JEE'}`,
                        questionId: q.id,
                        textContent: `${q.code} (${subjectById.get(q.subject_id) ?? ''} / ${chapterById.get(q.chapter_id) ?? ''}): ${q.question_text}`,
                      },
                    ]);
                    setQuestionPickerOpen(false);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#D8A84E] space-y-1"
                >
                  <p className="text-[11px] font-mono text-[#D8A84E]">
                    {q.code} · {subjectById.get(q.subject_id)} · {chapterById.get(q.chapter_id)}
                  </p>
                  <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2">
                    {q.question_text}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Attach Saved Diagram Modal */}
      {diagramPickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Attach Saved Diagram"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl max-h-[80vh] flex flex-col rounded-2xl border border-[#D8A84E]/40 bg-white dark:bg-[#131012] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Attach Saved Diagram
              </h2>
              <button
                type="button"
                onClick={() => setDiagramPickerOpen(false)}
                aria-label="Close diagram picker"
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {savedDiagrams.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No saved diagrams yet. Generate or draw one in Diagram Intelligence first.
                </p>
                <Link
                  to="/diagrams"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6]"
                >
                  Open Diagram Studio
                </Link>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-2">
                {savedDiagrams.map((diag) => (
                  <button
                    key={diag.id}
                    type="button"
                    onClick={() => {
                      setAttachments((prev) => [
                        ...prev,
                        {
                          id: generateUuid(),
                          type: 'diagram',
                          name: `${diag.title} (${diag.subject})`,
                          diagramId: diag.id,
                          previewDataUrl: diag.pngDataUrl,
                          textContent: `Attached Diagram: ${diag.title} (${diag.subject} · ${diag.diagramKind}). ${diag.notToScaleNote}`,
                        },
                      ]);
                      setDiagramPickerOpen(false);
                    }}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#D8A84E] flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6]">
                        {diag.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {diag.subject} · {diag.diagramKind} · {diag.sourceType}
                      </p>
                    </div>
                    {diag.pngDataUrl && (
                      <img
                        src={diag.pngDataUrl}
                        alt={diag.title}
                        className="w-12 h-12 rounded object-cover border border-slate-700"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {/* Universal Model Selector Modal */}
      <UniversalModelSelectorModal
        open={modelModalOpen}
        onClose={() => setModelModalOpen(false)}
        providers={providers}
        models={allDiscoveredModels}
        routerConfig={modelRouterConfig}
        activeProviderId={selectedProviderId}
        activeModelId={selectedModel}
        isRefreshing={refreshingModels}
        testingModelKey={testingModelKey}
        lastRefreshedAt={lastCatalogRefreshedAt}
        onRefreshModels={handleRefreshDiscoveredModels}
        onTestModel={handleTestSingleModel}
        onSelectModel={(pid, mid) => void handleSelectProviderAndModel(pid, mid)}
        onToggleFavorite={handleToggleFavoriteModel}
        onSetDefaultModel={handleSetDefaultModel}
      />
    </div>
  );
};
