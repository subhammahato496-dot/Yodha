import type {
  CapabilityVerification,
  DiscoveredModelCapabilities,
  DiscoveredModelRecord,
  ExternalProviderType,
  ModelAvailabilityStatus,
  ModelLifecycleState,
  ProviderDiscoveryResult,
  StructuredProviderError,
} from '../src/types/qie';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class ProviderApiError extends Error {
  structured: StructuredProviderError;

  constructor(structured: StructuredProviderError) {
    super(structured.message);
    this.name = 'ProviderApiError';
    this.structured = structured;
  }
}

export function createUnverifiedCapabilities(): DiscoveredModelCapabilities {
  return {
    textGeneration: 'not_verified',
    reasoning: 'not_verified',
    imageInput: 'not_verified',
    imageGeneration: 'not_verified',
    videoInput: 'not_verified',
    audioInput: 'not_verified',
    audioGeneration: 'not_verified',
    documentProcessing: 'not_verified',
    toolCalling: 'not_verified',
    structuredOutput: 'not_verified',
    embeddings: 'not_verified',
    streaming: 'not_verified',
  };
}

/**
 * Sanitizes upstream provider errors into clean, human-readable categories.
 * Never leaks raw JSON payloads, headers, or API keys.
 */
export function classifyProviderError(params: {
  httpStatus?: number;
  providerName: string;
  detail?: string;
  isTimeout?: boolean;
  isNetwork?: boolean;
  isConfig?: boolean;
}): StructuredProviderError {
  const { httpStatus, providerName, detail, isTimeout, isNetwork, isConfig } = params;
  const safeDetail = (detail ?? '')
    .replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[redacted]')
    .replace(/AIza[a-zA-Z0-9_-]{10,}/g, '[redacted]')
    .replace(/\{[\s\S]*\}/g, '')
    .trim()
    .slice(0, 220);

  if (isConfig) {
    return {
      category: 'invalid_config',
      title: `${providerName}: Configuration Required`,
      message: safeDetail || `${providerName} is missing required credentials or endpoint configuration.`,
      correctiveAction: 'Open AI Provider Centre to configure an API key, enable the provider, or check the endpoint URL.',
    };
  }

  if (isTimeout || isNetwork) {
    return {
      category: 'network',
      title: `${providerName}: Network or Timeout Error`,
      message: isTimeout
        ? `${providerName} did not respond before the request timeout.`
        : safeDetail || `Could not reach ${providerName}. Check network access or local inference server status.`,
      correctiveAction: 'Verify internet connectivity (or local Ollama/llama.cpp server status) and retry, or switch to YODHA Local AI.',
    };
  }

  if (httpStatus === 401) {
    return {
      category: 'auth_401',
      httpStatus: 401,
      title: `${providerName}: Authentication Failed (401)`,
      message: `The API key for ${providerName} was rejected or has expired.`,
      correctiveAction: 'Update the API key in AI Provider Centre or server environment variables and re-test.',
    };
  }

  if (httpStatus === 403) {
    return {
      category: 'permission_403',
      httpStatus: 403,
      title: `${providerName}: Permission Denied (403)`,
      message: `Your ${providerName} account does not currently have access to this model or operation.`,
      correctiveAction: 'Check account tier/permissions with your provider or select another available model.',
    };
  }

  if (httpStatus === 404) {
    return {
      category: 'not_found_404',
      httpStatus: 404,
      title: `${providerName}: Model or Endpoint Not Found (404)`,
      message: `The requested model or API path was not found on ${providerName}. It may have been renamed, removed, or retired.`,
      correctiveAction: 'Click "Refresh Models" to fetch the latest catalogue and pick an active model.',
    };
  }

  if (httpStatus === 429) {
    return {
      category: 'rate_limit_429',
      httpStatus: 429,
      title: `${providerName}: Rate Limit or Quota Exceeded (429)`,
      message: `${providerName} temporarily rate-limited requests or your account quota is exhausted.`,
      correctiveAction: 'Wait briefly before retrying, switch to a lighter model, or use YODHA Local AI offline.',
    };
  }

  if (typeof httpStatus === 'number' && httpStatus >= 500) {
    return {
      category: 'server_5xx',
      httpStatus,
      title: `${providerName}: Provider Service Error (${httpStatus})`,
      message: `${providerName} experienced a temporary upstream server error (${httpStatus}).`,
      correctiveAction: 'Retry in a few moments or switch to a fallback provider / YODHA Local AI.',
    };
  }

  // Fallback inspection of error message strings from SDK exceptions (e.g. @google/genai)
  const lower = (detail ?? '').toLowerCase();
  if (lower.includes('401') || lower.includes('api key not valid') || lower.includes('unauthenticated') || lower.includes('invalid api key')) {
    return classifyProviderError({ httpStatus: 401, providerName });
  }
  if (lower.includes('403') || lower.includes('permission denied') || lower.includes('forbidden')) {
    return classifyProviderError({ httpStatus: 403, providerName });
  }
  if (lower.includes('404') || lower.includes('not found') || lower.includes('is not found for api version')) {
    return classifyProviderError({ httpStatus: 404, providerName });
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return classifyProviderError({ httpStatus: 429, providerName });
  }
  if (lower.includes('500') || lower.includes('502') || lower.includes('503') || lower.includes('504') || lower.includes('overloaded')) {
    return classifyProviderError({ httpStatus: 503, providerName });
  }

  return {
    category: 'server_5xx',
    httpStatus,
    title: `${providerName}: Request Failed`,
    message: safeDetail || `${providerName} could not complete the request.`,
    correctiveAction: 'Check provider status in AI Provider Centre or switch to another model.',
  };
}

function extractSafeErrorMessage(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const obj = body as Record<string, unknown>;
  if (obj.error && typeof obj.error === 'object') {
    const nested = obj.error as Record<string, unknown>;
    if (typeof nested.message === 'string') return nested.message;
  }
  if (typeof obj.message === 'string') return obj.message;
  if (typeof obj.error === 'string') return obj.error;
  return '';
}

function inferLifecycleFromExplicitMetadata(
  description?: string,
  explicitStatus?: string
): { lifecycle: ModelLifecycleState; deprecationNote: string | null } {
  const statusLower = (explicitStatus ?? '').toLowerCase();
  if (statusLower.includes('retired') || statusLower.includes('sunset') || statusLower.includes('discontinued')) {
    return { lifecycle: 'retired', deprecationNote: explicitStatus || 'Marked retired by provider metadata.' };
  }
  if (statusLower.includes('deprecated')) {
    return { lifecycle: 'deprecated', deprecationNote: explicitStatus || 'Marked deprecated by provider metadata.' };
  }

  const descLower = (description ?? '').toLowerCase();
  if (
    /\b(discontinued|retired|shut down|no longer available)\b/.test(descLower)
  ) {
    return { lifecycle: 'retired', deprecationNote: 'Provider description notes this model is retired/discontinued.' };
  }
  if (/\b(deprecated|legacy|will be shut down|scheduled for removal)\b/.test(descLower)) {
    return { lifecycle: 'deprecated', deprecationNote: 'Provider description notes this model is deprecated.' };
  }

  return { lifecycle: 'active', deprecationNote: null };
}

function extractFamilyLabel(modelId: string, explicitFamily?: string): string {
  if (explicitFamily && explicitFamily.trim()) return explicitFamily.trim();
  const clean = modelId.replace(/^models\//, '');
  const parts = clean.split(/[-:/]/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}-${parts[1]}`;
  }
  return parts[0] || 'general';
}

function parseGeminiCapabilities(
  methods: string[] | undefined,
  thinkingFlag?: boolean
): {
  capabilities: DiscoveredModelCapabilities;
  inputModalities: string[];
  outputModalities: string[];
} {
  const caps = createUnverifiedCapabilities();
  const mSet = new Set((methods ?? []).map((m) => m.toLowerCase()));
  const inputModalities: string[] = [];
  const outputModalities: string[] = [];

  const hasGenerate = mSet.has('generatecontent');
  const hasEmbed = mSet.has('embedcontent') || mSet.has('batchembedcontents') || mSet.has('embedtext');
  const hasPredict = mSet.has('predict') || mSet.has('predictlongrunning');
  const hasBidi = mSet.has('bidigeneratecontent');

  if (hasGenerate) {
    caps.textGeneration = 'supported';
    caps.streaming = 'supported';
    inputModalities.push('text');
    outputModalities.push('text');
  } else if (mSet.size > 0) {
    caps.textGeneration = 'unsupported';
  }

  if (hasEmbed) {
    caps.embeddings = 'supported';
    if (!inputModalities.includes('text')) inputModalities.push('text');
    outputModalities.push('embedding_vector');
  } else if (mSet.size > 0) {
    caps.embeddings = 'unsupported';
  }

  if (hasBidi) {
    caps.streaming = 'supported';
    caps.audioInput = 'supported';
    inputModalities.push('audio');
  }

  if (thinkingFlag === true) {
    caps.reasoning = 'supported';
  } else if (thinkingFlag === false) {
    caps.reasoning = 'unsupported';
  }

  // Note: Only mark imageGeneration if API methods explicitly signal predict/imagen or image output
  if (hasPredict && !hasGenerate && !hasEmbed) {
    caps.imageGeneration = 'not_verified';
  }

  // Keep imageInput, videoInput, audioGeneration, documentProcessing, toolCalling, structuredOutput
  // as 'not_verified' unless explicitly returned by provider metadata — NEVER guess solely from model name!
  return { capabilities: caps, inputModalities, outputModalities };
}

export interface DiscoverModelsInput {
  providerId: string;
  providerName: string;
  providerType: ExternalProviderType;
  baseUrl?: string;
  apiKey?: string | null;
  signal?: AbortSignal;
}

/**
 * Fetches live model catalogue from the provider's official model-listing endpoint.
 * Strictly follows pagination where supported and never fabricates models or capabilities.
 */
export async function discoverModelsFromProviderApi(
  input: DiscoverModelsInput,
  fetchImpl: FetchLike = fetch
): Promise<{
  models: DiscoveredModelRecord[];
  pagesFetched: number;
}> {
  const now = new Date().toISOString();
  const { providerId, providerName, providerType, baseUrl, apiKey, signal } = input;

  if (providerType !== 'local_llm' && !apiKey) {
    throw new ProviderApiError(
      classifyProviderError({
        providerName,
        isConfig: true,
        detail: `No API key configured for ${providerName}.`,
      })
    );
  }

  if (providerType === 'gemini') {
    const models: DiscoveredModelRecord[] = [];
    let pageToken: string | undefined = undefined;
    let pagesFetched = 0;

    do {
      pagesFetched += 1;
      const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
      url.searchParams.set('pageSize', '100');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      let res: Response;
      try {
        res = await fetchImpl(url.toString(), {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey!,
            'User-Agent': 'aistudio-build',
          },
          signal,
        });
      } catch (err) {
        throw new ProviderApiError(
          classifyProviderError({
            providerName,
            isTimeout: err instanceof Error && err.name === 'AbortError',
            isNetwork: true,
            detail: err instanceof Error ? err.message : undefined,
          })
        );
      }

      const data = (await res.json().catch(() => ({}))) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          description?: string;
          inputTokenLimit?: number;
          outputTokenLimit?: number;
          supportedGenerationMethods?: string[];
          supportedActions?: string[];
          thinking?: boolean;
        }>;
        nextPageToken?: string;
        error?: { message?: string };
      };

      if (!res.ok) {
        throw new ProviderApiError(
          classifyProviderError({
            httpStatus: res.status,
            providerName,
            detail: extractSafeErrorMessage(data),
          })
        );
      }

      for (const item of data.models ?? []) {
        const rawName = String(item.name ?? '').trim();
        if (!rawName) continue;
        const modelId = rawName.replace(/^models\//, '');
        const methods = item.supportedGenerationMethods ?? item.supportedActions ?? [];
        const { capabilities, inputModalities, outputModalities } = parseGeminiCapabilities(
          methods,
          item.thinking
        );
        const { lifecycle, deprecationNote } = inferLifecycleFromExplicitMetadata(item.description);
        const availabilityStatus: ModelAvailabilityStatus =
          lifecycle === 'retired'
            ? 'retired'
            : lifecycle === 'deprecated'
              ? 'deprecated'
              : 'discovered';

        models.push({
          id: `${providerId}::${modelId}`,
          providerId,
          providerName,
          providerType,
          modelId,
          displayName: item.displayName?.trim() || modelId,
          family: extractFamilyLabel(modelId),
          description: item.description?.trim() || undefined,
          lifecycle,
          availabilityStatus,
          capabilities,
          contextWindowTokens: typeof item.inputTokenLimit === 'number' ? item.inputTokenLimit : undefined,
          outputTokenLimit: typeof item.outputTokenLimit === 'number' ? item.outputTokenLimit : undefined,
          inputModalities,
          outputModalities,
          supportedMethods: methods,
          isNew: false,
          isAvailable: lifecycle !== 'retired',
          firstDiscoveredAt: now,
          lastDiscoveredAt: now,
          lastTestedAt: null,
          lastTestLatencyMs: null,
          lastTestError: null,
          deprecationNote,
        });
      }

      pageToken = data.nextPageToken || undefined;
    } while (pageToken && pagesFetched < 10);

    return { models, pagesFetched };
  }

  if (providerType === 'claude') {
    const base = (baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
    const models: DiscoveredModelRecord[] = [];
    let afterId: string | undefined = undefined;
    let pagesFetched = 0;

    do {
      pagesFetched += 1;
      const url = new URL(`${base}/models`);
      url.searchParams.set('limit', '100');
      if (afterId) url.searchParams.set('after_id', afterId);

      let res: Response;
      try {
        res = await fetchImpl(url.toString(), {
          method: 'GET',
          headers: {
            'x-api-key': apiKey!,
            'anthropic-version': '2023-06-01',
          },
          signal,
        });
      } catch (err) {
        throw new ProviderApiError(
          classifyProviderError({
            providerName,
            isTimeout: err instanceof Error && err.name === 'AbortError',
            isNetwork: true,
            detail: err instanceof Error ? err.message : undefined,
          })
        );
      }

      const data = (await res.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          display_name?: string;
          created_at?: string;
          type?: string;
          lifecycle_status?: string;
        }>;
        has_more?: boolean;
        last_id?: string;
        error?: { message?: string };
      };

      if (!res.ok) {
        throw new ProviderApiError(
          classifyProviderError({
            httpStatus: res.status,
            providerName,
            detail: extractSafeErrorMessage(data),
          })
        );
      }

      for (const item of data.data ?? []) {
        const modelId = String(item.id ?? '').trim();
        if (!modelId) continue;
        const { lifecycle, deprecationNote } = inferLifecycleFromExplicitMetadata(
          undefined,
          item.lifecycle_status
        );
        // Anthropic /v1/models returns id, display_name, created_at — do not invent unreturned capabilities
        const capabilities = createUnverifiedCapabilities();
        capabilities.textGeneration = 'supported';
        capabilities.streaming = 'supported';

        models.push({
          id: `${providerId}::${modelId}`,
          providerId,
          providerName,
          providerType,
          modelId,
          displayName: item.display_name?.trim() || modelId,
          family: extractFamilyLabel(modelId),
          description: item.created_at ? `Released ${item.created_at.slice(0, 10)}` : undefined,
          lifecycle,
          availabilityStatus:
            lifecycle === 'retired'
              ? 'retired'
              : lifecycle === 'deprecated'
                ? 'deprecated'
                : 'discovered',
          capabilities,
          inputModalities: ['text'],
          outputModalities: ['text'],
          isNew: false,
          isAvailable: lifecycle !== 'retired',
          firstDiscoveredAt: now,
          lastDiscoveredAt: now,
          lastTestedAt: null,
          lastTestLatencyMs: null,
          lastTestError: null,
          deprecationNote,
        });
      }

      afterId = data.has_more && data.last_id ? data.last_id : undefined;
    } while (afterId && pagesFetched < 10);

    return { models, pagesFetched };
  }

  if (providerType === 'local_llm') {
    const rawBase = (baseUrl || 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
    let origin = rawBase;
    try {
      origin = new URL(rawBase).origin;
    } catch {
      // keep rawBase
    }

    // Attempt native Ollama /api/tags first
    try {
      const tagsRes = await fetchImpl(`${origin}/api/tags`, {
        method: 'GET',
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
        signal,
      });
      if (tagsRes.ok) {
        const tagsData = (await tagsRes.json().catch(() => ({}))) as {
          models?: Array<{
            name?: string;
            model?: string;
            size?: number;
            details?: {
              family?: string;
              parameter_size?: string;
              quantization_level?: string;
            };
          }>;
        };
        if (Array.isArray(tagsData.models)) {
          const models: DiscoveredModelRecord[] = tagsData.models
            .map((m): DiscoveredModelRecord | null => {
              const modelId = String(m.name || m.model || '').trim();
              if (!modelId) return null;
              const caps = createUnverifiedCapabilities();
              const familyRaw = m.details?.family?.toLowerCase() ?? '';
              if (familyRaw.includes('bert') || familyRaw.includes('nomic-bert')) {
                caps.embeddings = 'supported';
                caps.textGeneration = 'unsupported';
              } else {
                caps.textGeneration = 'supported';
                caps.streaming = 'supported';
              }
              const detailParts = [
                m.details?.family,
                m.details?.parameter_size,
                m.details?.quantization_level,
                typeof m.size === 'number' ? `${(m.size / (1024 ** 3)).toFixed(1)} GB` : null,
              ].filter(Boolean);

              return {
                id: `${providerId}::${modelId}`,
                providerId,
                providerName,
                providerType,
                modelId,
                displayName: modelId,
                family: extractFamilyLabel(modelId, m.details?.family),
                description: detailParts.length > 0 ? `Local Ollama model · ${detailParts.join(' · ')}` : 'Local Ollama model',
                lifecycle: 'active',
                availabilityStatus: 'discovered',
                capabilities: caps,
                inputModalities: ['text'],
                outputModalities: caps.embeddings === 'supported' ? ['embedding_vector'] : ['text'],
                isNew: false,
                isAvailable: true,
                firstDiscoveredAt: now,
                lastDiscoveredAt: now,
                lastTestedAt: null,
                lastTestLatencyMs: null,
                lastTestError: null,
                deprecationNote: null,
              };
            })
            .filter((x): x is DiscoveredModelRecord => x !== null);

          return { models, pagesFetched: 1 };
        }
      }
    } catch {
      // Fall through to OpenAI-compatible /v1/models check below
    }
  }

  // OpenAI, OpenAI-compatible, Self-hosted, or Local LLM fallback via /models
  const base = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = base.endsWith('/models') ? base : `${base}/models`;
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const models: DiscoveredModelRecord[] = [];
  let afterCursor: string | undefined = undefined;
  let pagesFetched = 0;

  do {
    pagesFetched += 1;
    const url = new URL(endpoint);
    if (afterCursor) url.searchParams.set('after', afterCursor);

    let res: Response;
    try {
      res = await fetchImpl(url.toString(), {
        method: 'GET',
        headers,
        signal,
      });
    } catch (err) {
      throw new ProviderApiError(
        classifyProviderError({
          providerName,
          isTimeout: err instanceof Error && err.name === 'AbortError',
          isNetwork: true,
          detail: err instanceof Error ? err.message : undefined,
        })
      );
    }

    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id?: string;
        owned_by?: string;
        created?: number;
        context_length?: number;
        max_output_tokens?: number;
        deprecated?: boolean;
        status?: string;
        capabilities?: Partial<Record<keyof DiscoveredModelCapabilities, boolean>>;
      }>;
      models?: Array<{ id?: string; name?: string }>;
      has_more?: boolean;
      last_id?: string;
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new ProviderApiError(
        classifyProviderError({
          httpStatus: res.status,
          providerName,
          detail: extractSafeErrorMessage(data),
        })
      );
    }

    const rawItems = Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.models)
        ? data.models.map((m) => ({ id: m.id || m.name }))
        : [];

    for (const item of rawItems) {
      const modelId = String(item.id ?? '').trim();
      if (!modelId) continue;

      const capabilities = createUnverifiedCapabilities();
      // Only map explicit boolean capability fields if the API actually returned them
      if ('capabilities' in item && item.capabilities && typeof item.capabilities === 'object') {
        for (const [k, v] of Object.entries(item.capabilities)) {
          if (k in capabilities && typeof v === 'boolean') {
            capabilities[k as keyof DiscoveredModelCapabilities] = (v
              ? 'supported'
              : 'unsupported') as CapabilityVerification;
          }
        }
      }

      const explicitLifecycle =
        'deprecated' in item && item.deprecated
          ? 'deprecated'
          : 'status' in item && typeof item.status === 'string'
            ? item.status
            : undefined;
      const { lifecycle, deprecationNote } = inferLifecycleFromExplicitMetadata(
        undefined,
        explicitLifecycle
      );

      models.push({
        id: `${providerId}::${modelId}`,
        providerId,
        providerName,
        providerType,
        modelId,
        displayName: modelId,
        family: extractFamilyLabel(modelId),
        description:
          'owned_by' in item && item.owned_by ? `Owner: ${item.owned_by}` : undefined,
        lifecycle,
        availabilityStatus:
          lifecycle === 'retired'
            ? 'retired'
            : lifecycle === 'deprecated'
              ? 'deprecated'
              : 'discovered',
        capabilities,
        contextWindowTokens:
          'context_length' in item && typeof item.context_length === 'number'
            ? item.context_length
            : undefined,
        outputTokenLimit:
          'max_output_tokens' in item && typeof item.max_output_tokens === 'number'
            ? item.max_output_tokens
            : undefined,
        inputModalities: [],
        outputModalities: [],
        isNew: false,
        isAvailable: lifecycle !== 'retired',
        firstDiscoveredAt: now,
        lastDiscoveredAt: now,
        lastTestedAt: null,
        lastTestLatencyMs: null,
        lastTestError: null,
        deprecationNote,
      });
    }

    afterCursor = data.has_more && data.last_id ? data.last_id : undefined;
  } while (afterCursor && pagesFetched < 10);

  return { models, pagesFetched };
}

/**
 * Diffs newly discovered models against a prior snapshot for the same provider.
 * - Newly appearing models receive `isNew = true` (when a prior snapshot existed).
 * - Previously known models that disappeared are preserved with `isAvailable = false`,
 *   `lifecycle = 'unavailable'`, `availabilityStatus = 'unavailable'` so historical chats never break.
 * - Previously tested models retain their verified `lastTestedAt` and `availabilityStatus`.
 */
export function diffDiscoveredCatalogue(
  previousForProvider: DiscoveredModelRecord[],
  incoming: DiscoveredModelRecord[],
  nowIso: string = new Date().toISOString()
): {
  merged: DiscoveredModelRecord[];
  newModelIds: string[];
  removedModelIds: string[];
} {
  const prevById = new Map(previousForProvider.map((m) => [m.modelId, m]));
  const hasPreviousBaseline = previousForProvider.length > 0;
  const seenIncomingIds = new Set<string>();
  const newModelIds: string[] = [];
  const removedModelIds: string[] = [];
  const merged: DiscoveredModelRecord[] = [];

  for (const fresh of incoming) {
    seenIncomingIds.add(fresh.modelId);
    const prev = prevById.get(fresh.modelId);
    if (!prev) {
      const isNew = hasPreviousBaseline;
      if (isNew) newModelIds.push(fresh.modelId);
      merged.push({
        ...fresh,
        isNew,
        firstDiscoveredAt: nowIso,
        lastDiscoveredAt: nowIso,
      });
    } else {
      const preservedStatus: ModelAvailabilityStatus =
        fresh.lifecycle === 'retired'
          ? 'retired'
          : fresh.lifecycle === 'deprecated'
            ? 'deprecated'
            : prev.availabilityStatus === 'tested_ok' ||
                prev.availabilityStatus === 'accessible' ||
                prev.availabilityStatus === 'unsupported_operation' ||
                prev.availabilityStatus === 'permission_denied'
              ? prev.availabilityStatus
              : 'discovered';

      merged.push({
        ...fresh,
        isNew: false,
        firstDiscoveredAt: prev.firstDiscoveredAt,
        lastDiscoveredAt: nowIso,
        availabilityStatus: preservedStatus,
        lastTestedAt: prev.lastTestedAt ?? null,
        lastTestLatencyMs: prev.lastTestLatencyMs ?? null,
        lastTestError: prev.lastTestError ?? null,
      });
    }
  }

  // Preserve removed/disappeared models as unavailable so chat history never breaks
  for (const prev of previousForProvider) {
    if (!seenIncomingIds.has(prev.modelId)) {
      if (prev.isAvailable) {
        removedModelIds.push(prev.modelId);
      }
      merged.push({
        ...prev,
        isNew: false,
        isAvailable: false,
        lifecycle: prev.lifecycle === 'retired' ? 'retired' : 'unavailable',
        availabilityStatus: prev.lifecycle === 'retired' ? 'retired' : 'unavailable',
      });
    }
  }

  return { merged, newModelIds, removedModelIds };
}

export function buildDiscoveryErrorResult(
  input: Pick<DiscoverModelsInput, 'providerId' | 'providerName' | 'providerType'>,
  previousForProvider: DiscoveredModelRecord[],
  error: StructuredProviderError
): ProviderDiscoveryResult {
  return {
    providerId: input.providerId,
    providerName: input.providerName,
    providerType: input.providerType,
    fetchedAt: new Date().toISOString(),
    models: previousForProvider,
    newModelIds: [],
    removedModelIds: [],
    pagesFetched: 0,
    error,
  };
}
