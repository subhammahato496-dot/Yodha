import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Play,
  Plus,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import {
  executeInIsolatedWorker,
  runToolTestCases,
  type ToolTestCaseResult,
} from '../../qie/sandboxWorker';
import { generateUuid } from '../../database/local-db';
import type { AIToolDefinition, AIToolPermission } from '../../types/qie';

export const ToolBuilderPanel: React.FC = () => {
  const { aiTools, saveAITool, deleteAITool, appendModelLog } = useQIE();

  const [selectedToolId, setSelectedToolId] = useState<string>('');
  const activeTool = useMemo(
    () => aiTools.find((t) => t.id === selectedToolId) ?? aiTools[0] ?? null,
    [aiTools, selectedToolId]
  );

  const [testResults, setTestResults] = useState<Record<string, ToolTestCaseResult[]>>({});
  const [adHocInput, setAdHocInput] = useState('');
  const [adHocOutput, setAdHocOutput] = useState<string | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  // Create Custom Tool form
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<AIToolDefinition['category']>('Solver');
  const [outputFmt, setOutputFmt] = useState<AIToolDefinition['output_format']>('json');
  const [permPureMath, setPermPureMath] = useState(true);
  const [permReadQ, setPermReadQ] = useState(false);
  const [code, setCode] = useState(
    'const x = Number(input?.x ?? 4);\nreturn { square: x * x, cube: x * x * x, verified: true };'
  );
  const [testInput, setTestInput] = useState('{"x": 5}');
  const [testExpect, setTestExpect] = useState('"square":25');

  const handleRunTests = async (tool: AIToolDefinition) => {
    setRunningTests(true);
    const results = await runToolTestCases(tool);
    setRunningTests(false);
    setTestResults((prev) => ({ ...prev, [tool.id]: results }));
    const passed = results.filter((r) => r.passed).length;
    void appendModelLog({
      task: `Tool Tests: ${tool.name}`,
      mode: 'non_generative_qie',
      duration_ms: Math.round(results.reduce((s, r) => s + r.durationMs, 0) * 100) / 100,
      success: passed === results.length,
      tokens: 0,
      message: `${passed}/${results.length} automated test case(s) passed`,
    });
  };

  const handleRunAdHoc = async (tool: AIToolDefinition) => {
    const defaultObj: Record<string, unknown> = {};
    for (const f of tool.input_fields) {
      defaultObj[f.name] = f.type === 'number' ? Number(f.default_value) : f.default_value;
    }
    let payload: unknown = defaultObj;
    if (adHocInput.trim()) {
      try {
        payload = JSON.parse(adHocInput);
      } catch {
        setAdHocOutput('Error: Invalid JSON input.');
        return;
      }
    }
    const res = await executeInIsolatedWorker(tool.code, payload, 'javascript', 1500);
    setAdHocOutput(res.ok ? JSON.stringify(res.output, null, 2) : `Error: ${res.error}`);
  };

  const handleCreateTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !desc.trim() || !code.trim()) return;
    const perms: AIToolPermission[] = [];
    if (permPureMath) perms.push('pure_math');
    if (permReadQ) perms.push('read_questions');
    const created: AIToolDefinition = {
      id: `tool_custom_${generateUuid().slice(0, 8)}`,
      name: name.trim(),
      description: desc.trim(),
      category,
      input_fields: [
        {
          name: 'x',
          type: 'number',
          required: true,
          default_value: '5',
          description: 'Primary input parameter',
        },
      ],
      code,
      output_format: outputFmt,
      permissions: perms.length > 0 ? perms : ['pure_math'],
      test_cases: [
        {
          id: `tc_${generateUuid().slice(0, 6)}`,
          name: 'Default verification case',
          input_json: testInput,
          expected_substring: testExpect,
        },
      ],
      enabled: true,
      is_builtin: false,
      updated_at: new Date().toISOString(),
    };
    await saveAITool(created);
    setSelectedToolId(created.id);
    setShowCreate(false);
    setName('');
    setDesc('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Reusable AI Tool &amp; Function Builder ({aiTools.length} tools)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Define typed inputs, sandboxed processing logic, permissions, output format, and automated test cases.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New AI Tool
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreateTool(e)}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Create Reusable Q-FORGE AI Tool</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tb-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Tool Name *
              </label>
              <input
                id="tb-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Projectile Range Checker"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="tb-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Category
              </label>
              <select
                id="tb-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as AIToolDefinition['category'])}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="Solver">Solver</option>
                <option value="Classifier">Classifier</option>
                <option value="Evaluator">Evaluator</option>
                <option value="Analytics">Analytics</option>
                <option value="Revision">Revision</option>
                <option value="Utility">Utility</option>
              </select>
            </div>
            <div>
              <label htmlFor="tb-fmt" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Output Format
              </label>
              <select
                id="tb-fmt"
                value={outputFmt}
                onChange={(e) => setOutputFmt(e.target.value as AIToolDefinition['output_format'])}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="json">Structured JSON</option>
                <option value="text">Plain Text</option>
                <option value="table">Tabular Rows</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tb-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Description *
            </label>
            <input
              id="tb-desc"
              type="text"
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Explain what this tool takes as input and computes..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Permissions:</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={permPureMath} onChange={(e) => setPermPureMath(e.target.checked)} />
              pure_math
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={permReadQ} onChange={(e) => setPermReadQ(e.target.checked)} />
              read_questions
            </label>
          </div>

          <div>
            <label htmlFor="tb-code" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Processing Logic (Sandboxed JavaScript) *
            </label>
            <textarea
              id="tb-code"
              rows={5}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100 p-3 text-xs font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tb-test-in" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Automated Test Case Input (JSON)
              </label>
              <input
                id="tb-test-in"
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="tb-test-exp" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Expected Output Substring
              </label>
              <input
                id="tb-test-exp"
                type="text"
                value={testExpect}
                onChange={(e) => setTestExpect(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
            >
              Save AI Tool
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Tool Catalog + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {aiTools.map((tool) => {
            const isSelected = activeTool?.id === tool.id;
            return (
              <div
                key={tool.id}
                className={`p-4 flex items-start justify-between gap-3 ${
                  isSelected ? 'bg-blue-50/60 dark:bg-blue-950/30 border-l-2 border-l-blue-700' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedToolId(tool.id);
                    setAdHocOutput(null);
                    const defObj: Record<string, unknown> = {};
                    for (const f of tool.input_fields) {
                      defObj[f.name] = f.type === 'number' ? Number(f.default_value) : f.default_value;
                    }
                    setAdHocInput(JSON.stringify(defObj, null, 2));
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{tool.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {tool.description}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 mt-1">
                    {tool.category} · {tool.test_cases.length} test(s) · {tool.permissions.join(', ')}
                  </p>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void saveAITool({ ...tool, enabled: !tool.enabled })}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                      tool.enabled
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {tool.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  {!tool.is_builtin && (
                    <button
                      type="button"
                      aria-label={`Delete tool ${tool.name}`}
                      onClick={() => void deleteAITool(tool.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {activeTool && (
          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-blue-700 dark:text-blue-400">
                  {activeTool.category} · Output: {activeTool.output_format.toUpperCase()} · Permissions:{' '}
                  {activeTool.permissions.join(', ')}
                </p>
                <h4 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {activeTool.name}
                </h4>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">{activeTool.description}</p>
              </div>
              <button
                type="button"
                disabled={runningTests}
                onClick={() => void handleRunTests(activeTool)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Run Test Cases ({activeTool.test_cases.length})
              </button>
            </div>

            {/* Input Fields Schema */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="font-semibold text-slate-900 dark:text-white">Typed Input Fields</p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeTool.input_fields.map((f) => (
                  <div key={f.name} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-slate-900 dark:text-white">
                      {f.name} ({f.type}){f.required ? ' *' : ''}
                    </span>
                    <span className="text-slate-500">{f.description}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Automated Test Results */}
            {testResults[activeTool.id] && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-white">Automated Test Case Results</p>
                <div className="space-y-2">
                  {testResults[activeTool.id].map((r) => (
                    <div
                      key={r.test_id}
                      className={`rounded-lg border p-3 ${
                        r.passed
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900'
                          : 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {r.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
                          )}
                          {r.name}
                        </span>
                        <span className="font-mono text-slate-500">{r.durationMs} ms</span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 mt-1 break-all">
                        Output: {r.error || r.actual_preview}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ad-Hoc Interactive Runner */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label htmlFor="adhoc-tool-input" className="font-semibold text-slate-900 dark:text-white">
                  Interactive Tool Console
                </label>
                <button
                  type="button"
                  onClick={() => void handleRunAdHoc(activeTool)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  Execute
                </button>
              </div>
              <textarea
                id="adhoc-tool-input"
                rows={3}
                value={adHocInput}
                onChange={(e) => setAdHocInput(e.target.value)}
                placeholder="Enter JSON input payload (leave blank to use default values)..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 font-mono"
              />
              {adHocOutput && (
                <pre className="rounded-lg bg-slate-950 text-emerald-300 p-3 font-mono overflow-x-auto whitespace-pre-wrap">
                  {adHocOutput}
                </pre>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
