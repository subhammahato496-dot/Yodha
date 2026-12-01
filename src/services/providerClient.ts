import type {
  DiscoveredModelRecord,
  ExternalProviderRecord,
  ExternalProviderType,
  ProviderDiscoveryResult,
  StructuredProviderError,
} from '../types/qie';

export class ProviderClientError extends Error {
  structured?: StructuredProviderError;

  constructor(message: string, structured?: StructuredProviderError) {
    super(message);
    this.name = 'ProviderClientError';
    this.structured = structured;
  }
}

export interface ProviderChatPayload {
  providerId: string;
  model?: string;
  systemPrompt?: string;
  messages: {
    role: 'user' | 'assistant';
    content: string;
    images?: { mimeType: string; base64Data: string }[];
  }[];
}

export interface ProviderChatResult {
  text: string;
  providerId: string;
  providerLabel: string;
  modelUsed: string;
  latencyMs: number;
}

export async function fetchExternalProviders(): Promise<ExternalProviderRecord[]> {
  const res = await fetch('/api/providers');
  if (!res.ok) {
    throw new Error('Could not load AI provider status from backend server.');
  }
  const data = (await res.json()) as { providers?: ExternalProviderRecord[] };
  return data.providers ?? [];
}

export async function fetchModelCatalogue(): Promise<{
  models: DiscoveredModelRecord[];
  lastRefreshedByProvider: Record<string, string | null>;
  providers: ExternalProviderRecord[];
}> {
  const res = await fetch('/api/models/catalogue');
  if (!res.ok) {
    throw new Error('Could not load discovered model catalogue.');
  }
  const data = (await res.json()) as {
    models?: DiscoveredModelRecord[];
    lastRefreshedByProvider?: Record<string, string | null>;
    providers?: ExternalProviderRecord[];
  };
  return {
    models: data.models ?? [],
    lastRefreshedByProvider: data.lastRefreshedByProvider ?? {},
    providers: data.providers ?? [],
  };
}

export async function discoverProviderModelsApi(providerId?: string): Promise<{
  result?: ProviderDiscoveryResult;
  results?: ProviderDiscoveryResult[];
  providers: ExternalProviderRecord[];
  models: DiscoveredModelRecord[];
  lastRefreshedByProvider?: Record<string, string | null>;
}> {
  const res = await fetch('/api/models/discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(providerId ? { providerId } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    result?: ProviderDiscoveryResult;
    results?: ProviderDiscoveryResult[];
    providers?: ExternalProviderRecord[];
    models?: DiscoveredModelRecord[];
    allModels?: DiscoveredModelRecord[];
    lastRefreshedByProvider?: Record<string, string | null>;
    error?: string;
    structuredError?: StructuredProviderError;
  };
  if (!res.ok) {
    throw new ProviderClientError(data.error || 'Model discovery failed.', data.structuredError);
  }
  return {
    result: data.result,
    results: data.results,
    providers: data.providers ?? [],
    models: data.models ?? data.allModels ?? [],
    lastRefreshedByProvider: data.lastRefreshedByProvider,
  };
}

export async function testSingleModelApi(
  providerId: string,
  modelId: string
): Promise<{
  ok: boolean;
  model: DiscoveredModelRecord;
  replyPreview?: string;
  error?: StructuredProviderError;
}> {
  const res = await fetch('/api/models/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId, modelId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    model?: DiscoveredModelRecord;
    replyPreview?: string;
    error?: StructuredProviderError;
  };
  if (!res.ok || !data.model) {
    throw new Error('Could not test model availability.');
  }
  return {
    ok: Boolean(data.ok),
    model: data.model,
    replyPreview: data.replyPreview,
    error: data.error,
  };
}

export async function saveExternalProviderConfig(input: {
  id?: string;
  name?: string;
  providerType?: ExternalProviderType;
  baseUrl?: string;
  defaultModel?: string;
  availableModels?: string[];
  enabled?: boolean;
  apiKey?: string;
  removeApiKey?: boolean;
}): Promise<{ provider: ExternalProviderRecord; providers: ExternalProviderRecord[] }> {
  const res = await fetch('/api/providers/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    provider?: ExternalProviderRecord;
    providers?: ExternalProviderRecord[];
    error?: string;
  };
  if (!res.ok || !data.provider) {
    throw new Error(data.error || 'Failed to save provider configuration.');
  }
  return { provider: data.provider, providers: data.providers ?? [] };
}

export async function deleteExternalProvider(
  id: string
): Promise<{ deleted: boolean; providers: ExternalProviderRecord[] }> {
  const res = await fetch(`/api/providers/config/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = (await res.json().catch(() => ({}))) as {
    deleted?: boolean;
    providers?: ExternalProviderRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete provider.');
  }
  return { deleted: Boolean(data.deleted), providers: data.providers ?? [] };
}

export async function testExternalProviderConnection(providerId: string): Promise<{
  ok: boolean;
  provider: ExternalProviderRecord;
  discovery?: ProviderDiscoveryResult;
  replyPreview?: string;
  error?: string;
  structuredError?: StructuredProviderError;
}> {
  const res = await fetch('/api/providers/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    provider?: ExternalProviderRecord;
    discovery?: ProviderDiscoveryResult;
    replyPreview?: string;
    error?: string;
    structuredError?: StructuredProviderError;
  };
  if (!res.ok || !data.provider) {
    throw new ProviderClientError(data.error || 'Live connection probe failed.', data.structuredError);
  }
  return {
    ok: Boolean(data.ok),
    provider: data.provider,
    discovery: data.discovery,
    replyPreview: data.replyPreview,
    error: data.error,
    structuredError: data.structuredError,
  };
}

/**
 * Streams an external AI provider chat response over SSE with AbortController support
 * and clean StructuredProviderError classification (no raw JSON leaked).
 */
export async function streamExternalProviderChat(
  payload: ProviderChatPayload,
  callbacks: {
    onChunk: (delta: string) => void;
    signal?: AbortSignal;
  }
): Promise<ProviderChatResult> {
  const res = await fetch('/api/providers/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: callbacks.signal,
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as {
      error?: string;
      structuredError?: StructuredProviderError;
    };
    throw new ProviderClientError(
      err.structuredError?.message || err.error || `Provider returned HTTP ${res.status}.`,
      err.structuredError
    );
  }

  if (!res.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: ProviderChatResult | null = null;
  let accumulated = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const evt of events) {
      const line = evt
        .split('\n')
        .find((l) => l.startsWith('data:'));
      if (!line) continue;
      const raw = line.slice(5).trim();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as
        | { type: 'chunk'; delta: string }
        | { type: 'done'; result: ProviderChatResult }
        | { type: 'error'; error: string; structuredError?: StructuredProviderError };
      if (parsed.type === 'chunk') {
        accumulated += parsed.delta;
        callbacks.onChunk(parsed.delta);
      } else if (parsed.type === 'error') {
        throw new ProviderClientError(
          parsed.structuredError?.message || parsed.error,
          parsed.structuredError
        );
      } else if (parsed.type === 'done') {
        finalResult = parsed.result;
      }
    }
  }

  if (finalResult) return finalResult;
  return {
    text: accumulated.trim(),
    providerId: payload.providerId,
    providerLabel: payload.providerId,
    modelUsed: payload.model || 'default',
    latencyMs: 0,
  };
}

