import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  Edit3,
  Play,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import { runQIEBenchmarkSuite } from '../../qie/benchmarkSuite';
import { analyzeQuestionWithQIE } from '../../qie/qieOrchestrator';
import { generateUuid } from '../../database/local-db';
import { ControlCenterPanel } from './ControlCenterPanel';
import { CodeLabPanel } from './CodeLabPanel';
import { ToolBuilderPanel } from './ToolBuilderPanel';
import type { BenchmarkRunRecord, SpecialistAgentRecord } from '../../types/qie';

type StudioTab = 'control' | 'codelab' | 'tools' | 'specialists' | 'benchmarks';

export const AIStudioPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    concepts,
    resources,
    agents,
    studioFiles,
    aiTools,
    benchmarkRuns,
    saveAgent,
    deleteAgent,
    appendModelLog,
    saveBenchmarkRun,
  } = useQIE();

  const [tab, setTab] = useState<StudioTab>('control');

  // --- Specialists Tab State ---
  const [scopeFilter, setScopeFilter] = useState<'All' | SpecialistAgentRecord['subject_scope']>('All');
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [editInstructions, setEditInstructions] = useState('');
  const [editTools, setEditTools] = useState('');
  const [editKeywords, setEditKeywords] = useState('');

  const [testingAgentId, setTestingAgentId] = useState<string | null>(null);
  const [testPrompt, setTestPrompt] = useState(
    'A solid sphere rolls without slipping down a 30 degree incline. Find its acceleration.'
  );
  const [testOutput, setTestOutput] = useState<{
    matchedKeywords: string[];
    answer: string;
    confidence: string;
    toolsUsed: string[];
    durationMs: number;
  } | null>(null);

  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentRole, setNewAgentRole] = useState('');
  const [newAgentScope, setNewAgentScope] = useState<SpecialistAgentRecord['subject_scope']>('Physics');
  const [newAgentInstructions, setNewAgentInstructions] = useState('');
  const [newAgentKeywords, setNewAgentKeywords] = useState('');

  // --- Benchmarks Tab State ---
  const [activeBenchmark, setActiveBenchmark] = useState<BenchmarkRunRecord | null>(null);
  const latestBenchmark = activeBenchmark ?? benchmarkRuns[0] ?? null;

  const filteredAgents = useMemo(() => {
    if (scopeFilter === 'All') return agents;
    return agents.filter((a) => a.subject_scope === scopeFilter);
  }, [agents, scopeFilter]);

  const handleStartEditAgent = (ag: SpecialistAgentRecord) => {
    setEditingAgentId(ag.id);
    setEditInstructions(ag.system_instructions);
    setEditTools(ag.allowed_tools.join(', '));
    setEditKeywords(ag.trigger_keywords.join(', '));
  };

  const handleSaveEditedAgent = async (ag: SpecialistAgentRecord) => {
    await saveAgent({
      ...ag,
      system_instructions: editInstructions.trim() || ag.system_instructions,
      allowed_tools: editTools
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      trigger_keywords: editKeywords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setEditingAgentId(null);
  };

  const handleTestSpecialist = async (ag: SpecialistAgentRecord) => {
    const t0 = performance.now();
    const lower = testPrompt.toLowerCase();
    const matchedKeywords = ag.trigger_keywords.filter((kw) =>
      lower.includes(kw.toLowerCase())
    );
    const analysis = analyzeQuestionWithQIE(testPrompt, {
      concepts,
      resources,
      agents: [ag],
    });
    const dur = Math.round(performance.now() - t0);
    setTestOutput({
      matchedKeywords,
      answer: analysis.solution.final_answer,
      confidence: `${analysis.confidence.band} (${analysis.confidence.score}%)`,
      toolsUsed: analysis.tools_used,
      durationMs: dur,
    });
    await appendModelLog({
      task: `Specialist Test: ${ag.name}`,
      mode: 'non_generative_qie',
      duration_ms: dur,
      success: true,
      tokens: 0,
      message: `${analysis.confidence.band} (${analysis.confidence.score}%) · ${matchedKeywords.length} trigger hit(s)`,
    });
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgentName.trim() || !newAgentRole.trim()) return;
    const now = new Date().toISOString();
    await saveAgent({
      id: `agent_custom_${generateUuid()}`,
      name: newAgentName.trim(),
      role: newAgentRole.trim(),
      subject_scope: newAgentScope,
      description: newAgentRole.trim(),
      system_instructions:
        newAgentInstructions.trim() ||
        'Provide structured first-principles JEE reasoning and verify all numerical units.',
      allowed_tools: ['knowledge_graph_search', 'custom_sandbox_tool'],
      trigger_keywords: newAgentKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      enabled: true,
      is_builtin: false,
      created_at: now,
      updated_at: now,
    });
    setNewAgentName('');
    setNewAgentRole('');
    setNewAgentInstructions('');
    setNewAgentKeywords('');
  };

  const handleRunBenchmark = async () => {
    const run = runQIEBenchmarkSuite(concepts, resources, agents);
    setActiveBenchmark(run);
    await saveBenchmarkRun(run);
    await appendModelLog({
      task: 'QIE Full JEE Benchmark Suite',
      mode: 'non_generative_qie',
      duration_ms: Math.round(run.avg_latency_ms * run.total_cases),
      success: run.hallucination_rate_pct === 0,
      tokens: 0,
      message: `${run.answer_accuracy_pct}% accuracy · ${run.hallucination_rate_pct}% hallucination across ${run.total_cases} cases`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & 5 Clean Tabs — YODHA AI Studio */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-700 dark:text-[#D8A84E]">
              YODHA · योद्धा Engineering
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <button
              type="button"
              onClick={() => navigate('/knowledge')}
              className="text-[11px] font-mono text-slate-500 hover:text-blue-700 dark:text-slate-400 dark:hover:text-[#D8A84E] cursor-pointer"
            >
              Knowledge Library ↗
            </button>
            <button
              type="button"
              onClick={() => navigate('/datasets')}
              className="text-[11px] font-mono text-slate-500 hover:text-blue-700 dark:text-slate-400 dark:hover:text-[#D8A84E] cursor-pointer"
            >
              Dataset Manager ↗
            </button>
          </div>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white tracking-tight mt-0.5">
            YODHA AI Studio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Personal offline-first AI engine workspace: Control Centre, isolated Web Worker Code Lab, reusable Tool Builder, 14 JEE Specialists, and Evaluation Lab.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="YODHA AI Studio sections"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
        >
          {[
            { id: 'control' as const, label: 'Control Centre' },
            { id: 'codelab' as const, label: `Code Lab (${studioFiles.length})` },
            { id: 'tools' as const, label: `Tool Builder (${aiTools.length})` },
            { id: 'specialists' as const, label: `Specialists (${agents.length})` },
            { id: 'benchmarks' as const, label: 'Evaluation Lab' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-[#F2C96B] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: AI CONTROL CENTER (Parts B, C, D, H) */}
      {tab === 'control' && (
        <ControlCenterPanel
          onRunBenchmarks={() => {
            setTab('benchmarks');
            void handleRunBenchmark();
          }}
        />
      )}

      {/* TAB 2: PERSONAL AI DEV ENVIRONMENT / ISOLATED CODE LAB (Part A) */}
      {tab === 'codelab' && <CodeLabPanel />}

      {/* TAB 3: REUSABLE AI TOOL & FUNCTION BUILDER (Part G) */}
      {tab === 'tools' && <ToolBuilderPanel />}

      {/* TAB 4: 14 JEE SPECIALIST AI MODULES + CUSTOM AGENTS (Part E) */}
      {tab === 'specialists' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All {agents.filter((a) => a.is_builtin).length} built-in JEE specialist modules + {agents.filter((a) => !a.is_builtin).length} custom user module(s). Inspect instructions, toggle, edit, or test offline.
            </p>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(['All', 'Physics', 'Chemistry', 'Mathematics', 'System'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setScopeFilter(sc)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    scopeFilter === sc
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAgents.map((ag) => {
                const isEditing = editingAgentId === ag.id;
                const isTesting = testingAgentId === ag.id;
                return (
                  <div key={ag.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <Bot className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                          <span className="truncate">{ag.name}</span>
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {ag.role} · Scope: {ag.subject_scope} · {ag.is_builtin ? 'Built-in Specialist' : 'Custom Module'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setTestingAgentId(isTesting ? null : ag.id);
                            setTestOutput(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Test
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${ag.name}`}
                          onClick={() =>
                            isEditing ? setEditingAgentId(null) : handleStartEditAgent(ag)
                          }
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {isEditing ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveAgent({ ...ag, enabled: !ag.enabled })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer border ${
                            ag.enabled
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {ag.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                        {!ag.is_builtin && (
                          <button
                            type="button"
                            aria-label={`Delete agent ${ag.name}`}
                            onClick={() => void deleteAgent(ag.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            System Instructions
                          </label>
                          <textarea
                            rows={3}
                            value={editInstructions}
                            onChange={(e) => setEditInstructions(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Allowed Tools (comma-separated)
                            </label>
                            <input
                              type="text"
                              value={editTools}
                              onChange={(e) => setEditTools(e.target.value)}
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Trigger Keywords
                            </label>
                            <input
                              type="text"
                              value={editKeywords}
                              onChange={(e) => setEditKeywords(e.target.value)}
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSaveEditedAgent(ag)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Save Module Changes
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {ag.system_instructions}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400">
                          Tools: {ag.allowed_tools.join(', ')} · Triggers: {ag.trigger_keywords.slice(0, 6).join(', ')}
                        </p>
                      </>
                    )}

                    {isTesting && (
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          Offline Specialist Test Bench
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            aria-label="Specialist test prompt"
                            value={testPrompt}
                            onChange={(e) => setTestPrompt(e.target.value)}
                            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => void handleTestSpecialist(ag)}
                            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            Run Test
                          </button>
                        </div>
                        {testOutput && (
                          <div className="text-xs space-y-1 pt-1 font-mono text-slate-700 dark:text-slate-300">
                            <p>
                              Trigger hits:{' '}
                              {testOutput.matchedKeywords.length > 0
                                ? testOutput.matchedKeywords.join(', ')
                                : 'none (fallback general routing)'}
                            </p>
                            <p>
                              QIE Output: <span className="text-emerald-700 dark:text-emerald-400">{testOutput.answer}</span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Confidence: {testOutput.confidence} · Tools: {testOutput.toolsUsed.join(', ') || 'none'} · {testOutput.durationMs} ms
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Create Custom Specialist Agent */}
            <form
              onSubmit={(e) => void handleCreateAgent(e)}
              className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Create Custom JEE Specialist Module
              </h3>
              <div>
                <label htmlFor="ag-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Module Name *
                </label>
                <input
                  id="ag-name"
                  type="text"
                  required
                  value={newAgentName}
                  onChange={(e) => setNewAgentName(e.target.value)}
                  placeholder="e.g. Organic Mechanism Auditor"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ag-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Role *
                  </label>
                  <input
                    id="ag-role"
                    type="text"
                    required
                    value={newAgentRole}
                    onChange={(e) => setNewAgentRole(e.target.value)}
                    placeholder="Carbocation Rearrangement Checker"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ag-scope" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Subject Scope
                  </label>
                  <select
                    id="ag-scope"
                    value={newAgentScope}
                    onChange={(e) => setNewAgentScope(e.target.value as SpecialistAgentRecord['subject_scope'])}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="All">All Subjects</option>
                    <option value="Physics">Physics</option>
                    <option value="Chemistry">Chemistry</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="System">System</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="ag-keywords" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Trigger Keywords (comma-separated)
                </label>
                <input
                  id="ag-keywords"
                  type="text"
                  value={newAgentKeywords}
                  onChange={(e) => setNewAgentKeywords(e.target.value)}
                  placeholder="sn1, carbocation, hydride shift, rearrangement"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="ag-inst" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  System Instructions
                </label>
                <textarea
                  id="ag-inst"
                  rows={4}
                  value={newAgentInstructions}
                  onChange={(e) => setNewAgentInstructions(e.target.value)}
                  placeholder="Check stability of 2° vs 3° carbocations and alert user about ring expansion..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Save Custom Module
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 5: HONEST EVALUATION BENCHMARK SUITE */}
      {tab === 'benchmarks' && (
        <div className="space-y-5">
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                QIE Offline Benchmark &amp; Zero-Hallucination Audit Suite
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tests 15 real cases across JEE Main, JEE Advanced, and Physics Olympiad (including 2 explicit abstention traps that fail if QIE guesses).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRunBenchmark()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Run Benchmark Suite (15 Cases)
            </button>
          </section>

          {latestBenchmark ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { label: 'Answer Accuracy', val: `${latestBenchmark.answer_accuracy_pct}%`, tone: 'text-emerald-700 dark:text-emerald-400' },
                  { label: 'Math Validity', val: `${latestBenchmark.math_accuracy_pct}%`, tone: 'text-emerald-700 dark:text-emerald-400' },
                  { label: 'Classification', val: `${latestBenchmark.classification_accuracy_pct}%`, tone: 'text-blue-700 dark:text-blue-400' },
                  { label: 'Retrieval Hit', val: `${latestBenchmark.retrieval_accuracy_pct}%`, tone: 'text-blue-700 dark:text-blue-400' },
                  {
                    label: 'Hallucination Rate',
                    val: `${latestBenchmark.hallucination_rate_pct}%`,
                    tone: latestBenchmark.hallucination_rate_pct === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
                  },
                  { label: 'Avg Latency', val: `${latestBenchmark.avg_latency_ms} ms`, tone: 'text-slate-900 dark:text-white' },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">{m.label}</p>
                    <p className={`text-xl font-bold font-mono tabular-nums mt-1 ${m.tone}`}>{m.val}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {latestBenchmark.by_exam_level.map((lvl) => (
                  <div
                    key={lvl.exam_level}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{lvl.exam_level}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {lvl.passed} / {lvl.total} passed
                      </p>
                    </div>
                    <p className="text-lg font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      {lvl.accuracy_pct}%
                    </p>
                  </div>
                ))}
              </div>

              <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Per-Case Audit Results ({latestBenchmark.engine_version})
                  </span>
                  <span className="font-mono text-slate-500">
                    Run at {new Date(latestBenchmark.run_at).toLocaleString()} · {benchmarkRuns.length} saved run(s)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Case</th>
                        <th className="py-2.5 px-4 font-medium">Level</th>
                        <th className="py-2.5 px-4 font-medium">Expected</th>
                        <th className="py-2.5 px-4 font-medium">QIE Output</th>
                        <th className="py-2.5 px-4 font-medium text-right">Conf</th>
                        <th className="py-2.5 px-4 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {latestBenchmark.results.map((r) => (
                        <tr key={r.case_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                            {r.title}
                            <span className="block text-[11px] text-slate-400">{r.subject}</span>
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {r.exam_level}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                            {r.expected_answer}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100">
                            {r.predicted_answer}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-600 dark:text-slate-300">
                            {r.confidence}%
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            {r.passed_answer ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {r.abstained ? 'Abstained Safely' : 'Passed'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-rose-700 dark:text-rose-400">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                {r.hallucinated ? 'Hallucinated' : 'Failed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                No benchmark runs recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click "Run Benchmark Suite (15 Cases)" above to measure real offline accuracy and verify the zero-hallucination abstention guard.
              </p>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
