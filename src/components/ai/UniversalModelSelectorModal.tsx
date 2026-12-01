import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FlaskConical,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CapabilityVerification,
  DiscoveredModelRecord,
  ExternalProviderRecord,
  ModelRouterConfigRecord,
} from '../../types/qie';
import {
  isModelSelectableForNewRequests,
  LOCAL_MODEL_ID,
  LOCAL_PROVIDER_ID,
} from '../../engine/modelRouter';
import { useBackOverlay } from '../../navigation/YodhaNavigationContext';

const CAPABILITY_LABELS: { key: keyof DiscoveredModelRecord['capabilities']; label: string }[] = [
  { key: 'textGeneration', label: 'Text Generation' },
  { key: 'reasoning', label: 'Reasoning / Thinking' },
  { key: 'imageInput', label: 'Image Input' },
  { key: 'imageGeneration', label: 'Image Generation' },
  { key: 'videoInput', label: 'Video Input' },
  { key: 'audioInput', label: 'Audio Input' },
  { key: 'audioGeneration', label: 'Audio Generation' },
  { key: 'documentProcessing', label: 'Document Processing' },
  { key: 'toolCalling', label: 'Tool / Function Calling' },
  { key: 'structuredOutput', label: 'Structured Output' },
  { key: 'embeddings', label: 'Embeddings' },
  { key: 'streaming', label: 'Streaming' },
];

export function getProviderGroupLabel(type: ExternalProviderRecord['providerType']): string {
  switch (type) {
    case 'gemini':
      return 'Google Gemini';
    case 'openai':
      return 'OpenAI';
    case 'claude':
      return 'Anthropic Claude';
    case 'local_llm':
      return 'Local Models';
    default:
      return 'Other Providers';
  }
}

export function renderVerificationPill(val: CapabilityVerification) {
  if (val === 'supported') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
        Supported
      </span>
    );
  }
  if (val === 'unsupported') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap shrink-0 bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700">
        Unsupported
      </span>
    );
  }
  return (
    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap shrink-0 bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/30">
      Not verified
    </span>
  );
}

export function getStatusBadge(model: DiscoveredModelRecord): { label: string; className: string } {
  if (model.lifecycle === 'retired' || model.availabilityStatus === 'retired') {
    return {
      label: 'Retired',
      className: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40',
    };
  }
  if (!model.isAvailable || model.availabilityStatus === 'unavailable') {
    return {
      label: 'Unavailable',
      className: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40',
    };
  }
  if (model.lifecycle === 'deprecated' || model.availabilityStatus === 'deprecated') {
    return {
      label: 'Deprecated',
      className: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40',
    };
  }
  if (model.availabilityStatus === 'tested_ok') {
    return {
      label: `Tested${model.lastTestLatencyMs ? ` · ${model.lastTestLatencyMs}ms` : ''}`,
      className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
    };
  }
  if (model.availabilityStatus === 'permission_denied') {
    return {
      label: 'Permission Denied',
      className: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40',
    };
  }
  if (model.availabilityStatus === 'unsupported_operation') {
    return {
      label: 'Unsupported Op',
      className: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40',
    };
  }
  return {
    label: 'Not tested',
    className: 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  };
}

interface UniversalModelSelectorModalProps {
  open: boolean;
  onClose: () => void;
  providers: ExternalProviderRecord[];
  models: DiscoveredModelRecord[];
  routerConfig: ModelRouterConfigRecord;
  activeProviderId: string;
  activeModelId: string;
  isRefreshing: boolean;
  testingModelKey: string | null;
  lastRefreshedAt?: string | null;
  onRefreshModels: (providerId?: string) => Promise<void>;
  onTestModel: (providerId: string, modelId: string) => Promise<void>;
  onSelectModel: (providerId: string, modelId: string) => void;
  onToggleFavorite: (modelKey: string) => void;
  onSetDefaultModel: (modelKey: string) => void;
}

export const UniversalModelSelectorModal: React.FC<UniversalModelSelectorModalProps> = ({
  open,
  onClose,
  providers,
  models,
  routerConfig,
  activeProviderId,
  activeModelId,
  isRefreshing,
  testingModelKey,
  lastRefreshedAt,
  onRefreshModels,
  onTestModel,
  onSelectModel,
  onToggleFavorite,
  onSetDefaultModel,
}) => {
  const [search, setSearch] = useState('');
  const [providerGroupFilter, setProviderGroupFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'tested' | 'new' | 'favorites' | 'issues'>('all');
  const [capFilter, setCapFilter] = useState<'all' | 'text' | 'reasoning' | 'embeddings'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'context' | 'status'>('status');
  const [inspectedKey, setInspectedKey] = useState<string | null>(null);

  useBackOverlay(open, onClose, 'universal-model-selector');

  const favSet = useMemo(() => new Set(routerConfig.favoriteModelKeys), [routerConfig.favoriteModelKeys]);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models
      .filter((m) => {
        const group = getProviderGroupLabel(m.providerType);
        if (providerGroupFilter !== 'All' && group !== providerGroupFilter) return false;
        if (q) {
          const hay = `${m.displayName} ${m.modelId} ${m.providerName} ${m.family} ${m.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (statusFilter === 'active' && !isModelSelectableForNewRequests(m)) return false;
        if (statusFilter === 'tested' && m.availabilityStatus !== 'tested_ok') return false;
        if (statusFilter === 'new' && !m.isNew) return false;
        if (statusFilter === 'favorites' && !favSet.has(m.id)) return false;
        if (
          statusFilter === 'issues' &&
          m.isAvailable &&
          m.lifecycle === 'active' &&
          m.availabilityStatus !== 'permission_denied' &&
          m.availabilityStatus !== 'unsupported_operation'
        ) {
          return false;
        }
        if (capFilter === 'text' && m.capabilities.textGeneration === 'unsupported') return false;
        if (capFilter === 'reasoning' && m.capabilities.reasoning !== 'supported') return false;
        if (capFilter === 'embeddings' && m.capabilities.embeddings !== 'supported') return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'context') {
          return (b.contextWindowTokens ?? 0) - (a.contextWindowTokens ?? 0);
        }
        if (sortBy === 'status') {
          const score = (x: DiscoveredModelRecord) =>
            (favSet.has(x.id) ? 100 : 0) +
            (x.availabilityStatus === 'tested_ok' ? 50 : 0) +
            (x.isNew ? 25 : 0) +
            (isModelSelectableForNewRequests(x) ? 10 : -50);
          return score(b) - score(a) || a.displayName.localeCompare(b.displayName);
        }
        return a.displayName.localeCompare(b.displayName);
      });
  }, [models, search, providerGroupFilter, statusFilter, capFilter, sortBy, favSet]);

  const grouped = useMemo(() => {
    const order = ['Google Gemini', 'OpenAI', 'Anthropic Claude', 'Local Models', 'Other Providers'];
    const buckets = new Map<string, DiscoveredModelRecord[]>();
    for (const label of order) buckets.set(label, []);
    for (const m of filteredModels) {
      const label = getProviderGroupLabel(m.providerType);
      const arr = buckets.get(label) ?? [];
      arr.push(m);
      buckets.set(label, arr);
    }
    return order
      .map((label) => ({ label, items: buckets.get(label) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, [filteredModels]);

  const inspectedModel = useMemo(
    () => models.find((m) => m.id === inspectedKey) ?? filteredModels[0] ?? null,
    [models, inspectedKey, filteredModels]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Universal AI Model Selector"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl border border-[#D8A84E]/40 bg-white dark:bg-[#110D0F] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D8A84E]" />
              Universal AI Model Selector &amp; Catalogue
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#B9AD9F]">
              Dynamically discovered from connected provider accounts ·{' '}
              {lastRefreshedAt
                ? `Last refreshed: ${new Date(lastRefreshedAt).toLocaleString()}`
                : 'Not refreshed yet'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => void onRefreshModels()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Discovering...' : 'Refresh Models'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close model selector"
              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#161113] flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search model ID, display name, family..."
              aria-label="Search discovered models"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            aria-label="Filter by provider group"
            value={providerGroupFilter}
            onChange={(e) => setProviderGroupFilter(e.target.value)}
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
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active &amp; Selectable</option>
            <option value="tested">Tested Successfully</option>
            <option value="new">Newly Discovered</option>
            <option value="favorites">Favourites</option>
            <option value="issues">Deprecated / Unavailable</option>
          </select>
          <select
            aria-label="Filter by capability"
            value={capFilter}
            onChange={(e) => setCapFilter(e.target.value as typeof capFilter)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Capabilities</option>
            <option value="text">Text Generation</option>
            <option value="reasoning">Verified Reasoning</option>
            <option value="embeddings">Embeddings</option>
          </select>
          <select
            aria-label="Sort models"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="status">Sort: Recommended</option>
            <option value="name">Sort: Name</option>
            <option value="context">Sort: Context Window</option>
          </select>
        </div>

        {/* Body: Left Catalogue List + Right Model Details Panel */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          <div className="lg:col-span-7 overflow-y-auto p-4 space-y-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
            {/* Always-available Offline Core Option */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                YODHA Built-In Offline Core
              </p>
              <div
                className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                  activeProviderId === LOCAL_PROVIDER_ID
                    ? 'border-[#D8A84E] bg-[#9E1B1B]/12'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    YODHA Local AI (Offline Engine)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Deterministic JEE CAS + Physics/Chemistry Solvers + Local RAG · Zero API key needed
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectModel(LOCAL_PROVIDER_ID, LOCAL_MODEL_ID);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-600 shrink-0"
                >
                  {activeProviderId === LOCAL_PROVIDER_ID ? 'Active' : 'Use Offline'}
                </button>
              </div>
            </div>

            {grouped.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  No discovered external models match your filters
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click <strong>Refresh Models</strong> above to discover live models from your connected provider accounts ({providers.filter((p) => p.enabled && (!p.requiresApiKey || p.hasApiKey)).length} ready).
                </p>
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.label} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#D8A84E]">
                      {group.label} ({group.items.length})
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {group.items.map((m) => {
                      const selectable = isModelSelectableForNewRequests(m);
                      const isActive = activeProviderId === m.providerId && activeModelId === m.modelId;
                      const isFav = favSet.has(m.id);
                      const isDefault = routerConfig.defaultModelKey === m.id;
                      const badge = getStatusBadge(m);

                      return (
                        <div
                          key={m.id}
                          className={`rounded-xl border p-2.5 transition-colors ${
                            inspectedModel?.id === m.id
                              ? 'border-[#D8A84E] bg-[#D8A84E]/8'
                              : isActive
                                ? 'border-[#9E1B1B]/60 bg-[#9E1B1B]/10'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setInspectedKey(m.id)}
                              className="flex-1 min-w-0 text-left"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-slate-900 dark:text-[#F4EFE6] truncate">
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
                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {m.modelId}
                                {m.contextWindowTokens ? ` · ${(m.contextWindowTokens / 1000).toFixed(0)}k ctx` : ''}
                              </p>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onToggleFavorite(m.id)}
                                aria-label={isFav ? `Remove ${m.displayName} from favourites` : `Favourite ${m.displayName}`}
                                className={`p-1.5 rounded-lg border ${
                                  isFav
                                    ? 'border-[#D8A84E] text-[#D8A84E] bg-[#D8A84E]/15'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-400 hover:text-[#D8A84E]'
                                }`}
                              >
                                <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                              </button>
                              <button
                                type="button"
                                disabled={!selectable}
                                onClick={() => {
                                  onSelectModel(m.providerId, m.modelId);
                                  onClose();
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-40"
                              >
                                {isActive ? 'Selected' : selectable ? 'Select' : 'Blocked'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Right Details & On-Demand Testing Panel */}
          <div className="lg:col-span-5 overflow-y-auto p-4 bg-slate-50/50 dark:bg-[#0C090A]">
            {inspectedModel ? (
              <div className="space-y-4">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-[#D8A84E]">
                    {inspectedModel.providerName} · {inspectedModel.family}
                  </p>
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] mt-0.5">
                    {inspectedModel.displayName}
                  </h3>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                    {inspectedModel.modelId}
                  </p>
                  {inspectedModel.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                      {inspectedModel.description}
                    </p>
                  )}
                </div>

                {inspectedModel.deprecationNote && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{inspectedModel.deprecationNote}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                    <p className="text-[10px] uppercase text-slate-500">Context Window</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectedModel.contextWindowTokens
                        ? `${inspectedModel.contextWindowTokens.toLocaleString()} tokens`
                        : 'Not reported'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                    <p className="text-[10px] uppercase text-slate-500">Output Limit</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectedModel.outputTokenLimit
                        ? `${inspectedModel.outputTokenLimit.toLocaleString()} tokens`
                        : 'Not reported'}
                    </p>
                  </div>
                </div>

                {/* On-demand single-model availability test */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testingModelKey === inspectedModel.id || inspectedModel.lifecycle === 'retired'}
                    onClick={() => void onTestModel(inspectedModel.providerId, inspectedModel.modelId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D8A84E]/50 text-slate-900 dark:text-[#F4EFE6] bg-white dark:bg-[#191516] hover:border-[#D8A84E] disabled:opacity-50"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-[#D8A84E]" />
                    {testingModelKey === inspectedModel.id ? 'Testing Model...' : 'Test Model (On-Demand)'}
                  </button>
                  <button
                    type="button"
                    disabled={!isModelSelectableForNewRequests(inspectedModel)}
                    onClick={() => onSetDefaultModel(inspectedModel.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E] disabled:opacity-40"
                  >
                    {routerConfig.defaultModelKey === inspectedModel.id ? 'Default Model' : 'Set Default'}
                  </button>
                </div>

                {inspectedModel.availabilityStatus === 'tested_ok' && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verified live on {inspectedModel.lastTestedAt ? new Date(inspectedModel.lastTestedAt).toLocaleString() : 'just now'}
                    {inspectedModel.lastTestLatencyMs ? ` (${inspectedModel.lastTestLatencyMs}ms)` : ''}.
                  </p>
                )}

                {inspectedModel.lastTestError && (
                  <div className="rounded-lg border border-red-500/40 bg-red-50 dark:bg-red-950/30 p-3 text-xs space-y-1">
                    <p className="font-semibold text-red-800 dark:text-red-200 flex items-center gap-1.5">
                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                      {inspectedModel.lastTestError.title}
                    </p>
                    <p className="text-red-700 dark:text-red-300">{inspectedModel.lastTestError.message}</p>
                    <p className="text-red-600/90 dark:text-red-200/80 italic">
                      {inspectedModel.lastTestError.correctiveAction}
                    </p>
                  </div>
                )}

                {/* Honest Capability Matrix */}
                <div>
                  <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Verified Capabilities (Never Guessed From Model Name)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {CAPABILITY_LABELS.map((cap) => (
                      <div
                        key={cap.key}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 text-[11px]"
                      >
                        <span className="text-slate-700 dark:text-slate-300">{cap.label}</span>
                        {renderVerificationPill(inspectedModel.capabilities[cap.key])}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 p-6">
                Select any discovered model on the left to inspect its metadata, verified capabilities, and run an on-demand availability test.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
