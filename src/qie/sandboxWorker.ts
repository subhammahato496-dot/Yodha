import type { AIToolDefinition } from '../types/qie';
import { executeSandboxedTool } from './qieOrchestrator';

export interface SandboxExecutionOutput {
  ok: boolean;
  output: unknown;
  logs: string[];
  durationMs: number;
  runtime: 'web_worker_isolated' | 'strict_function_sandbox' | 'not_executable_in_browser';
  error?: string;
}

const FORBIDDEN_PATTERNS =
  /\b(window|document|fetch|XMLHttpRequest|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|importScripts|eval|Function|postMessage|self|globalThis|constructor|__proto__|prototype|Reflect|Proxy|process|require|child_process)\b|\[\s*['"`](?:constructor|__proto__|fetch|eval|Function|importScripts)['"`]\s*\]/;

/**
 * Strips basic TypeScript type annotations so lightweight TS solver scripts can execute
 * cleanly inside the isolated JS Web Worker sandbox without bundling a full compiler.
 */
export function stripLightweightTypeScript(code: string): string {
  return code
    .replace(/\binterface\s+[A-Za-z0-9_]+\s*\{[^}]*\}/g, '')
    .replace(/\btype\s+[A-Za-z0-9_]+\s*=\s*[^;]+;/g, '')
    .replace(/(\b(?:const|let|var)\s+[A-Za-z0-9_]+)\s*:\s*[A-Za-z0-9_<>\[\]|&\s]+(?==)/g, '$1 ')
    .replace(/([A-Za-z0-9_]+)\s*\??:\s*(?:number|string|boolean|any|unknown|void|object|Record<[^>]+>|Array<[^>]+>|[A-Za-z0-9_]+\[\])/g, '$1')
    .replace(/\)\s*:\s*(?:number|string|boolean|any|unknown|void|object|Record<[^>]+>|Array<[^>]+>|[A-Za-z0-9_]+\[\])\s*\{/g, ') {');
}

/**
 * Basic code formatter (normalizes indentation and trims trailing spaces).
 */
export function formatStudioCode(code: string, language: 'javascript' | 'typescript' | 'python' | 'json' | 'markdown'): string {
  if (language === 'json') {
    try {
      return JSON.stringify(JSON.parse(code), null, 2);
    } catch {
      return code;
    }
  }
  if (language === 'python' || language === 'markdown') {
    return code
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.replace(/\s+$/, ''))
      .join('\n')
      .trim() + '\n';
  }
  // Lightweight brace-based indentation for JS/TS
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let indent = 0;
  const formatted: string[] = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      formatted.push('');
      continue;
    }
    if (/^[}\])]/.test(trimmed)) {
      indent = Math.max(0, indent - 1);
    }
    formatted.push(`${'  '.repeat(indent)}${trimmed}`);
    const opens = (trimmed.match(/\{/g) ?? []).length;
    const closes = (trimmed.match(/\}/g) ?? []).length;
    if (opens > closes) {
      indent += opens - closes;
    } else if (closes > opens && !/^[}\])]/.test(trimmed)) {
      indent = Math.max(0, indent - (closes - opens));
    }
  }
  return formatted.join('\n').trim() + '\n';
}

/**
 * Executes JavaScript / lightweight TypeScript inside an isolated Blob Web Worker
 * with scrubbed privileged globals and a strict hard timeout (default 1500ms) so
 * infinite loops or hostile plugins cannot freeze or escape YODHA.
 */
export async function executeInIsolatedWorker(
  code: string,
  inputPayload: unknown,
  language: 'javascript' | 'typescript' | 'python' | 'json' | 'markdown' = 'javascript',
  timeoutMs = 1500
): Promise<SandboxExecutionOutput> {
  const start = performance.now();

  if (language === 'python') {
    return {
      ok: false,
      output: null,
      logs: [],
      durationMs: 0,
      runtime: 'not_executable_in_browser',
      error:
        'Python modules are saved, versioned, and exportable in AI Studio, but Python execution requires your local Personal Server Python worker (no fake browser Python runner). Switch language to JavaScript/TypeScript to execute inside the offline Web Worker sandbox.',
    };
  }

  if (language === 'json' || language === 'markdown') {
    try {
      const parsed = language === 'json' ? JSON.parse(code) : { markdown_length: code.length };
      return {
        ok: true,
        output: parsed,
        logs: [`Validated ${language.toUpperCase()} document successfully.`],
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        runtime: 'strict_function_sandbox',
      };
    } catch (err) {
      return {
        ok: false,
        output: null,
        logs: [],
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        runtime: 'strict_function_sandbox',
        error: err instanceof Error ? err.message : 'Invalid JSON',
      };
    }
  }

  const executableCode = language === 'typescript' ? stripLightweightTypeScript(code) : code;

  if (FORBIDDEN_PATTERNS.test(executableCode)) {
    return {
      ok: false,
      output: null,
      logs: [],
      durationMs: Math.round((performance.now() - start) * 100) / 100,
      runtime: typeof Worker !== 'undefined' ? 'web_worker_isolated' : 'strict_function_sandbox',
      error:
        'Security sandbox blocked privileged DOM/network/storage/prototype/eval access. Use pure logic with `input`, `math`, and `console`.',
    };
  }

  // Node.js / SSR fallback (used by node:test unit tests)
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    const sync = executeSandboxedTool(executableCode, inputPayload);
    return { ...sync, runtime: 'strict_function_sandbox' };
  }

  return new Promise<SandboxExecutionOutput>((resolve) => {
    const workerSource = `
      // Scrub privileged worker APIs before any user/plugin code executes
      const _post = self.postMessage.bind(self);
      for (const prop of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel']) {
        try { Object.defineProperty(self, prop, { value: undefined, configurable: false, writable: false }); } catch (_) {}
      }
      self.onmessage = function(evt) {
        const { code, input } = evt.data;
        const logs = [];
        const safeConsole = Object.freeze({
          log: (...args) => logs.push(args.map((a) => typeof a === 'string' ? a : JSON.stringify(a)).join(' ')),
          warn: (...args) => logs.push('[warn] ' + args.map(String).join(' ')),
          error: (...args) => logs.push('[error] ' + args.map(String).join(' ')),
        });
        const safeMath = Object.freeze({
          PI: Math.PI,
          E: Math.E,
          sqrt: Math.sqrt,
          sin: Math.sin,
          cos: Math.cos,
          tan: Math.tan,
          asin: Math.asin,
          acos: Math.acos,
          atan: Math.atan,
          log: Math.log,
          log10: Math.log10,
          exp: Math.exp,
          abs: Math.abs,
          pow: Math.pow,
          min: Math.min,
          max: Math.max,
          round: (n, d = 6) => {
            const p = Math.pow(10, d);
            return Math.round(Number(n) * p) / p;
          },
        });
        try {
          const fn = new Function('input', 'math', 'console', '"use strict";\\n' + code);
          const output = fn(input, safeMath, safeConsole);
          _post({ ok: true, output, logs });
        } catch (err) {
          _post({ ok: false, output: null, logs, error: err && err.message ? err.message : String(err) });
        }
      };
    `;

    let worker: Worker | null = null;
    let url = '';
    let settled = false;

    const cleanup = () => {
      if (worker) {
        worker.terminate();
        worker = null;
      }
      if (url) {
        URL.revokeObjectURL(url);
        url = '';
      }
    };

    try {
      const blob = new Blob([workerSource], { type: 'application/javascript' });
      url = URL.createObjectURL(blob);
      worker = new Worker(url);

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          ok: false,
          output: null,
          logs: [],
          durationMs: timeoutMs,
          runtime: 'web_worker_isolated',
          error: `Execution timed out after ${timeoutMs} ms and Web Worker was terminated safely (infinite loop protection).`,
        });
      }, timeoutMs);

      worker.onmessage = (e) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve({
          ok: Boolean(e.data?.ok),
          output: e.data?.output ?? null,
          logs: Array.isArray(e.data?.logs) ? e.data.logs : [],
          durationMs: Math.round((performance.now() - start) * 100) / 100,
          runtime: 'web_worker_isolated',
          error: e.data?.error,
        });
      };

      worker.onerror = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve({
          ok: false,
          output: null,
          logs: [],
          durationMs: Math.round((performance.now() - start) * 100) / 100,
          runtime: 'web_worker_isolated',
          error: err.message || 'Isolated Web Worker runtime error.',
        });
      };

      worker.postMessage({ code: executableCode, input: inputPayload });
    } catch {
      cleanup();
      const fallback = executeSandboxedTool(executableCode, inputPayload);
      resolve({ ...fallback, runtime: 'strict_function_sandbox' });
    }
  });
}

export interface ToolTestCaseResult {
  test_id: string;
  name: string;
  passed: boolean;
  durationMs: number;
  actual_preview: string;
  expected_substring: string;
  error?: string;
}

/**
 * Runs all automated test cases configured on an AI Tool Definition inside the isolated sandbox.
 */
export async function runToolTestCases(tool: AIToolDefinition): Promise<ToolTestCaseResult[]> {
  const results: ToolTestCaseResult[] = [];
  for (const tc of tool.test_cases) {
    let parsed: unknown = {};
    try {
      parsed = tc.input_json.trim() ? JSON.parse(tc.input_json) : {};
    } catch {
      results.push({
        test_id: tc.id,
        name: tc.name,
        passed: false,
        durationMs: 0,
        actual_preview: '',
        expected_substring: tc.expected_substring,
        error: 'Invalid test case input JSON.',
      });
      continue;
    }

    const res = await executeInIsolatedWorker(tool.code, parsed, 'javascript', 1500);
    const serialized =
      typeof res.output === 'string' ? res.output : JSON.stringify(res.output ?? null);
    const passed =
      res.ok &&
      (!tc.expected_substring.trim() ||
        serialized.toLowerCase().includes(tc.expected_substring.trim().toLowerCase()));

    results.push({
      test_id: tc.id,
      name: tc.name,
      passed,
      durationMs: res.durationMs,
      actual_preview: serialized.slice(0, 180),
      expected_substring: tc.expected_substring,
      error: res.error,
    });
  }
  return results;
}
