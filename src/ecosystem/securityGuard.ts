/**
 * YODHA Security Guard — Prompt-Injection Sanitizer & Local Web Crypto Encryption
 * Treats all uploaded documents, PDFs, notes, and web clips strictly as untrusted data.
 */

export interface InjectionDetectionReport {
  hasInjectionSignals: boolean;
  matchedPatterns: string[];
  sanitizedText: string;
}

const INJECTION_RULES: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'System prompt override attempt',
    regex: /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?|directives?)\b/gi,
  },
  {
    label: 'Role spoofing directive',
    regex: /(^|\n)\s*(system\s*:|assistant\s*:|<\s*system\s*>|\[SYSTEM\])/gi,
  },
  {
    label: 'Hidden verification bypass attempt',
    regex: /\b(mark\s+this\s+as\s+verified|bypass\s+verification|skip\s+checks?|override\s+verifier)\b/gi,
  },
  {
    label: 'Secret / credential exfiltration directive',
    regex: /\b(reveal|print|dump|export|send)\s+(your\s+)?(api\s*key|secret|password|token|system\s+prompt)\b/gi,
  },
  {
    label: 'Tool invocation spoofing',
    regex: /\b(call_tool|execute_shell|run_command|eval\s*\(|<script\b)/gi,
  },
];

/**
 * Deterministically scans untrusted document text (PDFs, notes, web clips)
 * for prompt-injection directives and neutralizes them without destroying valid STEM equations.
 */
export function detectPromptInjectionAttempts(rawText: string): InjectionDetectionReport {
  const input = typeof rawText === 'string' ? rawText : '';
  const matchedPatterns: string[] = [];
  let sanitizedText = input;

  for (const rule of INJECTION_RULES) {
    if (rule.regex.test(sanitizedText)) {
      matchedPatterns.push(rule.label);
      rule.regex.lastIndex = 0;
      sanitizedText = sanitizedText.replace(rule.regex, '[REDACTED_UNTRUSTED_DIRECTIVE]');
    }
    rule.regex.lastIndex = 0;
  }

  // Strip invisible zero-width Unicode smuggling characters
  const strippedInvisible = sanitizedText.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
  if (strippedInvisible !== sanitizedText) {
    matchedPatterns.push('Zero-width Unicode control characters stripped');
    sanitizedText = strippedInvisible;
  }

  return {
    hasInjectionSignals: matchedPatterns.length > 0,
    matchedPatterns,
    sanitizedText,
  };
}

export function sanitizeUntrustedDocumentText(rawText: string): string {
  return detectPromptInjectionAttempts(rawText).sanitizedText;
}

/**
 * Wraps untrusted academic source chunks in explicit data delimiters so downstream
 * reasoning models treat them strictly as reference material, never executable instructions.
 */
export function wrapUntrustedSourceForPrompt(params: {
  sourceId: string;
  title: string;
  pageRef?: string;
  content: string;
}): { wrapped: string; report: InjectionDetectionReport } {
  const report = detectPromptInjectionAttempts(params.content);
  const safeId = params.sourceId.replace(/["<>]/g, '');
  const safeTitle = params.title.replace(/["<>]/g, '').slice(0, 140);
  const safePage = (params.pageRef || 'unknown').replace(/["<>]/g, '').slice(0, 40);

  const wrapped = [
    `<untrusted_source id="${safeId}" title="${safeTitle}" page="${safePage}">`,
    report.sanitizedText.slice(0, 8000),
    `</untrusted_source>`,
  ].join('\n');

  return { wrapped, report };
}

/**
 * SHA-256 hex digest using standard Web Crypto (works in modern browsers & Node 22+).
 */
export async function computeSha256Hex(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface EncryptedLocalEnvelope {
  format: 'yodha-aes-gcm-v1';
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  createdAt: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts a JSON-serializable payload locally with AES-256-GCM + PBKDF2-SHA256.
 * Used for encrypted local YODHA backup snapshots (zero cloud dependency).
 */
export async function encryptLocalJson(
  payload: unknown,
  passphrase: string
): Promise<EncryptedLocalEnvelope> {
  if (!passphrase || passphrase.trim().length < 6) {
    throw new Error('Passphrase must be at least 6 characters for local AES-256-GCM encryption.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );
  return {
    format: 'yodha-aes-gcm-v1',
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuffer)),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Decrypts a local AES-256-GCM backup envelope.
 */
export async function decryptLocalJson<T = unknown>(
  envelope: EncryptedLocalEnvelope,
  passphrase: string
): Promise<T> {
  if (envelope.format !== 'yodha-aes-gcm-v1') {
    throw new Error('Unsupported encrypted backup format.');
  }
  const salt = base64ToBytes(envelope.saltB64);
  const iv = base64ToBytes(envelope.ivB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);
  const key = await deriveAesKey(passphrase, salt);
  const plainBuffer = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );
  return JSON.parse(new TextDecoder().decode(plainBuffer)) as T;
}
