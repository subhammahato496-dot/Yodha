import type {
  DiscoveredModelRecord,
  ExternalProviderRecord,
  ModelRouterConfigRecord,
  RouterTaskCategory,
} from '../types/qie';

export const LOCAL_PROVIDER_ID = 'yodha_local';
export const LOCAL_MODEL_ID = 'YODHA QIE v1 (Offline Engine)';

export const ROUTER_TASK_META: {
  id: RouterTaskCategory;
  label: string;
  description: string;
  preferredCapabilities: (keyof DiscoveredModelRecord['capabilities'])[];
}[] = [
  {
    id: 'simple_concept',
    label: 'Simple Concept Explanations',
    description: 'Fast conceptual intuition, definitions, and NCERT summaries.',
    preferredCapabilities: ['textGeneration', 'streaming'],
  },
  {
    id: 'difficult_jee',
    label: 'Difficult JEE Questions',
    description: 'Multi-concept JEE Advanced problems requiring structured verification.',
    preferredCapabilities: ['reasoning', 'textGeneration'],
  },
  {
    id: 'advanced_math',
    label: 'Advanced Mathematical Reasoning',
    description: 'Calculus, algebra, inequalities, matrices, and rigorous proofs.',
    preferredCapabilities: ['reasoning', 'textGeneration'],
  },
  {
    id: 'physics_solving',
    label: 'Physics Problem Solving',
    description: 'Mechanics, electromagnetism, optics, thermodynamics, and Olympiad setups.',
    preferredCapabilities: ['reasoning', 'textGeneration'],
  },
  {
    id: 'chemistry_solving',
    label: 'Chemistry Problem Solving',
    description: 'Physical chemistry numericals, organic mechanisms, and inorganic trends.',
    preferredCapabilities: ['textGeneration', 'reasoning'],
  },
  {
    id: 'document_analysis',
    label: 'Document Analysis',
    description: 'Long-context chapters, coaching modules, and structured question extraction.',
    preferredCapabilities: ['documentProcessing', 'textGeneration'],
  },
  {
    id: 'diagram_generation',
    label: 'Diagram Generation',
    description: 'Physics FBD, circuit, optics, and geometric SVG / visual workflows.',
    preferredCapabilities: ['structuredOutput', 'textGeneration'],
  },
  {
    id: 'coding',
    label: 'Coding & AI Studio Tools',
    description: 'Writing JavaScript/TypeScript solver tools and verification scripts.',
    preferredCapabilities: ['toolCalling', 'textGeneration'],
  },
  {
    id: 'analytics',
    label: 'Analytics & Performance Insights',
    description: 'Study coaching grounded in IndexedDB mastery and attempt records.',
    preferredCapabilities: ['structuredOutput', 'textGeneration'],
  },
  {
    id: 'ocr',
    label: 'OCR & Image Understanding',
    description: 'Reading scanned question sheets, handwritten work, and equations.',
    preferredCapabilities: ['imageInput', 'textGeneration'],
  },
];

export interface ModelRoutingResolution {
  providerId: string;
  providerLabel: string;
  modelId: string;
  isExternal: boolean;
  reason: string;
  fallbackUsed: boolean;
  fallbackNotice: string | null;
  blockedReason?: string;
  suggestedAlternatives: { providerId: string; providerName: string; modelId: string }[];
}

export function isModelSelectableForNewRequests(model: DiscoveredModelRecord): boolean {
  if (!model.isAvailable) return false;
  if (model.lifecycle === 'retired' || model.lifecycle === 'unavailable') return false;
  if (model.availabilityStatus === 'retired' || model.availabilityStatus === 'unavailable') return false;
  if (
    model.capabilities.embeddings === 'supported' &&
    model.capabilities.textGeneration === 'unsupported'
  ) {
    return false;
  }
  return true;
}

export function scoreModelForTask(
  model: DiscoveredModelRecord,
  task: RouterTaskCategory,
  favoriteKeys: Set<string>,
  preferredProviderId: string
): number {
  if (!isModelSelectableForNewRequests(model)) return -10_000;
  const meta = ROUTER_TASK_META.find((t) => t.id === task);
  let score = 10;

  if (model.providerId === preferredProviderId) score += 25;
  if (favoriteKeys.has(model.id)) score += 15;
  if (model.availabilityStatus === 'tested_ok') score += 20;
  if (model.lifecycle === 'deprecated') score -= 35;

  // Score strictly from verified capabilities & API metadata — NEVER assume most expensive is best!
  if (meta) {
    for (const cap of meta.preferredCapabilities) {
      if (model.capabilities[cap] === 'supported') score += 18;
      else if (model.capabilities[cap] === 'unsupported') score -= 40;
    }
  }

  if (task === 'document_analysis' && (model.contextWindowTokens ?? 0) >= 128_000) {
    score += 12;
  }

  return score;
}

export function findAlternativeModels(
  catalogue: DiscoveredModelRecord[],
  providers: ExternalProviderRecord[],
  excludeKey?: string,
  limit = 3
): { providerId: string; providerName: string; modelId: string }[] {
  const enabledIds = new Set(providers.filter((p) => p.enabled).map((p) => p.id));
  const candidates = catalogue
    .filter((m) => m.id !== excludeKey && enabledIds.has(m.providerId) && isModelSelectableForNewRequests(m))
    .sort((a, b) => {
      const aTested = a.availabilityStatus === 'tested_ok' ? 1 : 0;
      const bTested = b.availabilityStatus === 'tested_ok' ? 1 : 0;
      if (aTested !== bTested) return bTested - aTested;
      return a.displayName.localeCompare(b.displayName);
    })
    .slice(0, limit)
    .map((m) => ({
      providerId: m.providerId,
      providerName: m.providerName,
      modelId: m.modelId,
    }));

  if (candidates.length < limit) {
    candidates.push({
      providerId: LOCAL_PROVIDER_ID,
      providerName: 'YODHA Local AI (Offline Engine)',
      modelId: LOCAL_MODEL_ID,
    });
  }
  return candidates;
}

/**
 * Resolves which provider & model should handle a request.
 * - Honors manual mode, task-specific overrides, preferred provider, and fallback provider.
 * - Never silently switches providers without populating `fallbackUsed` + `fallbackNotice`.
 * - Blocks retired/unavailable models for new requests and provides active alternatives.
 */
export function resolveRoutedModel(params: {
  task: RouterTaskCategory;
  config: ModelRouterConfigRecord;
  catalogue: DiscoveredModelRecord[];
  providers: ExternalProviderRecord[];
  manualProviderId?: string;
  manualModelId?: string;
}): ModelRoutingResolution {
  const { task, config, catalogue, providers, manualProviderId, manualModelId } = params;
  const providerMap = new Map(providers.map((p) => [p.id, p]));
  const favSet = new Set(config.favoriteModelKeys);

  const pickBestModelForProvider = (providerId: string, requestedModelId?: string): DiscoveredModelRecord | null => {
    const providerModels = catalogue.filter(
      (m) => m.providerId === providerId && isModelSelectableForNewRequests(m)
    );
    if (requestedModelId) {
      const exact = providerModels.find((m) => m.modelId === requestedModelId);
      if (exact) return exact;
    }
    if (providerModels.length === 0) return null;
    return [...providerModels].sort(
      (a, b) =>
        scoreModelForTask(b, task, favSet, config.preferredProviderId) -
        scoreModelForTask(a, task, favSet, config.preferredProviderId)
    )[0];
  };

  const resolveFallback = (primaryReason: string, excludeKey?: string): ModelRoutingResolution => {
    const alts = findAlternativeModels(catalogue, providers, excludeKey);
    if (!config.allowFallbackWithDisclosure) {
      return {
        providerId: manualProviderId || config.preferredProviderId,
        providerLabel: providerMap.get(manualProviderId || config.preferredProviderId)?.name || 'Selected Provider',
        modelId: manualModelId || '',
        isExternal: (manualProviderId || config.preferredProviderId) !== LOCAL_PROVIDER_ID,
        reason: primaryReason,
        fallbackUsed: false,
        fallbackNotice: null,
        blockedReason: primaryReason,
        suggestedAlternatives: alts,
      };
    }

    const fbId = config.fallbackProviderId || LOCAL_PROVIDER_ID;
    if (fbId !== LOCAL_PROVIDER_ID) {
      const fbProv = providerMap.get(fbId);
      const fbModel = fbProv?.enabled ? pickBestModelForProvider(fbId) : null;
      if (fbProv?.enabled && (fbModel || fbProv.defaultModel)) {
        const chosenModel = fbModel?.modelId || fbProv.defaultModel;
        return {
          providerId: fbProv.id,
          providerLabel: fbProv.name,
          modelId: chosenModel,
          isExternal: true,
          reason: `Routed to configured fallback provider (${fbProv.name}).`,
          fallbackUsed: true,
          fallbackNotice: `Fallback active: ${primaryReason} Switched transparently to ${fbProv.name} (${chosenModel}).`,
          suggestedAlternatives: alts,
        };
      }
    }

    return {
      providerId: LOCAL_PROVIDER_ID,
      providerLabel: 'YODHA Local AI (Offline Engine)',
      modelId: LOCAL_MODEL_ID,
      isExternal: false,
      reason: 'Routed to YODHA Local AI (Offline Engine) fallback.',
      fallbackUsed: true,
      fallbackNotice: `Fallback active: ${primaryReason} Switched transparently to YODHA Local AI (Offline Engine).`,
      suggestedAlternatives: alts,
    };
  };

  // 1. Manual Mode
  if (config.mode === 'manual' && manualProviderId) {
    if (manualProviderId === LOCAL_PROVIDER_ID) {
      return {
        providerId: LOCAL_PROVIDER_ID,
        providerLabel: 'YODHA Local AI (Offline Engine)',
        modelId: LOCAL_MODEL_ID,
        isExternal: false,
        reason: 'Manual selection: YODHA Local AI (Offline Engine).',
        fallbackUsed: false,
        fallbackNotice: null,
        suggestedAlternatives: [],
      };
    }

    const prov = providerMap.get(manualProviderId);
    if (!prov || !prov.enabled) {
      return resolveFallback(`Selected provider "${prov?.name ?? manualProviderId}" is disabled or unavailable.`);
    }

    const chosenId = manualModelId || prov.defaultModel;
    const catEntry = catalogue.find((m) => m.providerId === manualProviderId && m.modelId === chosenId);
    if (catEntry && !isModelSelectableForNewRequests(catEntry)) {
      return resolveFallback(
        `Model "${chosenId}" is ${catEntry.lifecycle === 'retired' ? 'retired' : 'unavailable'} for new requests.`,
        catEntry.id
      );
    }

    return {
      providerId: prov.id,
      providerLabel: prov.name,
      modelId: chosenId || prov.availableModels[0] || '',
      isExternal: true,
      reason: `Manual selection: ${prov.name} · ${chosenId || 'default'}.`,
      fallbackUsed: false,
      fallbackNotice: null,
      suggestedAlternatives: [],
    };
  }

  // 2. Automatic Mode: check explicit Task-Specific Override first
  const override = config.taskOverrides[task];
  if (override) {
    if (override.providerId === LOCAL_PROVIDER_ID) {
      return {
        providerId: LOCAL_PROVIDER_ID,
        providerLabel: 'YODHA Local AI (Offline Engine)',
        modelId: LOCAL_MODEL_ID,
        isExternal: false,
        reason: `Task rule (${task}) routed to YODHA Local AI.`,
        fallbackUsed: false,
        fallbackNotice: null,
        suggestedAlternatives: [],
      };
    }
    const prov = providerMap.get(override.providerId);
    if (prov?.enabled && (!prov.requiresApiKey || prov.hasApiKey)) {
      const picked = pickBestModelForProvider(prov.id, override.modelId);
      if (picked || prov.defaultModel) {
        const modelId = picked?.modelId || prov.defaultModel;
        return {
          providerId: prov.id,
          providerLabel: prov.name,
          modelId,
          isExternal: true,
          reason: `Task rule (${task}) selected ${prov.name} · ${modelId}.`,
          fallbackUsed: false,
          fallbackNotice: null,
          suggestedAlternatives: [],
        };
      }
    }
    return resolveFallback(`Configured provider for "${task}" is unavailable.`);
  }

  // 3. Automatic Mode: score verified selectable models across enabled providers with keys
  if (config.preferredProviderId === LOCAL_PROVIDER_ID) {
    return {
      providerId: LOCAL_PROVIDER_ID,
      providerLabel: 'YODHA Local AI (Offline Engine)',
      modelId: LOCAL_MODEL_ID,
      isExternal: false,
      reason: `Preferred provider is YODHA Local AI for ${task}.`,
      fallbackUsed: false,
      fallbackNotice: null,
      suggestedAlternatives: [],
    };
  }

  const readyProviders = providers.filter((p) => p.enabled && (!p.requiresApiKey || p.hasApiKey));
  const readyIds = new Set(readyProviders.map((p) => p.id));
  const selectable = catalogue
    .filter((m) => readyIds.has(m.providerId) && isModelSelectableForNewRequests(m))
    .sort(
      (a, b) =>
        scoreModelForTask(b, task, favSet, config.preferredProviderId) -
        scoreModelForTask(a, task, favSet, config.preferredProviderId)
    );

  if (selectable.length > 0) {
    const top = selectable[0];
    const usedFallback = top.providerId !== config.preferredProviderId;
    return {
      providerId: top.providerId,
      providerLabel: top.providerName,
      modelId: top.modelId,
      isExternal: true,
      reason: `Auto-routed for "${task}" based on verified capabilities & preferences.`,
      fallbackUsed: usedFallback,
      fallbackNotice: usedFallback
        ? `Fallback active: Preferred provider unavailable; transparently routed to ${top.providerName} (${top.modelId}).`
        : null,
      suggestedAlternatives: findAlternativeModels(catalogue, providers, top.id, 2),
    };
  }

  // If no discovered catalogue yet, check if preferred provider has a default model ready
  const pref = providerMap.get(config.preferredProviderId);
  if (pref?.enabled && (!pref.requiresApiKey || pref.hasApiKey) && pref.defaultModel) {
    return {
      providerId: pref.id,
      providerLabel: pref.name,
      modelId: pref.defaultModel,
      isExternal: true,
      reason: `Auto-routed to preferred provider ${pref.name} (${pref.defaultModel}).`,
      fallbackUsed: false,
      fallbackNotice: null,
      suggestedAlternatives: [],
    };
  }

  return resolveFallback('No external provider is currently connected and ready.');
}

export function isCacheStale(lastRefreshedAt: string | null | undefined, staleMinutes = 15): boolean {
  if (!lastRefreshedAt) return true;
  const ts = Date.parse(lastRefreshedAt);
  if (!Number.isFinite(ts)) return true;
  return Date.now() - ts > staleMinutes * 60_000;
}
