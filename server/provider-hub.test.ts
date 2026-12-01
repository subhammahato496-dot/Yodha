import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteProviderConfig,
  listPublicProviders,
  upsertProviderConfig,
  validateProviderBaseUrl,
} from './provider-hub';

test('validateProviderBaseUrl blocks cloud metadata and private SSRF hosts for remote providers', () => {
  const metadata = validateProviderBaseUrl('http://169.254.169.254/latest/meta-data', 'openai_compatible');
  assert.equal(metadata.ok, false);

  const privateIp = validateProviderBaseUrl('http://10.0.0.15:8080/v1', 'openai_compatible');
  assert.equal(privateIp.ok, false);

  const localhostRemote = validateProviderBaseUrl('http://127.0.0.1:11434', 'openai_compatible');
  assert.equal(localhostRemote.ok, false);

  const validPublic = validateProviderBaseUrl('https://api.openai.com/v1', 'openai_compatible');
  assert.equal(validPublic.ok, true);
});

test('validateProviderBaseUrl allows loopback for local_llm while still blocking AWS/GCP metadata IP', () => {
  const ollama = validateProviderBaseUrl('http://127.0.0.1:11434', 'local_llm');
  assert.equal(ollama.ok, true);

  const metadata = validateProviderBaseUrl('http://169.254.169.254', 'local_llm');
  assert.equal(metadata.ok, false);
});

test('upsertProviderConfig masks API keys and never returns plaintext secret to client', () => {
  const rawSecret = 'sk-test-super-secret-value-99887766';
  const saved = upsertProviderConfig({
    name: 'Test Custom API',
    providerType: 'openai_compatible',
    baseUrl: 'https://api.example.com/v1',
    defaultModel: 'test-model-1',
    apiKey: rawSecret,
    enabled: true,
  });

  assert.equal(saved.hasApiKey, true);
  assert.equal(saved.keySource, 'session_vault');
  assert.ok(saved.maskedKeyPreview && !saved.maskedKeyPreview.includes(rawSecret));
  assert.equal(saved.connectionStatus, 'untested');

  const listed = listPublicProviders();
  const serialized = JSON.stringify(listed);
  assert.equal(serialized.includes(rawSecret), false);

  // Clean up test provider
  assert.equal(deleteProviderConfig(saved.id).deleted, true);
});
