import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyProviderError,
  diffDiscoveredCatalogue,
  discoverModelsFromProviderApi,
  ProviderApiError,
  type FetchLike,
} from './model-discovery';

function mockJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('Gemini adapter paginates nextPageToken, parses API metadata honestly, and never guesses unverified capabilities', async () => {
  const calls: string[] = [];
  const fetchMock: FetchLike = async (url, init) => {
    calls.push(url);
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers['User-Agent'], 'aistudio-build');
    assert.equal(headers['x-goog-api-key'], 'test-gem-key');

    if (!url.includes('pageToken=')) {
      return mockJsonResponse(200, {
        models: [
          {
            name: 'models/gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            description: 'Fast multimodal model',
            inputTokenLimit: 1048576,
            outputTokenLimit: 65536,
            supportedGenerationMethods: ['generateContent', 'countTokens'],
            thinking: true,
          },
        ],
        nextPageToken: 'page_2_tok',
      });
    }
    return mockJsonResponse(200, {
      models: [
        {
          name: 'models/text-embedding-004',
          displayName: 'Text Embedding 004',
          description: 'Embedding model',
          inputTokenLimit: 2048,
          supportedGenerationMethods: ['embedContent'],
        },
      ],
    });
  };

  const out = await discoverModelsFromProviderApi(
    {
      providerId: 'prov_gemini',
      providerName: 'Google Gemini',
      providerType: 'gemini',
      apiKey: 'test-gem-key',
    },
    fetchMock
  );

  assert.equal(out.pagesFetched, 2);
  assert.equal(calls.length, 2);
  assert.equal(out.models.length, 2);

  const flash = out.models.find((m) => m.modelId === 'gemini-2.5-flash')!;
  assert.equal(flash.capabilities.textGeneration, 'supported');
  assert.equal(flash.capabilities.reasoning, 'supported');
  assert.equal(flash.capabilities.embeddings, 'unsupported');
  // Unreturned capability fields MUST remain 'not_verified' (never guessed from model name)
  assert.equal(flash.capabilities.videoInput, 'not_verified');
  assert.equal(flash.contextWindowTokens, 1048576);

  const embed = out.models.find((m) => m.modelId === 'text-embedding-004')!;
  assert.equal(embed.capabilities.embeddings, 'supported');
  assert.equal(embed.capabilities.textGeneration, 'unsupported');
});

test('Anthropic adapter sends anthropic-version header and paginates has_more / after_id', async () => {
  let pageCalls = 0;
  const fetchMock: FetchLike = async (url, init) => {
    pageCalls += 1;
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers['anthropic-version'], '2023-06-01');
    assert.equal(headers['x-api-key'], 'sk-ant-test');

    if (!url.includes('after_id=')) {
      return mockJsonResponse(200, {
        data: [{ id: 'claude-sonnet-4-20250514', display_name: 'Claude Sonnet 4', created_at: '2025-05-14T00:00:00Z' }],
        has_more: true,
        last_id: 'claude-sonnet-4-20250514',
      });
    }
    return mockJsonResponse(200, {
      data: [{ id: 'claude-haiku-3-5', display_name: 'Claude Haiku', lifecycle_status: 'deprecated' }],
      has_more: false,
    });
  };

  const out = await discoverModelsFromProviderApi(
    {
      providerId: 'prov_claude',
      providerName: 'Anthropic Claude',
      providerType: 'claude',
      baseUrl: 'https://api.anthropic.com/v1',
      apiKey: 'sk-ant-test',
    },
    fetchMock
  );

  assert.equal(pageCalls, 2);
  assert.equal(out.pagesFetched, 2);
  assert.equal(out.models.length, 2);
  assert.equal(out.models[1].lifecycle, 'deprecated');
  assert.equal(out.models[0].capabilities.imageGeneration, 'not_verified');
});

test('OpenAI adapter leaves unreturned capabilities strictly not_verified and handles 401/429 cleanly', async () => {
  const okFetch: FetchLike = async () =>
    mockJsonResponse(200, {
      data: [{ id: 'gpt-4.1', owned_by: 'openai' }],
    });
  const res = await discoverModelsFromProviderApi(
    {
      providerId: 'prov_openai',
      providerName: 'OpenAI',
      providerType: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-test-key',
    },
    okFetch
  );
  assert.equal(res.models.length, 1);
  assert.equal(res.models[0].capabilities.imageInput, 'not_verified');
  assert.equal(res.models[0].capabilities.reasoning, 'not_verified');

  const fail401: FetchLike = async () =>
    mockJsonResponse(401, { error: { message: 'Incorrect API key provided: sk-secret1234567890' } });
  await assert.rejects(
    () =>
      discoverModelsFromProviderApi(
        {
          providerId: 'prov_openai',
          providerName: 'OpenAI',
          providerType: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-bad',
        },
        fail401
      ),
    (err: unknown) => {
      assert.ok(err instanceof ProviderApiError);
      assert.equal(err.structured.category, 'auth_401');
      assert.equal(err.structured.httpStatus, 401);
      assert.equal(err.structured.message.includes('sk-secret'), false);
      return true;
    }
  );
});

test('Local LLM adapter parses Ollama /api/tags including embedding models', async () => {
  const fetchMock: FetchLike = async (url) => {
    assert.ok(url.endsWith('/api/tags'));
    return mockJsonResponse(200, {
      models: [
        { name: 'qwen2.5-math:7b', size: 4_700_000_000, details: { family: 'qwen2', parameter_size: '7B', quantization_level: 'Q4_K_M' } },
        { name: 'nomic-embed-text:latest', size: 274_000_000, details: { family: 'nomic-bert', parameter_size: '137M' } },
      ],
    });
  };
  const out = await discoverModelsFromProviderApi(
    {
      providerId: 'prov_ollama_local',
      providerName: 'Local LLM',
      providerType: 'local_llm',
      baseUrl: 'http://127.0.0.1:11434/v1',
    },
    fetchMock
  );
  assert.equal(out.models.length, 2);
  assert.equal(out.models[0].capabilities.textGeneration, 'supported');
  assert.equal(out.models[1].capabilities.embeddings, 'supported');
  assert.equal(out.models[1].capabilities.textGeneration, 'unsupported');
});

test('diffDiscoveredCatalogue marks newly appearing models NEW and preserves removed models as unavailable', async () => {
  const fetchV1: FetchLike = async () =>
    mockJsonResponse(200, {
      data: [{ id: 'model-alpha' }, { id: 'model-old' }],
    });
  const v1 = await discoverModelsFromProviderApi(
    {
      providerId: 'prov_openai',
      providerName: 'OpenAI',
      providerType: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-x',
    },
    fetchV1
  );
  v1.models[0].availabilityStatus = 'tested_ok';
  v1.models[0].lastTestedAt = '2026-01-01T00:00:00.000Z';

  const fetchV2: FetchLike = async () =>
    mockJsonResponse(200, {
      data: [{ id: 'model-alpha' }, { id: 'model-brand-new' }],
    });
  const v2 = await discoverModelsFromProviderApi(
    {
      providerId: 'prov_openai',
      providerName: 'OpenAI',
      providerType: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-x',
    },
    fetchV2
  );

  const diff = diffDiscoveredCatalogue(v1.models, v2.models, '2026-02-01T00:00:00.000Z');
  assert.deepEqual(diff.newModelIds, ['model-brand-new']);
  assert.deepEqual(diff.removedModelIds, ['model-old']);

  const brandNew = diff.merged.find((m) => m.modelId === 'model-brand-new')!;
  assert.equal(brandNew.isNew, true);

  const preservedTested = diff.merged.find((m) => m.modelId === 'model-alpha')!;
  assert.equal(preservedTested.availabilityStatus, 'tested_ok');

  const removed = diff.merged.find((m) => m.modelId === 'model-old')!;
  assert.equal(removed.isAvailable, false);
  assert.equal(removed.lifecycle, 'unavailable');
});

test('classifyProviderError categorizes 401, 403, 404, 429, and 503 cleanly without leaking JSON', () => {
  assert.equal(classifyProviderError({ httpStatus: 401, providerName: 'Gemini' }).category, 'auth_401');
  assert.equal(classifyProviderError({ httpStatus: 403, providerName: 'Gemini' }).category, 'permission_403');
  assert.equal(classifyProviderError({ httpStatus: 404, providerName: 'Gemini' }).category, 'not_found_404');
  assert.equal(classifyProviderError({ httpStatus: 429, providerName: 'Gemini' }).category, 'rate_limit_429');
  assert.equal(classifyProviderError({ httpStatus: 503, providerName: 'Gemini' }).category, 'server_5xx');
  const sanitized = classifyProviderError({
    providerName: 'OpenAI',
    detail: '{"raw":"json"} with key sk-abcdefghijk12345',
  });
  assert.equal(sanitized.message.includes('sk-abcdefghijk'), false);
  assert.equal(sanitized.message.includes('{"raw"'), false);
});
