import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isModelSelectableForNewRequests,
  LOCAL_PROVIDER_ID,
  resolveRoutedModel,
} from './modelRouter';
import type {
  DiscoveredModelRecord,
  ExternalProviderRecord,
  ModelRouterConfigRecord,
} from '../types/qie';

function makeModel(overrides: Partial<DiscoveredModelRecord>): DiscoveredModelRecord {
  const providerId = overrides.providerId ?? 'prov_gemini';
  const modelId = overrides.modelId ?? 'gemini-2.5-flash';
  return {
    id: `${providerId}::${modelId}`,
    providerId,
    providerName: overrides.providerName ?? 'Google Gemini',
    providerType: overrides.providerType ?? 'gemini',
    modelId,
    displayName: overrides.displayName ?? modelId,
    family: 'gemini-2.5',
    lifecycle: 'active',
    availabilityStatus: 'discovered',
    capabilities: {
      textGeneration: 'supported',
      reasoning: 'supported',
      imageInput: 'not_verified',
      imageGeneration: 'not_verified',
      videoInput: 'not_verified',
      audioInput: 'not_verified',
      audioGeneration: 'not_verified',
      documentProcessing: 'not_verified',
      toolCalling: 'not_verified',
      structuredOutput: 'not_verified',
      embeddings: 'unsupported',
      streaming: 'supported',
    },
    inputModalities: ['text'],
    outputModalities: ['text'],
    isNew: false,
    isAvailable: true,
    firstDiscoveredAt: '2026-01-01T00:00:00.000Z',
    lastDiscoveredAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const PROVIDERS: ExternalProviderRecord[] = [
  {
    id: 'prov_gemini',
    name: 'Google Gemini',
    providerType: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    availableModels: ['gemini-2.5-flash'],
    enabled: true,
    hasApiKey: true,
    maskedKeyPreview: 'AIza••••1234',
    keySource: 'env',
    connectionStatus: 'connected',
    lastConnectedAt: '2026-01-01T00:00:00.000Z',
    lastTestedAt: '2026-01-01T00:00:00.000Z',
    lastLatencyMs: 210,
    lastError: null,
    supportsStreaming: true,
    supportsVision: true,
    requiresApiKey: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const BASE_CONFIG: ModelRouterConfigRecord = {
  id: 'default_model_router',
  mode: 'auto',
  preferredProviderId: 'prov_gemini',
  fallbackProviderId: LOCAL_PROVIDER_ID,
  allowFallbackWithDisclosure: true,
  periodicRefreshEnabled: false,
  periodicRefreshMinutes: 30,
  favoriteModelKeys: [],
  defaultModelKey: null,
  taskOverrides: {},
  updatedAt: '2026-01-01T00:00:00.000Z',
};

test('isModelSelectableForNewRequests blocks retired, unavailable, and embedding-only models', () => {
  assert.equal(isModelSelectableForNewRequests(makeModel({ lifecycle: 'retired' })), false);
  assert.equal(isModelSelectableForNewRequests(makeModel({ isAvailable: false })), false);
  assert.equal(
    isModelSelectableForNewRequests(
      makeModel({
        capabilities: {
          ...makeModel({}).capabilities,
          textGeneration: 'unsupported',
          embeddings: 'supported',
        },
      })
    ),
    false
  );
  assert.equal(isModelSelectableForNewRequests(makeModel({ lifecycle: 'active' })), true);
});

test('resolveRoutedModel never switches silently — discloses fallback explicitly when model is retired', () => {
  const retired = makeModel({ modelId: 'retired-model-x', lifecycle: 'retired', isAvailable: false });
  const active = makeModel({ modelId: 'gemini-2.5-flash', availabilityStatus: 'tested_ok' });

  const resolved = resolveRoutedModel({
    task: 'difficult_jee',
    config: { ...BASE_CONFIG, mode: 'manual' },
    catalogue: [retired, active],
    providers: PROVIDERS,
    manualProviderId: 'prov_gemini',
    manualModelId: 'retired-model-x',
  });

  assert.equal(resolved.fallbackUsed, true);
  assert.ok(resolved.fallbackNotice && resolved.fallbackNotice.includes('retired'));
  assert.equal(resolved.providerId, LOCAL_PROVIDER_ID);
  assert.ok(resolved.suggestedAlternatives.some((a) => a.modelId === 'gemini-2.5-flash'));
});

test('resolveRoutedModel respects task-specific overrides in auto mode', () => {
  const resolved = resolveRoutedModel({
    task: 'physics_solving',
    config: {
      ...BASE_CONFIG,
      mode: 'auto',
      taskOverrides: { physics_solving: { providerId: LOCAL_PROVIDER_ID } },
    },
    catalogue: [makeModel({})],
    providers: PROVIDERS,
  });

  assert.equal(resolved.providerId, LOCAL_PROVIDER_ID);
  assert.equal(resolved.fallbackUsed, false);
});
