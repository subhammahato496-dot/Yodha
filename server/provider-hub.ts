import { GoogleGenAI } from '@google/genai';
import type {
  DiscoveredModelRecord,
  ExternalProviderType,
  ModelAvailabilityStatus,
  ProviderConnectionStatus,
  ProviderDiscoveryResult,
  StructuredProviderError,
} from '../src/types/qie';
import {
  buildDiscoveryErrorResult,
  classifyProviderError,
  createUnverifiedCapabilities,
  diffDiscoveredCatalogue,
  discoverModelsFromProviderApi,
  ProviderApiError,
} from './model-discovery';

export type { ExternalProviderType, ProviderConnectionStatus };

interface StoredProviderEntry {
  id: string;
  name: string;
  providerType: ExternalProviderType;
  baseUrl?: string;
  defaultModel: string;
  availableModels: string[];
  enabled: boolean;
  // Server-memory-only key; never logged, never returned to client, never written to disk
  sessionApiKey?: string;
  envVarName?: string;
  connectionStatus: ProviderConnectionStatus;
  lastConnectedAt: string | null;
  lastTestedAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
  lastModelsRefreshedAt: string | null;
  supportsStreaming: boolean;
  supportsVision: boolean;
  requiresApiKey: boolean;
  isBuiltin: boolean;
  updatedAt: string;
}

export interface PublicProviderSummary {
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
  lastModelsRefreshedAt: string | null;
  discoveredModelCount: number;
  supportsStreaming: boolean;
  supportsVision: boolean;
  requiresApiKey: boolean;
  updatedAt: string;
}

export interface ProviderChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
  images?: { mimeType: string; base64Data: string }[];
}

export interface ProviderChatRequest {
  providerId: string;
  model?: string;
  systemPrompt?: string;
  messages: ProviderChatMessageInput[];
  signal?: AbortSignal;
}

export interface ProviderChatResponse {
  text: string;
  providerId: string;
  providerLabel: string;
  modelUsed: string;
  latencyMs: number;
}

// No static/hardcoded outdated model lists — models are dynamically discovered from provider APIs.
const DEFAULT_PROVIDERS: StoredProviderEntry[] = [
  {
    id: 'prov_gemini',
    name: 'Google Gemini',
    providerType: 'gemini',
    defaultModel: '',
    availableModels: [],
    enabled: true,
    envVarName: 'GEMINI_API_KEY',
    connectionStatus: 'untested',
    lastConnectedAt: null,
    lastTestedAt: null,
    lastLatencyMs: null,
    lastError: null,
    lastModelsRefreshedAt: null,
    supportsStreaming: true,
    supportsVision: true,
    requiresApiKey: true,
    isBuiltin: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prov_openai',
    name: 'OpenAI',
    providerType: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: '',
    availableModels: [],
    enabled: true,
    envVarName: 'OPENAI_API_KEY',
    connectionStatus: 'untested',
    lastConnectedAt: null,
    lastTestedAt: null,
    lastLatencyMs: null,
    lastError: null,
    lastModelsRefreshedAt: null,
    supportsStreaming: true,
    supportsVision: true,
    requiresApiKey: true,
    isBuiltin: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prov_claude',
    name: 'Anthropic Claude',
    providerType: 'claude',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: '',
    availableModels: [],
    enabled: true,
    envVarName: 'ANTHROPIC_API_KEY',
    connectionStatus: 'untested',
    lastConnectedAt: null,
    lastTestedAt: null,
    lastLatencyMs: null,
    lastError: null,
    lastModelsRefreshedAt: null,
    supportsStreaming: true,
    supportsVision: true,
    requiresApiKey: true,
    isBuiltin: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prov_ollama_local',
    name: 'Local LLM (Ollama / llama.cpp)',
    providerType: 'local_llm',
    baseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434/v1',
    defaultModel: '',
    availableModels: [],
    enabled: false,
    connectionStatus: 'disabled',
    lastConnectedAt: null,
    lastTestedAt: null,
    lastLatencyMs: null,
    lastError: null,
    lastModelsRefreshedAt: null,
    supportsStreaming: true,
    supportsVision: false,
    requiresApiKey: false,
    isBuiltin: true,
    updatedAt: new Date().toISOString(),
  },
];

const providerRegistry = new Map<string, StoredProviderEntry>(
  DEFAULT_PROVIDERS.map((p) => [p.id, { ...p }])
);

/** In-memory server catalogue keyed by providerId -> DiscoveredModelRecord[] */
const discoveredCatalogueByProvider = new Map<string, DiscoveredModelRecord[]>();

function getEnvKey(envVarName?: string): string | null {
  if (!envVarName) return null;
  const val = process.env[envVarName];
  if (!val || !val.trim() || val.startsWith('MY_')) return null;
  return val.trim();
}

function resolveEffectiveKey(entry: StoredProviderEntry): {
  key: string | null;
  source: 'env' | 'session_vault' | 'none';
} {
  if (entry.sessionApiKey && entry.sessionApiKey.trim()) {
    return { key: entry.sessionApiKey.trim(), source: 'session_vault' };
  }
  const envVal = getEnvKey(entry.envVarName);
  if (envVal) {
    return { key: envVal, source: 'env' };
  }
  return { key: null, source: 'none' };
}

function maskSecret(secret: string | null): string | null {
  if (!secret) return null;
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

/**
 * SSRF-safe endpoint validator:
 * - Blocks file:, javascript:, metadata IPs (169.254.169.254), and private LAN ranges for remote providers.
 * - Permits 127.0.0.1 / localhost ONLY for explicit `local_llm` provider type.
 */
export function validateProviderBaseUrl(
  rawUrl: string | undefined,
  providerType: ExternalProviderType
): { ok: true; normalized?: string } | { ok: false; error: string } {
  if (!rawUrl || !rawUrl.trim()) {
    if (providerType === 'openai_compatible' || providerType === 'local_llm' || providerType === 'self_hosted') {
      return { ok: false, error: 'A valid HTTP/HTTPS Base URL is required for this provider type.' };
    }
    return { ok: true, normalized: undefined };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Base URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// endpoints are allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isMetadata =
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.startsWith('169.254.');
  if (isMetadata) {
    return { ok: false, error: 'Cloud metadata IP addresses are blocked for security.' };
  }

  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const isPrivateLan =
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === '0.0.0.0';

  if (providerType !== 'local_llm' && (isLocalHost || isPrivateLan)) {
    return {
      ok: false,
      error:
        'Private/localhost URLs are only permitted under the "Local LLM (Ollama / llama.cpp)" provider type.',
    };
  }
  if (providerType === 'self_hosted' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Self-hosted remote inference endpoints must use HTTPS.' };
  }

  return { ok: true, normalized: parsed.toString().replace(/\/+$/, '') };
}

function toPublicSummary(entry: StoredProviderEntry): PublicProviderSummary {
  const { key, source } = resolveEffectiveKey(entry);
  const discovered = discoveredCatalogueByProvider.get(entry.id) ?? [];
  const activeDiscoveredIds = discovered
    .filter((m) => m.isAvailable && m.lifecycle !== 'retired')
    .map((m) => m.modelId);
  const mergedModels = activeDiscoveredIds.length > 0 ? activeDiscoveredIds : [...entry.availableModels];

  return {
    id: entry.id,
    name: entry.name,
    providerType: entry.providerType,
    baseUrl: entry.baseUrl,
    defaultModel: entry.defaultModel || mergedModels[0] || '',
    availableModels: mergedModels,
    enabled: entry.enabled,
    hasApiKey: Boolean(key),
    maskedKeyPreview: maskSecret(key),
    keySource: source,
    connectionStatus: !entry.enabled ? 'disabled' : entry.connectionStatus,
    lastConnectedAt: entry.lastConnectedAt,
    lastTestedAt: entry.lastTestedAt,
    lastLatencyMs: entry.lastLatencyMs,
    lastError: entry.lastError,
    lastModelsRefreshedAt: entry.lastModelsRefreshedAt,
    discoveredModelCount: discovered.filter((m) => m.isAvailable).length,
    supportsStreaming: entry.supportsStreaming,
    supportsVision: entry.supportsVision,
    requiresApiKey: entry.requiresApiKey,
    updatedAt: entry.updatedAt,
  };
}

export function listPublicProviders(): PublicProviderSummary[] {
  return Array.from(providerRegistry.values()).map(toPublicSummary);
}

export function getCachedModelCatalogue(): {
  models: DiscoveredModelRecord[];
  lastRefreshedByProvider: Record<string, string | null>;
} {
  const models: DiscoveredModelRecord[] = [];
  const lastRefreshedByProvider: Record<string, string | null> = {};
  for (const entry of providerRegistry.values()) {
    lastRefreshedByProvider[entry.id] = entry.lastModelsRefreshedAt;
    const list = discoveredCatalogueByProvider.get(entry.id) ?? [];
    models.push(...list);
  }
  return { models, lastRefreshedByProvider };
}

export function upsertProviderConfig(input: {
  id?: string;
  name?: string;
  providerType?: ExternalProviderType;
  baseUrl?: string;
  defaultModel?: string;
  availableModels?: string[];
  enabled?: boolean;
  apiKey?: string;
  removeApiKey?: boolean;
}): PublicProviderSummary {
  const existing = input.id ? providerRegistry.get(input.id) : undefined;
  const providerType = existing?.providerType ?? input.providerType;
  if (!providerType) {
    throw new Error('Provider type is required.');
  }
  const allowedTypes: ExternalProviderType[] = [
    'gemini',
    'openai',
    'claude',
    'openai_compatible',
    'local_llm',
    'self_hosted',
  ];
  if (!allowedTypes.includes(providerType)) {
    throw new Error('Unsupported provider type.');
  }

  const nextBaseUrl = input.baseUrl !== undefined ? input.baseUrl : existing?.baseUrl;
  const urlCheck = validateProviderBaseUrl(nextBaseUrl, providerType);
  if (!urlCheck.ok) {
    throw new Error(urlCheck.error);
  }

  const now = new Date().toISOString();
  const id = existing?.id ?? `prov_custom_${Date.now().toString(36)}`;
  const models = Array.isArray(input.availableModels) && input.availableModels.length > 0
    ? input.availableModels.map((m) => String(m).trim()).filter(Boolean).slice(0, 100)
    : existing?.availableModels ?? (input.defaultModel?.trim() ? [input.defaultModel.trim()] : []);
  const defaultModel = (input.defaultModel ?? existing?.defaultModel ?? models[0] ?? '').trim();

  if (!existing && !defaultModel) {
    throw new Error('Default model name is required when adding a custom provider.');
  }
  if (defaultModel && !models.includes(defaultModel)) {
    models.unshift(defaultModel);
  }

  let nextSessionKey = existing?.sessionApiKey;
  if (input.removeApiKey) {
    nextSessionKey = undefined;
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
    nextSessionKey = input.apiKey.trim();
  }

  const keyOrUrlChanged =
    Boolean(input.removeApiKey) ||
    Boolean(input.apiKey && input.apiKey.trim().length > 0) ||
    (input.baseUrl !== undefined && urlCheck.normalized !== existing?.baseUrl);

  const enabled = input.enabled !== undefined ? Boolean(input.enabled) : existing?.enabled ?? true;

  const updated: StoredProviderEntry = {
    id,
    name: (input.name ?? existing?.name ?? 'Custom AI Provider').trim().slice(0, 80),
    providerType,
    baseUrl: urlCheck.normalized,
    defaultModel,
    availableModels: models,
    enabled,
    sessionApiKey: nextSessionKey,
    envVarName: existing?.envVarName,
    connectionStatus: !enabled
      ? 'disabled'
      : keyOrUrlChanged
        ? 'untested'
        : existing?.connectionStatus ?? 'untested',
    lastConnectedAt: keyOrUrlChanged ? null : existing?.lastConnectedAt ?? null,
    lastTestedAt: keyOrUrlChanged ? null : existing?.lastTestedAt ?? null,
    lastLatencyMs: keyOrUrlChanged ? null : existing?.lastLatencyMs ?? null,
    lastError: keyOrUrlChanged ? null : existing?.lastError ?? null,
    lastModelsRefreshedAt: keyOrUrlChanged ? null : existing?.lastModelsRefreshedAt ?? null,
    supportsStreaming: true,
    supportsVision: providerType === 'gemini' || providerType === 'openai' || providerType === 'claude',
    requiresApiKey: providerType !== 'local_llm',
    isBuiltin: existing?.isBuiltin ?? false,
    updatedAt: now,
  };

  providerRegistry.set(id, updated);
  return toPublicSummary(updated);
}

export function deleteProviderConfig(id: string): { deleted: boolean } {
  const entry = providerRegistry.get(id);
  if (!entry) {
    throw new Error('Provider not found.');
  }
  if (entry.isBuiltin) {
    entry.sessionApiKey = undefined;
    entry.enabled = false;
    entry.connectionStatus = 'disabled';
    entry.lastError = null;
    entry.updatedAt = new Date().toISOString();
    providerRegistry.set(id, entry);
    return { deleted: false };
  }
  providerRegistry.delete(id);
  discoveredCatalogueByProvider.delete(id);
  return { deleted: true };
}

/**
 * Dynamically discovers all live models available to the connected account for one provider.
 */
export async function discoverProviderModels(providerId: string): Promise<ProviderDiscoveryResult> {
  const entry = providerRegistry.get(providerId);
  if (!entry) {
    throw new ProviderApiError(
      classifyProviderError({
        providerName: providerId,
        isConfig: true,
        detail: 'Provider not found.',
      })
    );
  }

  const prevModels = discoveredCatalogueByProvider.get(providerId) ?? [];
  if (!entry.enabled) {
    const err = classifyProviderError({
      providerName: entry.name,
      isConfig: true,
      detail: `${entry.name} is currently disabled. Enable it to discover models.`,
    });
    return buildDiscoveryErrorResult(
      { providerId: entry.id, providerName: entry.name, providerType: entry.providerType },
      prevModels,
      err
    );
  }

  const { key } = resolveEffectiveKey(entry);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 16_000);

  try {
    const { models: incoming, pagesFetched } = await discoverModelsFromProviderApi({
      providerId: entry.id,
      providerName: entry.name,
      providerType: entry.providerType,
      baseUrl: entry.baseUrl,
      apiKey: key,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const now = new Date().toISOString();
    const { merged, newModelIds, removedModelIds } = diffDiscoveredCatalogue(prevModels, incoming, now);
    discoveredCatalogueByProvider.set(entry.id, merged);

    const activeIds = merged
      .filter((m) => m.isAvailable && m.lifecycle !== 'retired')
      .map((m) => m.modelId);
    const chatCapableModels = merged.filter(
      (m) =>
        m.isAvailable &&
        m.lifecycle === 'active' &&
        m.capabilities.textGeneration === 'supported' &&
        m.capabilities.embeddings !== 'supported' &&
        !/(tts|transcribe|live|image|computer-use|robotics|aqa|lyria|genie|antigravity|deep-research|decision|nano-banana)/i.test(
          m.modelId
        )
    );
    // Prefer already-tested model, otherwise pick the latest listed general text model
    const activeTextModel =
      chatCapableModels.find((m) => m.availabilityStatus === 'tested_ok') ??
      chatCapableModels[chatCapableModels.length - 1] ??
      merged.find(
        (m) =>
          m.isAvailable &&
          m.lifecycle === 'active' &&
          m.capabilities.textGeneration !== 'unsupported'
      );

    entry.availableModels = activeIds;
    if ((!entry.defaultModel || !activeIds.includes(entry.defaultModel)) && activeTextModel) {
      entry.defaultModel = activeTextModel.modelId;
    }
    entry.lastModelsRefreshedAt = now;
    entry.lastError = null;
    if (entry.connectionStatus === 'untested' || entry.connectionStatus === 'error') {
      entry.connectionStatus = 'connected';
      entry.lastConnectedAt = now;
    }
    entry.updatedAt = now;
    providerRegistry.set(entry.id, entry);

    return {
      providerId: entry.id,
      providerName: entry.name,
      providerType: entry.providerType,
      fetchedAt: now,
      models: merged,
      newModelIds,
      removedModelIds,
      pagesFetched,
    };
  } catch (err) {
    clearTimeout(timeout);
    const structured: StructuredProviderError =
      err instanceof ProviderApiError
        ? err.structured
        : classifyProviderError({
            providerName: entry.name,
            detail: err instanceof Error ? err.message : undefined,
          });
    entry.lastError = structured.message;
    entry.updatedAt = new Date().toISOString();
    providerRegistry.set(entry.id, entry);
    return buildDiscoveryErrorResult(
      { providerId: entry.id, providerName: entry.name, providerType: entry.providerType },
      prevModels,
      structured
    );
  }
}

export async function discoverAllEnabledProviderModels(): Promise<{
  results: ProviderDiscoveryResult[];
  providers: PublicProviderSummary[];
  allModels: DiscoveredModelRecord[];
}> {
  const targets = Array.from(providerRegistry.values()).filter((p) => {
    if (!p.enabled) return false;
    const { key } = resolveEffectiveKey(p);
    return !p.requiresApiKey || Boolean(key);
  });

  const results = await Promise.all(targets.map((p) => discoverProviderModels(p.id)));
  const { models } = getCachedModelCatalogue();
  return {
    results,
    providers: listPublicProviders(),
    allModels: models,
  };
}

function buildOpenAICompatMessages(req: ProviderChatRequest) {
  const list: Record<string, unknown>[] = [];
  if (req.systemPrompt?.trim()) {
    list.push({ role: 'system', content: req.systemPrompt.trim() });
  }
  for (const m of req.messages) {
    if (m.role === 'user' && m.images && m.images.length > 0) {
      const parts: Record<string, unknown>[] = [{ type: 'text', text: m.content }];
      for (const img of m.images.slice(0, 3)) {
        parts.push({
          type: 'image_url',
          image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
        });
      }
      list.push({ role: 'user', content: parts });
    } else {
      list.push({ role: m.role, content: m.content });
    }
  }
  return list;
}

/**
 * Executes a real chat completion request against the configured external/local provider.
 * Always throws sanitized ProviderApiError with clean category + corrective guidance.
 */
export async function runExternalProviderChat(
  req: ProviderChatRequest,
  onChunk?: (delta: string) => void
): Promise<ProviderChatResponse> {
  const entry = providerRegistry.get(req.providerId);
  if (!entry) {
    throw new ProviderApiError(
      classifyProviderError({
        providerName: req.providerId,
        isConfig: true,
        detail: 'Selected AI provider was not found.',
      })
    );
  }
  if (!entry.enabled) {
    throw new ProviderApiError(
      classifyProviderError({
        providerName: entry.name,
        isConfig: true,
        detail: `Provider "${entry.name}" is currently disabled. Enable it in AI Provider Centre.`,
      })
    );
  }

  const { key } = resolveEffectiveKey(entry);
  if (entry.requiresApiKey && !key) {
    throw new ProviderApiError(
      classifyProviderError({
        providerName: entry.name,
        isConfig: true,
        detail: `No API key configured for ${entry.name}.`,
      })
    );
  }

  const model = (req.model || entry.defaultModel).trim();
  if (!model) {
    throw new ProviderApiError(
      classifyProviderError({
        providerName: entry.name,
        isConfig: true,
        detail: `No active model selected for ${entry.name}. Click "Refresh Models" first.`,
      })
    );
  }

  // Block retired models cleanly before making a futile request
  const cachedRecord = (discoveredCatalogueByProvider.get(entry.id) ?? []).find(
    (m) => m.modelId === model
  );
  if (cachedRecord?.lifecycle === 'retired') {
    throw new ProviderApiError({
      category: 'not_found_404',
      httpStatus: 404,
      title: `${entry.name}: Model Retired`,
      message: `Model "${model}" is marked retired and cannot be used for new requests.`,
      correctiveAction: 'Select an active model from the Universal Model Selector. Your conversation history is preserved.',
    });
  }

  const started = Date.now();

  if (entry.providerType === 'gemini') {
    try {
      const ai = new GoogleGenAI({
        apiKey: key!,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });
      const contents = req.messages.map((m) => {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
          { text: m.content },
        ];
        if (m.role === 'user' && m.images && m.images.length > 0) {
          for (const img of m.images.slice(0, 3)) {
            parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64Data } });
          }
        }
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

      if (onChunk) {
        const stream = await ai.models.generateContentStream({
          model,
          contents,
          config: req.systemPrompt ? { systemInstruction: req.systemPrompt } : undefined,
        });
        let full = '';
        for await (const chunk of stream) {
          if (req.signal?.aborted) break;
          const delta = chunk.text ?? '';
          if (delta) {
            full += delta;
            onChunk(delta);
          }
        }
        return {
          text: full.trim(),
          providerId: entry.id,
          providerLabel: entry.name,
          modelUsed: model,
          latencyMs: Date.now() - started,
        };
      }

      const resp = await ai.models.generateContent({
        model,
        contents,
        config: req.systemPrompt ? { systemInstruction: req.systemPrompt } : undefined,
      });
      return {
        text: (resp.text ?? '').trim(),
        providerId: entry.id,
        providerLabel: entry.name,
        modelUsed: model,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      const status = typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : undefined;
      throw new ProviderApiError(
        classifyProviderError({
          httpStatus: status,
          providerName: entry.name,
          detail: err instanceof Error ? err.message : undefined,
        })
      );
    }
  }

  if (entry.providerType === 'claude') {
    const endpoint = `${entry.baseUrl || 'https://api.anthropic.com/v1'}/messages`;
    const body = {
      model,
      max_tokens: 2048,
      system: req.systemPrompt || undefined,
      messages: req.messages.map((m) => {
        if (m.role === 'user' && m.images && m.images.length > 0) {
          return {
            role: 'user',
            content: [
              ...m.images.slice(0, 3).map((img) => ({
                type: 'image',
                source: { type: 'base64', media_type: img.mimeType, data: img.base64Data },
              })),
              { type: 'text', text: m.content },
            ],
          };
        }
        return { role: m.role, content: m.content };
      }),
    };

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key!,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
        signal: req.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      throw new ProviderApiError(
        classifyProviderError({
          providerName: entry.name,
          isNetwork: true,
          detail: err instanceof Error ? err.message : undefined,
        })
      );
    }

    const data = (await res.json().catch(() => ({}))) as {
      content?: Array<{ type: string; text?: string }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new ProviderApiError(
        classifyProviderError({
          httpStatus: res.status,
          providerName: entry.name,
          detail: data.error?.message,
        })
      );
    }
    const text = (data.content ?? [])
      .filter((c) => c.type === 'text' && c.text)
      .map((c) => c.text)
      .join('\n')
      .trim();
    if (onChunk && text) onChunk(text);
    return {
      text,
      providerId: entry.id,
      providerLabel: entry.name,
      modelUsed: model,
      latencyMs: Date.now() - started,
    };
  }

  // OpenAI, OpenAI-compatible, Local LLM (Ollama /v1), Self-hosted OpenAI-compatible
  const base = (entry.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }

  const useStream = Boolean(onChunk);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: buildOpenAICompatMessages(req),
        stream: useStream,
      }),
      signal: req.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    throw new ProviderApiError(
      classifyProviderError({
        providerName: entry.name,
        isNetwork: true,
        detail: err instanceof Error ? err.message : undefined,
      })
    );
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string }; message?: string };
    throw new ProviderApiError(
      classifyProviderError({
        httpStatus: res.status,
        providerName: entry.name,
        detail: errBody.error?.message || errBody.message,
      })
    );
  }

  if (useStream && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    while (true) {
      if (req.signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content ?? '';
          if (delta) {
            full += delta;
            onChunk?.(delta);
          }
        } catch {
          // Ignore malformed SSE fragment
        }
      }
    }
    return {
      text: full.trim(),
      providerId: entry.id,
      providerLabel: entry.name,
      modelUsed: model,
      latencyMs: Date.now() - started,
    };
  }

  const data = (await res.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = (data.choices?.[0]?.message?.content ?? '').trim();
  return {
    text,
    providerId: entry.id,
    providerLabel: entry.name,
    modelUsed: model,
    latencyMs: Date.now() - started,
  };
}

/**
 * On-demand single-model lightweight availability test (triggered ONLY on explicit user click).
 * Never auto-spams paid test calls across the catalogue.
 */
export async function testSingleModelAvailability(
  providerId: string,
  modelId: string
): Promise<{
  ok: boolean;
  model: DiscoveredModelRecord;
  replyPreview?: string;
  error?: StructuredProviderError;
}> {
  const entry = providerRegistry.get(providerId);
  if (!entry) {
    throw new Error('Provider not found.');
  }
  const cleanModelId = modelId.trim();
  const list = discoveredCatalogueByProvider.get(providerId) ?? [];
  const existingIdx = list.findIndex((m) => m.modelId === cleanModelId);
  const now = new Date().toISOString();

  const baseRecord: DiscoveredModelRecord =
    existingIdx >= 0
      ? { ...list[existingIdx] }
      : {
          id: `${providerId}::${cleanModelId}`,
          providerId,
          providerName: entry.name,
          providerType: entry.providerType,
          modelId: cleanModelId,
          displayName: cleanModelId,
          family: cleanModelId.split(/[-:/]/)[0] || 'general',
          lifecycle: 'active',
          availabilityStatus: 'discovered',
          capabilities: createUnverifiedCapabilities(),
          inputModalities: [],
          outputModalities: [],
          isNew: false,
          isAvailable: true,
          firstDiscoveredAt: now,
          lastDiscoveredAt: now,
        };

  if (baseRecord.lifecycle === 'retired') {
    baseRecord.availabilityStatus = 'retired';
    baseRecord.lastTestedAt = now;
    return {
      ok: false,
      model: baseRecord,
      error: {
        category: 'not_found_404',
        httpStatus: 404,
        title: `${entry.name}: Model Retired`,
        message: `"${cleanModelId}" is retired and cannot be invoked.`,
        correctiveAction: 'Choose an active model from the catalogue.',
      },
    };
  }

  // If metadata explicitly says embeddings-only (no text generation), report unsupported for chat test honestly
  if (
    baseRecord.capabilities.embeddings === 'supported' &&
    baseRecord.capabilities.textGeneration === 'unsupported'
  ) {
    baseRecord.availabilityStatus = 'unsupported_operation';
    baseRecord.lastTestedAt = now;
    baseRecord.lastTestError = {
      category: 'invalid_config',
      title: 'Embedding-Only Model',
      message: `"${cleanModelId}" only supports embeddings (not text chat generation).`,
      correctiveAction: 'Use this model for vector embeddings / RAG retrieval rather than chat completions.',
    };
    const updatedList = existingIdx >= 0 ? list.map((m, i) => (i === existingIdx ? baseRecord : m)) : [...list, baseRecord];
    discoveredCatalogueByProvider.set(providerId, updatedList);
    return { ok: false, model: baseRecord, error: baseRecord.lastTestError };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14_000);
  try {
    const resp = await runExternalProviderChat({
      providerId,
      model: cleanModelId,
      systemPrompt: 'Reply with OK only.',
      messages: [{ role: 'user', content: 'Ping. Reply OK.' }],
      signal: controller.signal,
    });
    clearTimeout(timeout);

    baseRecord.availabilityStatus = 'tested_ok';
    baseRecord.isAvailable = true;
    baseRecord.capabilities = {
      ...baseRecord.capabilities,
      textGeneration: 'supported',
    };
    baseRecord.lastTestedAt = new Date().toISOString();
    baseRecord.lastTestLatencyMs = resp.latencyMs;
    baseRecord.lastTestError = null;

    const updatedList =
      existingIdx >= 0 ? list.map((m, i) => (i === existingIdx ? baseRecord : m)) : [...list, baseRecord];
    discoveredCatalogueByProvider.set(providerId, updatedList);

    return {
      ok: true,
      model: baseRecord,
      replyPreview: resp.text.slice(0, 60) || 'OK',
    };
  } catch (err) {
    clearTimeout(timeout);
    const structured: StructuredProviderError =
      err instanceof ProviderApiError
        ? err.structured
        : classifyProviderError({
            providerName: entry.name,
            isTimeout: err instanceof Error && err.name === 'AbortError',
            detail: err instanceof Error ? err.message : undefined,
          });

    const mappedStatus: ModelAvailabilityStatus =
      structured.category === 'permission_403' || structured.category === 'auth_401'
        ? 'permission_denied'
        : structured.category === 'not_found_404'
          ? 'unavailable'
          : structured.message.toLowerCase().includes('not supported') ||
              structured.message.toLowerCase().includes('unsupported')
            ? 'unsupported_operation'
            : 'unknown';

    baseRecord.availabilityStatus = mappedStatus;
    if (structured.category === 'not_found_404') {
      baseRecord.isAvailable = false;
    }
    baseRecord.lastTestedAt = new Date().toISOString();
    baseRecord.lastTestLatencyMs = null;
    baseRecord.lastTestError = structured;

    // Only update existing catalogue entries — never pollute the catalogue with nonexistent ad-hoc IDs
    if (existingIdx >= 0) {
      const updatedList = list.map((m, i) => (i === existingIdx ? baseRecord : m));
      discoveredCatalogueByProvider.set(providerId, updatedList);
    }

    return { ok: false, model: baseRecord, error: structured };
  }
}

/**
 * Live connection probe. Automatically triggers dynamic model discovery first, then verifies live reply.
 */
export async function testProviderConnection(
  providerId: string
): Promise<{
  ok: boolean;
  provider: PublicProviderSummary;
  discovery?: ProviderDiscoveryResult;
  replyPreview?: string;
  error?: string;
  structuredError?: StructuredProviderError;
}> {
  const entry = providerRegistry.get(providerId);
  if (!entry) {
    throw new Error('Provider not found.');
  }

  const now = new Date().toISOString();
  entry.lastTestedAt = now;

  if (!entry.enabled) {
    entry.connectionStatus = 'disabled';
    entry.lastError = 'Provider is disabled. Enable it before testing.';
    providerRegistry.set(providerId, entry);
    return { ok: false, provider: toPublicSummary(entry), error: entry.lastError };
  }

  // Step 1: Live dynamic model discovery so active models match the connected account
  const discovery = await discoverProviderModels(providerId);
  if (discovery.error) {
    entry.connectionStatus = 'error';
    entry.lastError = discovery.error.message;
    entry.lastLatencyMs = null;
    entry.updatedAt = new Date().toISOString();
    providerRegistry.set(providerId, entry);
    return {
      ok: false,
      provider: toPublicSummary(entry),
      discovery,
      error: discovery.error.message,
      structuredError: discovery.error,
    };
  }

  // Pick an active text-generation model for the lightweight ping
  const candidateModel =
    entry.defaultModel ||
    discovery.models.find((m) => m.isAvailable && m.capabilities.textGeneration !== 'unsupported')?.modelId ||
    discovery.models[0]?.modelId;

  if (!candidateModel) {
    entry.connectionStatus = 'connected';
    entry.lastConnectedAt = new Date().toISOString();
    entry.lastError = null;
    providerRegistry.set(providerId, entry);
    return {
      ok: true,
      provider: toPublicSummary(entry),
      discovery,
      replyPreview: `Discovered ${discovery.models.length} models`,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14_000);

  try {
    const resp = await runExternalProviderChat({
      providerId,
      model: candidateModel,
      systemPrompt: 'Reply with OK only.',
      messages: [{ role: 'user', content: 'Ping. Reply OK.' }],
      signal: controller.signal,
    });
    clearTimeout(timeout);

    entry.connectionStatus = 'connected';
    entry.lastConnectedAt = new Date().toISOString();
    entry.lastLatencyMs = resp.latencyMs;
    entry.lastError = null;
    entry.updatedAt = new Date().toISOString();
    providerRegistry.set(providerId, entry);

    // Mark the tested default model as tested_ok in catalogue
    const list = discoveredCatalogueByProvider.get(providerId) ?? [];
    const updatedList = list.map((m) =>
      m.modelId === candidateModel
        ? {
            ...m,
            availabilityStatus: 'tested_ok' as const,
            lastTestedAt: entry.lastConnectedAt,
            lastTestLatencyMs: resp.latencyMs,
            lastTestError: null,
          }
        : m
    );
    discoveredCatalogueByProvider.set(providerId, updatedList);

    return {
      ok: true,
      provider: toPublicSummary(entry),
      discovery: { ...discovery, models: updatedList },
      replyPreview: resp.text.slice(0, 60) || 'OK',
    };
  } catch (err) {
    clearTimeout(timeout);
    const structured: StructuredProviderError =
      err instanceof ProviderApiError
        ? err.structured
        : classifyProviderError({
            providerName: entry.name,
            isTimeout: err instanceof Error && err.name === 'AbortError',
            detail: err instanceof Error ? err.message : undefined,
          });
    entry.connectionStatus = 'error';
    entry.lastError = structured.message;
    entry.lastLatencyMs = null;
    entry.updatedAt = new Date().toISOString();
    providerRegistry.set(providerId, entry);
    return {
      ok: false,
      provider: toPublicSummary(entry),
      discovery,
      error: structured.message,
      structuredError: structured,
    };
  }
}

