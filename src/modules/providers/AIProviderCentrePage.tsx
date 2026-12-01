import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  FlaskConical,
  HardDrive,
  KeyRound,
  Layers,
  MessageSquare,
  Plug,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DiscoveredModelRecord,
  ExternalProviderRecord,
  ExternalProviderType,
  RouterTaskCategory,
} from '../../types/qie';
import {
  deleteExternalProvider,
  discoverProviderModelsApi,
  fetchExternalProviders,
  fetchModelCatalogue,
  saveExternalProviderConfig,
  testExternalProviderConnection,
  testSingleModelApi,
} from '../../services/providerClient';
import { useQIE } from '../../hooks/useQIEStore';
import { useBackOverlay } from '../../navigation/YodhaNavigationContext';
import {
  isModelSelectableForNewRequests,
  LOCAL_PROVIDER_ID,
  ROUTER_TASK_META,
} from '../../engine/modelRouter';
import {
  getProviderGroupLabel,
  getStatusBadge,
  renderVerificationPill,
} from '../../components/ai/UniversalModelSelectorModal';

const PROVIDER_TYPE_LABELS: Record<ExternalProviderType, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  claude: 'Anthropic Claude',
  openai_compatible: 'OpenAI-Compatible API',
  local_llm: 'Local LLM (Ollama / llama.cpp)',
  self_hosted: 'Self-Hosted Endpoint',
};

const BUILTIN_IDS = new Set(['prov_gemini', 'prov_openai', 'prov_claude', 'prov_ollama_local']);

type ProviderCentreTab = 'providers' | 'catalogue' | 'router' | 'local';

interface ProviderDraft {
  baseUrl: string;
  defaultModel: string;
  customModel: string;
  apiKey: string;
  showKey: boolean;
}

export const AIProviderCentrePage: React.FC = () => {
  const {
    discoveredModels: cachedModels,
    modelRouterConfig,
    upsertDiscoveredModels,
    saveModelRouterConfig,
  } = useQIE();

  const [activeTab, setActiveTab] = useState<ProviderCentreTab>('providers');
  const [providers, setProviders] = useState<ExternalProviderRecord[]>([]);
  const [serverModels, setServerModels] = useState<DiscoveredModelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ProviderDraft>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [discoveringId, setDiscoveringId] = useState<string | null>(null);
  const [testingModelKey, setTestingModelKey] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Catalogue tab filters
  const [catSearch, setCatSearch] = useState('');
  const [catProviderGroup, setCatProviderGroup] = useState<string>('All');
  const [catStatus, setCatStatus] = useState<'all' | 'active' | 'tested' | 'new' | 'favorites' | 'issues'>('all');
  const [catCap, setCatCap] = useState<'all' | 'text' | 'reasoning' | 'embeddings'>('all');

  // Add custom provider modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<ExternalProviderType>('openai_compatible');
  const [newBaseUrl, setNewBaseUrl] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);

  const autoDiscoveredRef = useRef(false);

  useBackOverlay(addModalOpen, () => setAddModalOpen(false), 'add-provider-modal');

  // Merge server models with IndexedDB cache so discovered history survives page reloads
  const allModels = useMemo(() => {
    const map = new Map<string, DiscoveredModelRecord>();
    for (const m of cachedModels) map.set(m.id, m);
    for (const m of serverModels) map.set(m.id, m);
    return Array.from(map.values());
  }, [cachedModels, serverModels]);

  const syncDrafts = useCallback((list: ExternalProviderRecord[]) => {
    setDrafts((prev) => {
      const next: Record<string, ProviderDraft> = {};
      for (const p of list) {
        next[p.id] = {
          baseUrl: prev[p.id]?.baseUrl ?? p.baseUrl ?? '',
          defaultModel: p.defaultModel,
          customModel: '',
          apiKey: '',
          showKey: prev[p.id]?.showKey ?? false,
        };
      }
      return next;
    });
  }, []);

  const loadProvidersAndCatalogue = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [list, cat] = await Promise.all([
        fetchExternalProviders(),
        fetchModelCatalogue().catch(() => ({ models: [], providers: [], lastRefreshedByProvider: {} })),
      ]);
      const finalProviders = cat.providers.length > 0 ? cat.providers : list;
      setProviders(finalProviders);
      syncDrafts(finalProviders);
      if (cat.models.length > 0) {
        setServerModels(cat.models);
        void upsertDiscoveredModels(cat.models);
      }

      // If an enabled provider with an env/session key has zero discovered models yet, run live discovery once automatically
      if (!autoDiscoveredRef.current && cat.models.length === 0) {
        const readyCloud = finalProviders.find(
          (p) => p.enabled && p.hasApiKey && p.providerType === 'gemini'
        );
        if (readyCloud) {
          autoDiscoveredRef.current = true;
          setDiscoveringId(readyCloud.id);
          try {
            const disc = await discoverProviderModelsApi(readyCloud.id);
            if (disc.providers.length > 0) {
              setProviders(disc.providers);
              syncDrafts(disc.providers);
            }
            if (disc.models.length > 0) {
              setServerModels(disc.models);
              await upsertDiscoveredModels(disc.models);
            }
          } catch {
            // Non-blocking: user can still trigger Refresh Models manually
          } finally {
            setDiscoveringId(null);
          }
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach AI provider backend.');
    } finally {
      setLoading(false);
    }
  }, [syncDrafts, upsertDiscoveredModels]);

  useEffect(() => {
    void loadProvidersAndCatalogue();
  }, [loadProvidersAndCatalogue]);

  // Optional periodic refresh when enabled in Intelligent Model Router
  useEffect(() => {
    if (!modelRouterConfig.periodicRefreshEnabled) return;
    const ms = Math.max(5, modelRouterConfig.periodicRefreshMinutes || 30) * 60_000;
    const id = window.setInterval(() => {
      void discoverProviderModelsApi()
        .then((res) => {
          if (res.providers.length > 0) setProviders(res.providers);
          if (res.models.length > 0) {
            setServerModels(res.models);
            void upsertDiscoveredModels(res.models);
          }
        })
        .catch(() => {});
    }, ms);
    return () => window.clearInterval(id);
  }, [
    modelRouterConfig.periodicRefreshEnabled,
    modelRouterConfig.periodicRefreshMinutes,
    upsertDiscoveredModels,
  ]);

  const updateDraft = (id: string, patch: Partial<ProviderDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        baseUrl: prev[id]?.baseUrl ?? '',
        defaultModel: prev[id]?.defaultModel ?? '',
        customModel: prev[id]?.customModel ?? '',
        apiKey: prev[id]?.apiKey ?? '',
        showKey: prev[id]?.showKey ?? false,
        ...patch,
      },
    }));
  };

  const handleDiscoverModels = async (providerId?: string) => {
    setDiscoveringId(providerId ?? 'ALL');
    setStatusNotice(null);
    try {
      const res = await discoverProviderModelsApi(providerId);
      if (res.providers.length > 0) {
        setProviders(res.providers);
        syncDrafts(res.providers);
      }
      if (res.models.length > 0) {
        setServerModels(res.models);
        await upsertDiscoveredModels(res.models);
      }

      if (res.result) {
        if (!res.result.error) {
          const newTxt = res.result.newModelIds.length > 0 ? ` (${res.result.newModelIds.length} NEW)` : '';
          const remTxt =
            res.result.removedModelIds.length > 0
              ? ` · ${res.result.removedModelIds.length} marked unavailable`
              : '';
          setStatusNotice({
            kind: 'success',
            text: `Discovered ${res.result.models.filter((m) => m.isAvailable).length} live model(s) from ${res.result.providerName}${newTxt}${remTxt}.`,
          });
        } else {
          setStatusNotice({
            kind: 'error',
            text: `${res.result.providerName}: ${res.result.error.title} — ${res.result.error.message}`,
          });
        }
      } else if (res.results) {
        const okCount = res.results.filter((r) => !r.error).length;
        const totalActive = res.models.filter((m) => m.isAvailable).length;
        setStatusNotice({
          kind: okCount > 0 ? 'success' : 'info',
          text: `Discovery finished across ${res.results.length} enabled provider(s): ${okCount} succeeded, ${totalActive} active model(s) catalogued.`,
        });
      }
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Model discovery failed.',
      });
    } finally {
      setDiscoveringId(null);
    }
  };

  const handleTestSingleModel = async (providerId: string, modelId: string) => {
    const key = `${providerId}::${modelId}`;
    setTestingModelKey(key);
    setStatusNotice(null);
    try {
      const res = await testSingleModelApi(providerId, modelId);
      setServerModels((prev) => {
        const exists = prev.some((m) => m.id === res.model.id);
        return exists ? prev.map((m) => (m.id === res.model.id ? res.model : m)) : [res.model, ...prev];
      });
      await upsertDiscoveredModels([res.model]);
      if (res.ok) {
        setStatusNotice({
          kind: 'success',
          text: `Model "${modelId}" verified live (${res.model.lastTestLatencyMs ?? 0}ms). Reply: "${res.replyPreview ?? 'OK'}".`,
        });
      } else {
        setStatusNotice({
          kind: 'error',
          text: `${res.error?.title ?? 'Model test failed'} (${modelId}): ${res.error?.message ?? 'Unavailable'} — ${res.error?.correctiveAction ?? ''}`,
        });
      }
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'On-demand model test failed.',
      });
    } finally {
      setTestingModelKey(null);
    }
  };

  const handleSaveProvider = async (provider: ExternalProviderRecord) => {
    const draft = drafts[provider.id];
    if (!draft) return;

    const chosenModel = draft.customModel.trim() || draft.defaultModel.trim() || provider.defaultModel;
    const nextModels =
      chosenModel && !provider.availableModels.includes(chosenModel)
        ? [chosenModel, ...provider.availableModels]
        : provider.availableModels;

    setBusyId(provider.id);
    setStatusNotice(null);
    try {
      const { providers: updated } = await saveExternalProviderConfig({
        id: provider.id,
        name: provider.name,
        providerType: provider.providerType,
        baseUrl: draft.baseUrl.trim() || undefined,
        defaultModel: chosenModel,
        availableModels: nextModels,
        enabled: provider.enabled,
        apiKey: draft.apiKey.trim() || undefined,
      });
      setProviders(updated);
      setDrafts((prev) => ({
        ...prev,
        [provider.id]: {
          ...draft,
          defaultModel: chosenModel,
          customModel: '',
          apiKey: '',
        },
      }));
      setStatusNotice({
        kind: 'success',
        text: `Saved ${provider.name} securely in backend server memory. Running live model discovery...`,
      });

      // Automatically trigger live discovery when a new API key or endpoint is saved for an enabled provider
      const updatedProvider = updated.find((p) => p.id === provider.id);
      if (updatedProvider?.enabled && (!updatedProvider.requiresApiKey || updatedProvider.hasApiKey)) {
        await handleDiscoverModels(provider.id);
      }
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : `Could not save ${provider.name}.`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (provider: ExternalProviderRecord) => {
    setBusyId(provider.id);
    setStatusNotice(null);
    try {
      const { providers: updated } = await saveExternalProviderConfig({
        id: provider.id,
        enabled: !provider.enabled,
      });
      setProviders(updated);
      setStatusNotice({
        kind: 'info',
        text: `${provider.name} ${!provider.enabled ? 'enabled' : 'disabled'}.`,
      });
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to toggle provider state.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveKey = async (provider: ExternalProviderRecord) => {
    setBusyId(provider.id);
    setStatusNotice(null);
    try {
      const { providers: updated } = await saveExternalProviderConfig({
        id: provider.id,
        removeApiKey: true,
      });
      setProviders(updated);
      setStatusNotice({
        kind: 'info',
        text: `Cleared session API key for ${provider.name}.`,
      });
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to clear API key.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTestConnection = async (provider: ExternalProviderRecord) => {
    setTestingId(provider.id);
    setStatusNotice(null);
    try {
      const result = await testExternalProviderConnection(provider.id);
      setProviders((prev) => prev.map((p) => (p.id === result.provider.id ? result.provider : p)));
      if (result.discovery?.models && result.discovery.models.length > 0) {
        setServerModels((prev) => {
          const map = new Map(prev.map((m) => [m.id, m]));
          for (const m of result.discovery!.models) map.set(m.id, m);
          return Array.from(map.values());
        });
        await upsertDiscoveredModels(result.discovery.models);
      }
      if (result.ok) {
        const discCount = result.discovery?.models.filter((m) => m.isAvailable).length ?? 0;
        setStatusNotice({
          kind: 'success',
          text: `${provider.name} connected (${result.provider.lastLatencyMs ?? 0}ms) · ${discCount} model(s) discovered live. Reply: "${result.replyPreview ?? 'OK'}".`,
        });
      } else {
        setStatusNotice({
          kind: 'error',
          text: `${provider.name} connection failed: ${result.structuredError?.title ?? ''} ${result.error || result.provider.lastError || 'Unknown error'}`,
        });
      }
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Connection probe failed.',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleDeleteCustom = async (provider: ExternalProviderRecord) => {
    setBusyId(provider.id);
    setStatusNotice(null);
    try {
      const { providers: updated } = await deleteExternalProvider(provider.id);
      setProviders(updated);
      setStatusNotice({
        kind: 'info',
        text: `Removed custom provider "${provider.name}".`,
      });
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove provider.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCustomProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setStatusNotice({
        kind: 'error',
        text: 'Provider display name is required.',
      });
      return;
    }
    if (
      (newType === 'openai_compatible' || newType === 'self_hosted' || newType === 'local_llm') &&
      !newBaseUrl.trim()
    ) {
      setStatusNotice({
        kind: 'error',
        text: 'Base URL is required for custom or local endpoints.',
      });
      return;
    }

    setAddingCustom(true);
    setStatusNotice(null);
    try {
      const { provider: created, providers: updated } = await saveExternalProviderConfig({
        name: newName.trim(),
        providerType: newType,
        baseUrl: newBaseUrl.trim() || undefined,
        defaultModel: newModel.trim(),
        availableModels: newModel.trim() ? [newModel.trim()] : [],
        enabled: true,
        apiKey: newApiKey.trim() || undefined,
      });
      setProviders(updated);
      syncDrafts(updated);
      setAddModalOpen(false);
      setNewName('');
      setNewBaseUrl('');
      setNewModel('');
      setNewApiKey('');
      setStatusNotice({
        kind: 'success',
        text: `Added provider "${created.name}". Click "Refresh Models" to discover its models dynamically.`,
      });
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to add provider.',
      });
    } finally {
      setAddingCustom(false);
    }
  };

  const toggleFavoriteModel = (modelKey: string) => {
    const exists = modelRouterConfig.favoriteModelKeys.includes(modelKey);
    const nextFavs = exists
      ? modelRouterConfig.favoriteModelKeys.filter((k) => k !== modelKey)
      : [modelKey, ...modelRouterConfig.favoriteModelKeys];
    void saveModelRouterConfig({ favoriteModelKeys: nextFavs });
  };

  const setDefaultModel = (modelKey: string) => {
    void saveModelRouterConfig({ defaultModelKey: modelKey });
    const found = allModels.find((m) => m.id === modelKey);
    if (found) {
      setStatusNotice({
        kind: 'success',
        text: `Set default model to ${found.displayName} (${found.providerName}).`,
      });
    }
  };

  const handleTaskOverrideChange = (
    task: RouterTaskCategory,
    providerId: string,
    modelId?: string
  ) => {
    const next = { ...modelRouterConfig.taskOverrides };
    if (!providerId) {
      delete next[task];
    } else {
      next[task] = { providerId, modelId: modelId || undefined };
    }
    void saveModelRouterConfig({ taskOverrides: next });
  };

  const favSet = useMemo(
    () => new Set(modelRouterConfig.favoriteModelKeys),
    [modelRouterConfig.favoriteModelKeys]
  );

  const filteredCatalogue = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return allModels
      .filter((m) => {
        if (catProviderGroup !== 'All' && getProviderGroupLabel(m.providerType) !== catProviderGroup) {
          return false;
        }
        if (q) {
          const hay = `${m.displayName} ${m.modelId} ${m.providerName} ${m.family} ${m.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (catStatus === 'active' && !isModelSelectableForNewRequests(m)) return false;
        if (catStatus === 'tested' && m.availabilityStatus !== 'tested_ok') return false;
        if (catStatus === 'new' && !m.isNew) return false;
        if (catStatus === 'favorites' && !favSet.has(m.id)) return false;
        if (catStatus === 'issues' && m.isAvailable && m.lifecycle === 'active') return false;
        if (catCap === 'text' && m.capabilities.textGeneration === 'unsupported') return false;
        if (catCap === 'reasoning' && m.capabilities.reasoning !== 'supported') return false;
        if (catCap === 'embeddings' && m.capabilities.embeddings !== 'supported') return false;
        return true;
      })
      .sort((a, b) => {
        const score = (x: DiscoveredModelRecord) =>
          (favSet.has(x.id) ? 100 : 0) +
          (x.availabilityStatus === 'tested_ok' ? 50 : 0) +
          (x.isNew ? 25 : 0) +
          (isModelSelectableForNewRequests(x) ? 10 : -50);
        return score(b) - score(a) || a.displayName.localeCompare(b.displayName);
      });
  }, [allModels, catSearch, catProviderGroup, catStatus, catCap, favSet]);

  const groupedCatalogue = useMemo(() => {
    const order = ['Google Gemini', 'OpenAI', 'Anthropic Claude', 'Local Models', 'Other Providers'];
    const map = new Map<string, DiscoveredModelRecord[]>();
    for (const g of order) map.set(g, []);
    for (const m of filteredCatalogue) {
      const g = getProviderGroupLabel(m.providerType);
      const list = map.get(g) ?? [];
      list.push(m);
      map.set(g, list);
    }
    return order.map((label) => ({ label, items: map.get(label) ?? [] })).filter((g) => g.items.length > 0);
  }, [filteredCatalogue]);

  const connectedCount = providers.filter((p) => p.connectionStatus === 'connected').length;
  const enabledCount = providers.filter((p) => p.enabled).length;
  const activeDiscoveredCount = allModels.filter((m) => m.isAvailable).length;
  const newDiscoveredCount = allModels.filter((m) => m.isNew && m.isAvailable).length;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#D8A84E]">
            YODHA Universal Model Discovery &amp; Intelligent Routing
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F4EFE6] mt-1">
            AI Provider &amp; Dynamic Model Centre
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#B9AD9F] mt-1 max-w-2xl">
            Zero static or deprecated model lists. Connect any supported provider to dynamically discover every live model on your account, inspect verified capabilities, and configure transparent routing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={discoveringId !== null}
            onClick={() => void handleDiscoverModels()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${discoveringId ? 'animate-spin' : ''}`} />
            {discoveringId ? 'Discovering Models...' : 'Discover All Models'}
          </button>
          <Link
            to="/ai-chat"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#D8A84E]/45 text-slate-900 dark:text-[#F4EFE6] bg-white dark:bg-[#191516] hover:border-[#D8A84E]"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#D8A84E]" />
            Open AI Chat
          </Link>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E]/50"
          >
            <Plus className="w-3.5 h-3.5 text-[#D8A84E]" />
            Add Provider
          </button>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#B9AD9F]">
            Offline Core
          </p>
          <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-1 flex items-center gap-1.5">
            <Cpu className="w-4 h-4 shrink-0" />
            YODHA Local AI · Ready
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Zero external API required for JEE solving &amp; RAG.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#B9AD9F]">
            Live Discovered Models
          </p>
          <p className="text-xl font-mono font-bold text-slate-900 dark:text-[#F4EFE6] mt-1 tabular-nums">
            {activeDiscoveredCount}
            {newDiscoveredCount > 0 && (
              <span className="ml-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
                +{newDiscoveredCount} NEW
              </span>
            )}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Fetched live from official provider APIs.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#B9AD9F]">
            Providers Enabled / Live
          </p>
          <p className="text-xl font-mono font-bold text-slate-900 dark:text-[#F4EFE6] mt-1 tabular-nums">
            {enabledCount} / {providers.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Connected live: <span className="font-semibold text-[#D8A84E]">{connectedCount}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#B9AD9F]">
            Model Router Mode
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-[#F4EFE6] mt-1 flex items-center gap-1.5">
            <RouteIcon className="w-4 h-4 text-[#D8A84E]" />
            {modelRouterConfig.mode === 'auto' ? 'Automatic Task Routing' : 'Manual Selection'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {modelRouterConfig.allowFallbackWithDisclosure
              ? 'Transparent fallback enabled'
              : 'Strict no-fallback mode'}
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="AI Provider Centre Sections"
        className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3"
      >
        {(
          [
            { id: 'providers', label: `Providers & Keys (${providers.length})`, icon: Server },
            { id: 'catalogue', label: `Universal Model Catalogue (${allModels.length})`, icon: Layers },
            { id: 'router', label: 'Intelligent Model Router', icon: RouteIcon },
            { id: 'local', label: 'Local LLM & Hardware', icon: HardDrive },
          ] as { id: ProviderCentreTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-[#9E1B1B] text-[#F4EFE6] border-[#D8A84E]/45'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#D8A84E]/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {statusNotice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs flex items-start justify-between gap-3 ${
            statusNotice.kind === 'success'
              ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : statusNotice.kind === 'error'
                ? 'border-red-500/40 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200'
          }`}
        >
          <span>{statusNotice.text}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss status message"
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loadError && (
        <div className="rounded-xl border border-red-500/40 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-200">
          {loadError}
        </div>
      )}

      {/* TAB 1: PROVIDERS & KEYS */}
      {activeTab === 'providers' && (
        <div className="space-y-5">
          {/* Honest Key Security Notice */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-50/90 dark:bg-amber-950/25 p-4 text-xs text-amber-950 dark:text-amber-100 space-y-1">
            <p className="font-semibold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-[#D8A84E] shrink-0" />
              Server-Side Key Vault &amp; Dynamic Account Model Discovery
            </p>
            <p>
              API keys never enter browser storage. Keys saved here remain strictly in backend server memory (RAM) for the active session, or use permanent server environment variables (<code className="font-mono">GEMINI_API_KEY</code>, <code className="font-mono">OPENAI_API_KEY</code>, <code className="font-mono">ANTHROPIC_API_KEY</code>). Clicking <strong>Refresh Models</strong> queries each provider&apos;s official model-listing endpoint directly.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {providers.map((provider) => {
              const draft = drafts[provider.id] ?? {
                baseUrl: provider.baseUrl ?? '',
                defaultModel: provider.defaultModel,
                customModel: '',
                apiKey: '',
                showKey: false,
              };
              const isBusy = busyId === provider.id;
              const isTesting = testingId === provider.id;
              const isDiscovering = discoveringId === provider.id || discoveringId === 'ALL';
              const isCustom = !BUILTIN_IDS.has(provider.id);

              const providerDiscovered = allModels.filter(
                (m) => m.providerId === provider.id && isModelSelectableForNewRequests(m)
              );
              const modelDropdownOptions = Array.from(
                new Set([
                  ...providerDiscovered.map((m) => m.modelId),
                  ...provider.availableModels,
                  ...(draft.defaultModel ? [draft.defaultModel] : []),
                ].filter(Boolean))
              );

              const statusTone =
                provider.connectionStatus === 'connected'
                  ? 'text-emerald-700 dark:text-emerald-400 border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30'
                  : provider.connectionStatus === 'error'
                    ? 'text-red-700 dark:text-red-400 border-red-500/40 bg-red-50 dark:bg-red-950/30'
                    : provider.connectionStatus === 'disabled'
                      ? 'text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70'
                      : 'text-amber-700 dark:text-amber-300 border-amber-500/35 bg-amber-50 dark:bg-amber-950/25';

              return (
                <section
                  key={provider.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                    {/* Top row */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Server className="w-4 h-4 text-[#D8A84E] shrink-0" />
                          <h2 className="text-base font-bold text-slate-900 dark:text-[#F4EFE6] truncate">
                            {provider.name}
                          </h2>
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                            {PROVIDER_TYPE_LABELS[provider.providerType]}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border ${statusTone}`}>
                            {provider.connectionStatus === 'connected' && <CheckCircle2 className="w-3 h-3" />}
                            {provider.connectionStatus === 'error' && <XCircle className="w-3 h-3" />}
                            {provider.connectionStatus === 'connected'
                              ? `Connected${provider.lastLatencyMs !== null ? ` · ${provider.lastLatencyMs}ms` : ''}`
                              : provider.connectionStatus === 'error'
                                ? 'Connection Error'
                                : provider.connectionStatus === 'disabled'
                                  ? 'Disabled'
                                  : 'Untested'}
                          </span>

                          <span className="text-[11px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                            {providerDiscovered.length || provider.discoveredModelCount || 0} live models
                          </span>

                          {provider.hasApiKey ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded border border-[#D8A84E]/40 text-amber-800 dark:text-[#F2CE82] bg-amber-50 dark:bg-amber-950/20">
                              <KeyRound className="w-3 h-3" />
                              {provider.maskedKeyPreview} ({provider.keySource === 'env' ? 'server env' : 'session RAM'})
                            </span>
                          ) : provider.requiresApiKey ? (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              No API key configured
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Key optional
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleEnabled(provider)}
                          aria-label={`${provider.enabled ? 'Disable' : 'Enable'} ${provider.name}`}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                            provider.enabled
                              ? 'bg-emerald-600/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {provider.enabled ? 'Enabled' : 'Disabled'}
                        </button>

                        {isCustom && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteCustom(provider)}
                            aria-label={`Delete ${provider.name}`}
                            className="p-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {provider.lastError && (
                      <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/25 border border-red-500/30 rounded-lg px-3 py-2">
                        {provider.lastError}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {provider.lastConnectedAt && (
                        <span>Verified: {new Date(provider.lastConnectedAt).toLocaleString()}</span>
                      )}
                      {provider.lastModelsRefreshedAt && (
                        <span>Discovered: {new Date(provider.lastModelsRefreshedAt).toLocaleString()}</span>
                      )}
                    </div>

                    {/* Dynamic Model Selection (strictly populated from discovered models) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor={`model-${provider.id}`}
                          className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Active Discovered Model
                        </label>
                        {modelDropdownOptions.length > 0 ? (
                          <select
                            id={`model-${provider.id}`}
                            value={draft.defaultModel}
                            onChange={(e) => updateDraft(provider.id, { defaultModel: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                          >
                            {modelDropdownOptions.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-2.5 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                            Click &ldquo;Refresh Models&rdquo; to load account models
                          </div>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`custom-model-${provider.id}`}
                          className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Or Explicit Model ID Override
                        </label>
                        <input
                          id={`custom-model-${provider.id}`}
                          type="text"
                          value={draft.customModel}
                          onChange={(e) => updateDraft(provider.id, { customModel: e.target.value })}
                          placeholder="e.g., exact API model ID"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    {provider.providerType !== 'gemini' && (
                      <div>
                        <label
                          htmlFor={`url-${provider.id}`}
                          className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          API Base URL
                        </label>
                        <input
                          id={`url-${provider.id}`}
                          type="url"
                          value={draft.baseUrl}
                          onChange={(e) => updateDraft(provider.id, { baseUrl: e.target.value })}
                          placeholder={
                            provider.providerType === 'local_llm'
                              ? 'http://127.0.0.1:11434'
                              : 'https://api.example.com/v1'
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}

                    {/* API Key Input */}
                    <div>
                      <label
                        htmlFor={`key-${provider.id}`}
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        {provider.hasApiKey
                          ? 'Replace API Key (Backend Session Vault)'
                          : 'API Key (Sent Only to Backend Vault)'}
                      </label>
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <input
                            id={`key-${provider.id}`}
                            type={draft.showKey ? 'text' : 'password'}
                            value={draft.apiKey}
                            onChange={(e) => updateDraft(provider.id, { apiKey: e.target.value })}
                            placeholder={
                              provider.hasApiKey
                                ? 'Enter new key to replace existing'
                                : provider.requiresApiKey
                                  ? 'Paste provider API key'
                                  : 'Optional bearer token'
                            }
                            autoComplete="off"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-2.5 pr-9 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => updateDraft(provider.id, { showKey: !draft.showKey })}
                            aria-label={draft.showKey ? `Hide ${provider.name} API key` : `Show ${provider.name} API key`}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          >
                            {draft.showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        {provider.keySource === 'session_vault' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRemoveKey(provider)}
                            className="px-2.5 py-2 rounded-lg text-xs font-medium border border-red-500/30 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            Clear Key
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={isBusy || isDiscovering || !provider.enabled}
                      onClick={() => void handleDiscoverModels(provider.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D8A84E]/45 text-slate-900 dark:text-[#F4EFE6] bg-white dark:bg-[#191516] hover:border-[#D8A84E] disabled:opacity-45"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#D8A84E] ${isDiscovering ? 'animate-spin' : ''}`} />
                      Refresh Models
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || isTesting}
                        onClick={() => void handleSaveProvider(provider)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:border-[#D8A84E]"
                      >
                        {isBusy ? 'Saving...' : 'Save Config'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || isTesting || !provider.enabled}
                        onClick={() => void handleTestConnection(provider)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50"
                      >
                        <Plug className="w-3.5 h-3.5" />
                        {isTesting ? 'Testing...' : 'Test Connection'}
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: UNIVERSAL MODEL CATALOGUE */}
      {activeTab === 'catalogue' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#D8A84E]" />
                  Universal Discovered Model Catalogue
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Capabilities shown as &ldquo;Not verified&rdquo; whenever a provider API omits explicit metadata. Click &ldquo;Test Model&rdquo; on any individual model for an explicit on-demand live probe (never auto-spammed).
                </p>
              </div>
              <button
                type="button"
                disabled={discoveringId !== null}
                onClick={() => void handleDiscoverModels()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${discoveringId ? 'animate-spin' : ''}`} />
                Refresh All
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="Search model ID, display name, family..."
                  aria-label="Search model catalogue"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                aria-label="Filter catalogue by provider"
                value={catProviderGroup}
                onChange={(e) => setCatProviderGroup(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="All">All Providers</option>
                <option value="Google Gemini">Google Gemini</option>
                <option value="OpenAI">OpenAI</option>
                <option value="Anthropic Claude">Anthropic Claude</option>
                <option value="Local Models">Local Models</option>
                <option value="Other Providers">Other Providers</option>
              </select>
              <select
                aria-label="Filter catalogue by status"
                value={catStatus}
                onChange={(e) => setCatStatus(e.target.value as typeof catStatus)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active &amp; Selectable</option>
                <option value="tested">Tested Live</option>
                <option value="new">NEW Models</option>
                <option value="favorites">Favourites</option>
                <option value="issues">Deprecated / Unavailable</option>
              </select>
              <select
                aria-label="Filter catalogue by capability"
                value={catCap}
                onChange={(e) => setCatCap(e.target.value as typeof catCap)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="all">All Capabilities</option>
                <option value="text">Text Generation</option>
                <option value="reasoning">Verified Reasoning</option>
                <option value="embeddings">Embeddings</option>
              </select>
            </div>
          </div>

          {groupedCatalogue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
                No discovered models match the current filters
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click <strong>Discover All Models</strong> above to fetch live models from your connected provider accounts.
              </p>
            </div>
          ) : (
            groupedCatalogue.map((group) => (
              <section key={group.label} className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#D8A84E]">
                  {group.label} · {group.items.length} model(s)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {group.items.map((m) => {
                    const badge = getStatusBadge(m);
                    const isFav = favSet.has(m.id);
                    const isDefault = modelRouterConfig.defaultModelKey === m.id;
                    const selectable = isModelSelectableForNewRequests(m);
                    return (
                      <div
                        key={m.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-slate-900 dark:text-[#F4EFE6] truncate">
                                {m.displayName}
                              </span>
                              {m.isNew && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40">
                                  NEW
                                </span>
                              )}
                              {isDefault && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-[#D8A84E]/20 text-amber-800 dark:text-[#F2CE82] border border-[#D8A84E]/40">
                                  DEFAULT
                                </span>
                              )}
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${badge.className}`}>
                                {badge.label}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all mt-0.5">
                              {m.modelId}
                              {m.contextWindowTokens ? ` · ${m.contextWindowTokens.toLocaleString()} ctx` : ''}
                              {m.outputTokenLimit ? ` · ${m.outputTokenLimit.toLocaleString()} out` : ''}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleFavoriteModel(m.id)}
                            aria-label={isFav ? `Unfavourite ${m.displayName}` : `Favourite ${m.displayName}`}
                            className={`p-1.5 rounded-lg border shrink-0 ${
                              isFav
                                ? 'border-[#D8A84E] text-[#D8A84E] bg-[#D8A84E]/15'
                                : 'border-slate-300 dark:border-slate-700 text-slate-400 hover:text-[#D8A84E]'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                          </button>
                        </div>

                        {m.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {m.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="text-slate-500">Text:</span>
                          {renderVerificationPill(m.capabilities.textGeneration)}
                          <span className="text-slate-500 ml-1">Reasoning:</span>
                          {renderVerificationPill(m.capabilities.reasoning)}
                          <span className="text-slate-500 ml-1">Vision:</span>
                          {renderVerificationPill(m.capabilities.imageInput)}
                          <span className="text-slate-500 ml-1">Embeddings:</span>
                          {renderVerificationPill(m.capabilities.embeddings)}
                        </div>

                        {m.lastTestError && (
                          <p className="text-[11px] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/25 border border-red-500/30 rounded-lg px-2.5 py-1.5">
                            <strong>{m.lastTestError.title}:</strong> {m.lastTestError.message}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-[10px] font-mono text-slate-500">
                            {m.providerName} · {m.family}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!selectable}
                              onClick={() => setDefaultModel(m.id)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E] disabled:opacity-40"
                            >
                              {isDefault ? 'Default' : 'Set Default'}
                            </button>
                            <button
                              type="button"
                              disabled={testingModelKey === m.id || m.lifecycle === 'retired'}
                              onClick={() => void handleTestSingleModel(m.providerId, m.modelId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#D8A84E]/45 text-slate-900 dark:text-[#F4EFE6] bg-slate-50 dark:bg-[#191516] hover:border-[#D8A84E] disabled:opacity-45"
                            >
                              <FlaskConical className="w-3 h-3 text-[#D8A84E]" />
                              {testingModelKey === m.id ? 'Testing...' : 'Test Model'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB 3: INTELLIGENT MODEL ROUTER */}
      {activeTab === 'router' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                YODHA AI Model Router Configuration
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Choose between explicit Manual Selection or Automatic Task Routing across your enabled providers. Fallback routing always discloses the switch clearly in chat — YODHA never silently swaps models.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="router-mode" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Routing Mode
                </label>
                <select
                  id="router-mode"
                  value={modelRouterConfig.mode}
                  onChange={(e) =>
                    void saveModelRouterConfig({ mode: e.target.value as 'manual' | 'auto' })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="manual">Manual Selection (User picks model directly)</option>
                  <option value="auto">Automatic Task Routing (Uses verified capabilities &amp; rules)</option>
                </select>
              </div>

              <div>
                <label htmlFor="router-preferred" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Preferred Provider
                </label>
                <select
                  id="router-preferred"
                  value={modelRouterConfig.preferredProviderId}
                  onChange={(e) => void saveModelRouterConfig({ preferredProviderId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value={LOCAL_PROVIDER_ID}>YODHA Local AI (Offline Engine)</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.enabled ? '' : '(Disabled)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="router-fallback" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Fallback Provider
                </label>
                <select
                  id="router-fallback"
                  value={modelRouterConfig.fallbackProviderId}
                  onChange={(e) => void saveModelRouterConfig({ fallbackProviderId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value={LOCAL_PROVIDER_ID}>YODHA Local AI (Offline Engine)</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.enabled ? '' : '(Disabled)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={modelRouterConfig.allowFallbackWithDisclosure}
                  onChange={(e) =>
                    void saveModelRouterConfig({ allowFallbackWithDisclosure: e.target.checked })
                  }
                  className="mt-0.5 accent-[#9E1B1B]"
                />
                <span>
                  <strong className="block text-slate-900 dark:text-slate-100">
                    Transparent Fallback With Explicit Disclosure
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    When a selected model is unavailable or retired, fall back cleanly and display an explicit banner showing why and which model answered.
                  </span>
                </span>
              </label>

              <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={modelRouterConfig.periodicRefreshEnabled}
                    onChange={(e) =>
                      void saveModelRouterConfig({ periodicRefreshEnabled: e.target.checked })
                    }
                    className="mt-0.5 accent-[#9E1B1B]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-slate-100">
                      Optional Periodic Model Refresh
                    </strong>
                    <span className="text-slate-500 dark:text-slate-400">
                      Background catalogue check interval (minutes).
                    </span>
                  </span>
                </label>
                <input
                  type="number"
                  min={5}
                  max={240}
                  aria-label="Periodic refresh interval in minutes"
                  value={modelRouterConfig.periodicRefreshMinutes}
                  onChange={(e) =>
                    void saveModelRouterConfig({
                      periodicRefreshMinutes: Math.max(5, Number(e.target.value) || 30),
                    })
                  }
                  className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono text-center"
                />
              </div>
            </div>
          </section>

          {/* 10 Task-Specific Routing Overrides */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                10 JEE Task-Specific Routing Rules
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Assign a specific provider and optional discovered model per academic workflow, or leave on &ldquo;Auto-score&rdquo;.
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {ROUTER_TASK_META.map((task) => {
                const current = modelRouterConfig.taskOverrides[task.id];
                const provModels = current?.providerId
                  ? allModels.filter(
                      (m) => m.providerId === current.providerId && isModelSelectableForNewRequests(m)
                    )
                  : [];
                return (
                  <div
                    key={task.id}
                    className="py-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                  >
                    <div className="md:col-span-5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6]">
                        {task.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {task.description}
                      </p>
                    </div>
                    <div className="md:col-span-3">
                      <select
                        aria-label={`Provider rule for ${task.label}`}
                        value={current?.providerId ?? ''}
                        onChange={(e) => handleTaskOverrideChange(task.id, e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                      >
                        <option value="">Auto-score (Preferred)</option>
                        <option value={LOCAL_PROVIDER_ID}>YODHA Local AI (Offline)</option>
                        {providers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-4">
                      {current?.providerId && current.providerId !== LOCAL_PROVIDER_ID ? (
                        <select
                          aria-label={`Model rule for ${task.label}`}
                          value={current.modelId ?? ''}
                          onChange={(e) =>
                            handleTaskOverrideChange(task.id, current.providerId, e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-200"
                        >
                          <option value="">Best verified model for provider</option>
                          {provModels.map((m) => (
                            <option key={m.id} value={m.modelId}>
                              {m.displayName} ({m.modelId})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] font-mono text-slate-500">
                          {current?.providerId === LOCAL_PROVIDER_ID
                            ? 'YODHA QIE v1 (Offline Engine)'
                            : 'Dynamic capability scoring'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: LOCAL LLM & HARDWARE */}
      {activeTab === 'local' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-500/35 bg-amber-50/90 dark:bg-amber-950/25 p-4 text-xs text-amber-950 dark:text-amber-100 space-y-2">
            <p className="font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-[#D8A84E] shrink-0" />
              Honest Local LLM, Mobile &amp; Android Hardware Disclosure
            </p>
            <p>
              <strong>Cloud Preview vs Local Machine:</strong> A browser PWA or remote cloud container cannot run 7B–32B parameter LLM weights inside browser RAM or reach <code className="font-mono">http://127.0.0.1:11434</code> on your personal computer unless YODHA&apos;s Node.js backend runs on the same local laptop/desktop or LAN.
            </p>
            <p>
              <strong>Android Phones:</strong> Standard mid-range Android devices (6–8 GB RAM) cannot reliably host large reasoning LLMs alongside Chrome without thermal throttling or OOM kills. On Android, use YODHA&apos;s built-in deterministic offline JEE solvers + IndexedDB RAG, or connect over Wi-Fi to a desktop Ollama/llama.cpp host.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Recommended Open-Weight Local Stack (Ollama / llama.cpp)
              </h2>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <li>
                  <strong className="text-slate-900 dark:text-[#F4EFE6]">Math &amp; JEE Reasoning:</strong>{' '}
                  <code className="font-mono">qwen2.5-math:7b</code> (8 GB VRAM) or <code className="font-mono">deepseek-r1:14b</code> (12–16 GB VRAM).
                </li>
                <li>
                  <strong className="text-slate-900 dark:text-[#F4EFE6]">Local Embeddings for Knowledge RAG:</strong>{' '}
                  <code className="font-mono">nomic-embed-text</code> or <code className="font-mono">bge-m3</code>.
                </li>
                <li>
                  <strong className="text-slate-900 dark:text-[#F4EFE6]">Automatic Discovery:</strong> YODHA queries <code className="font-mono">GET /api/tags</code> on Ollama (and falls back to <code className="font-mono">GET /v1/models</code> on llama.cpp / vLLM) when you click <strong>Refresh Models</strong>.
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Hybrid Offline Architecture (Already Active Today)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Even without a local GPU server, YODHA combines four offline-ready layers: (1) Deterministic algebraic &amp; physics verification engines, (2) Local IndexedDB Knowledge RAG over your personal NCERT/book chunks, (3) Structured 10-step JEE problem templates, and (4) Verified JSONL fine-tuning dataset export for external GPU training (LoRA / QLoRA).
              </p>
              <Link
                to="/training-lab"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222]"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Open YODHA AI Training Lab
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Provider Modal */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Custom AI Provider"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateCustomProvider}
            className="w-full max-w-lg rounded-2xl border border-[#D8A84E]/40 bg-white dark:bg-[#131012] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Add Custom AI Provider
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close add provider dialog"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="new-provider-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Display Name
                </label>
                <input
                  id="new-provider-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Groq, DeepSeek, Home vLLM Server"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="new-provider-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Protocol Type
                </label>
                <select
                  id="new-provider-type"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as ExternalProviderType)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="openai_compatible">OpenAI-Compatible Cloud API</option>
                  <option value="local_llm">Local LLM (Ollama / llama.cpp)</option>
                  <option value="self_hosted">Self-Hosted OpenAI-Compatible Endpoint</option>
                </select>
              </div>

              <div>
                <label htmlFor="new-provider-url" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Base URL
                </label>
                <input
                  id="new-provider-url"
                  type="url"
                  required
                  value={newBaseUrl}
                  onChange={(e) => setNewBaseUrl(e.target.value)}
                  placeholder={newType === 'local_llm' ? 'http://127.0.0.1:11434' : 'https://api.deepseek.com/v1'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="new-provider-model" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Default Model ID (Optional — Discoverable Automatically)
                </label>
                <input
                  id="new-provider-model"
                  type="text"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  placeholder="Leave blank to discover via Refresh Models"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="new-provider-key" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  API Key (Optional for Local LLM)
                </label>
                <input
                  id="new-provider-key"
                  type="password"
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                  placeholder="Stored only in backend server memory"
                  autoComplete="off"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addingCustom}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50"
              >
                {addingCustom ? 'Adding...' : 'Add Provider'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
