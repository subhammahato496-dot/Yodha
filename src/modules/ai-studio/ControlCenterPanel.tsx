import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  RefreshCw,
  Router,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import {
  OFFLINE_VS_ONLINE_MATRIX,
  QIE_COMPONENTS,
  QIE_ENGINE_VERSION,
} from '../../qie/qieRegistry';
import { fetchAIStatus, type AIStatusResponse } from '../../services/aiClient';
import type { AIInferenceMode, AIModelConfigRecord } from '../../types/qie';

const MODE_LABELS: Record<AIInferenceMode, string> = {
  non_generative_qie: 'Offline QIE (Deterministic)',
  local_ai: 'Local Browser AI',
  self_hosted_ai: 'Self-Hosted (Ollama/vLLM)',
  external_api: 'External API (Optional)',
};

const TASK_KEYS: { key: keyof AIModelConfigRecord['task_routing']; label: string }[] = [
  { key: 'mathematics', label: 'Mathematics' },
  { key: 'physics', label: 'Physics' },
  { key: 'chemistry', label: 'Chemistry' },
  { key: 'classification', label: 'Question Classification' },
  { key: 'ocr', label: 'OCR & Image Input' },
  { key: 'analytics', label: 'Performance Analytics' },
  { key: 'question_search', label: 'Question Search & RAG' },
];

export const ControlCenterPanel: React.FC<{
  onRunBenchmarks: () => void;
}> = ({ onRunBenchmarks }) => {
  const {
    modelConfig,
    agents,
    studioFiles,
    aiTools,
    datasetRecords,
    updateModelConfig,
    toggleComponentEnabled,
    resetProviderCircuit,
    appendModelLog,
  } = useQIE();

  const [externalStatus, setExternalStatus] = useState<AIStatusResponse | null>(null);
  const [selfHostedTestMsg, setSelfHostedTestMsg] = useState<string | null>(null);
  const [routerSavedMsg, setRouterSavedMsg] = useState<string | null>(null);
  const [logsFilter, setLogsFilter] = useState<'all' | 'errors'>('all');

  useEffect(() => {
    let active = true;
    void fetchAIStatus()
      .then((res) => {
        if (active) setExternalStatus(res);
      })
      .catch(() => {
        if (active) setExternalStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const disabledSet = useMemo(
    () => new Set(modelConfig.disabled_component_ids ?? []),
    [modelConfig.disabled_component_ids]
  );

  const enabledComponentsCount = QIE_COMPONENTS.length - disabledSet.size;
  const fallbackMode: AIInferenceMode = modelConfig.fallback_mode ?? 'non_generative_qie';
  const maxRetries = modelConfig.max_retries ?? 2;

  const stats = useMemo(() => {
    const logs = modelConfig.recent_logs ?? [];
    const totalCalls = logs.length;
    const failedCalls = logs.filter((l) => !l.success).length;
    const avgLatency =
      totalCalls > 0
        ? Math.round((logs.reduce((acc, l) => acc + l.duration_ms, 0) / totalCalls) * 10) / 10
        : 0;
    const localTokens = logs.reduce((acc, l) => acc + (l.tokens ?? 0), 0);
    const serverTokens = externalStatus?.usage.total_tokens ?? 0;
    const openCircuits = Object.values(modelConfig.provider_health ?? {}).filter(
      (h) => h?.circuit_open
    );
    return {
      totalCalls,
      failedCalls,
      avgLatency,
      totalTokens: localTokens + serverTokens,
      openCircuits,
    };
  }, [modelConfig.recent_logs, modelConfig.provider_health, externalStatus]);

  const filteredLogs = useMemo(() => {
    const logs = modelConfig.recent_logs ?? [];
    return logsFilter === 'errors' ? logs.filter((l) => !l.success) : logs;
  }, [modelConfig.recent_logs, logsFilter]);

  const handleTestSelfHosted = async () => {
    const health = modelConfig.provider_health?.self_hosted_ai;
    if (health?.circuit_open) {
      setSelfHostedTestMsg(
        `Circuit breaker is OPEN for Self-Hosted AI after ${health.consecutive_failures} consecutive failure(s). Reset the circuit below before retrying — Q-FORGE remains active in ${MODE_LABELS[fallbackMode]}.`
      );
      return;
    }

    const base = modelConfig.self_hosted_url.trim().replace(/\/$/, '');
    if (!base) {
      setSelfHostedTestMsg('Enter a self-hosted endpoint URL (e.g. http://localhost:11434) first.');
      return;
    }
    setSelfHostedTestMsg(`Checking ${base} ...`);
    const t0 = performance.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${base}/api/tags`, { signal: controller.signal });
      clearTimeout(timer);
      const dur = Math.round(performance.now() - t0);
      if (res.ok) {
        setSelfHostedTestMsg(`Connected to ${base} (${res.status} OK in ${dur} ms).`);
        await appendModelLog({
          task: 'Self-Hosted Health Check',
          mode: 'self_hosted_ai',
          duration_ms: dur,
          success: true,
          tokens: 0,
          message: `Reachable at ${base}`,
        });
      } else {
        setSelfHostedTestMsg(
          `Server responded with HTTP ${res.status}. Verify Ollama/vLLM CORS and route.`
        );
        await appendModelLog({
          task: 'Self-Hosted Health Check',
          mode: 'self_hosted_ai',
          duration_ms: dur,
          success: false,
          tokens: 0,
          message: `HTTP ${res.status} from ${base} — fell back to ${fallbackMode}`,
        });
      }
    } catch {
      const dur = Math.round(performance.now() - t0);
      setSelfHostedTestMsg(
        `Could not reach ${base} from this browser (offline, server stopped, or CORS blocked). Q-FORGE automatically stays operational in ${MODE_LABELS[fallbackMode]}.`
      );
      await appendModelLog({
        task: 'Self-Hosted Health Check',
        mode: 'self_hosted_ai',
        duration_ms: dur,
        success: false,
        tokens: 0,
        message: `Unreachable: ${base} — auto-fallback to ${fallbackMode}`,
      });
    }
  };

  const providersList: AIInferenceMode[] = [
    'non_generative_qie',
    'local_ai',
    'self_hosted_ai',
    'external_api',
  ];

  return (
    <div className="space-y-6">
      {/* KPI Control Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Primary Mode</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 leading-snug">
            {modelConfig.default_mode === 'non_generative_qie'
              ? 'Offline QIE'
              : modelConfig.default_mode === 'self_hosted_ai'
                ? 'Self-Hosted'
                : modelConfig.default_mode === 'local_ai'
                  ? 'Local Browser'
                  : 'External API'}
          </p>
          <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
            {QIE_ENGINE_VERSION}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">QIE Modules Active</p>
          <p className="text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-1">
            {enabledComponentsCount}/{QIE_COMPONENTS.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {agents.filter((a) => a.enabled).length} specialists · {aiTools.filter((t) => t.enabled).length} tools
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Logged Runs</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {stats.totalCalls}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {studioFiles.length} scripts · {datasetRecords.length} records
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Errors &amp; Fallbacks</p>
          <p
            className={`text-xl font-bold font-mono tabular-nums mt-1 ${
              stats.failedCalls === 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {stats.failedCalls}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {stats.openCircuits.length === 0
              ? 'All circuits healthy'
              : `${stats.openCircuits.length} circuit open`}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg Execution Latency</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {stats.avgLatency} ms
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Local worker + CAS</p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Token Usage</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {stats.totalTokens === 0 ? '0 (Offline)' : stats.totalTokens.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Zero cloud cost on QIE</p>
        </div>
      </div>

      {/* Multi-Model Router + Provider Circuit Breakers + Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Router className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Multi-Model Connectivity, Per-Task Routing &amp; Automatic Fallback
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              External and self-hosted LLMs are strictly optional. Repeated failures trip the circuit breaker and fall back automatically to offline QIE.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cc-default-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Primary Engine
              </label>
              <select
                id="cc-default-mode"
                value={modelConfig.default_mode}
                onChange={(e) => {
                  void updateModelConfig({ default_mode: e.target.value as AIInferenceMode });
                  setRouterSavedMsg('Updated primary inference mode.');
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {providersList.map((mode) => (
                  <option key={mode} value={mode}>
                    {MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cc-fallback-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Auto-Fallback Engine
              </label>
              <select
                id="cc-fallback-mode"
                value={fallbackMode}
                onChange={(e) => {
                  void updateModelConfig({ fallback_mode: e.target.value as AIInferenceMode });
                  setRouterSavedMsg('Updated fallback engine.');
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {providersList.map((mode) => (
                  <option key={mode} value={mode}>
                    {MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cc-max-retries" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Circuit Retry Limit
              </label>
              <select
                id="cc-max-retries"
                value={maxRetries}
                onChange={(e) => {
                  void updateModelConfig({ max_retries: Number(e.target.value) });
                  setRouterSavedMsg(`Circuit breaker opens after ${e.target.value} consecutive failure(s).`);
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} failure{n === 1 ? '' : 's'} → Halt
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Per-Task Routing */}
          <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Per-Task Model Routing Policy
            </p>
            <div className="grid grid-cols-1 gap-2">
              {TASK_KEYS.map(({ key, label }) => {
                const value = modelConfig.task_routing[key] ?? 'non_generative_qie';
                return (
                  <div key={key} className="flex items-center justify-between gap-3">
                    <label htmlFor={`cc-route-${key}`} className="text-xs text-slate-700 dark:text-slate-300">
                      {label}
                    </label>
                    <select
                      id={`cc-route-${key}`}
                      value={value}
                      onChange={(e) => {
                        void updateModelConfig({
                          task_routing: {
                            ...modelConfig.task_routing,
                            [key]: e.target.value as AIInferenceMode,
                          },
                        });
                        setRouterSavedMsg(`Saved route for ${label}.`);
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {providersList.map((mode) => (
                        <option key={mode} value={mode}>
                          {MODE_LABELS[mode]}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {routerSavedMsg && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">{routerSavedMsg}</p>
          )}

          {/* Self-Hosted Ollama / vLLM Endpoint */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Optional Self-Hosted Model Connector (Ollama / vLLM / LM Studio)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cc-self-url" className="block text-xs text-slate-500 mb-1">
                  Endpoint URL
                </label>
                <input
                  id="cc-self-url"
                  type="text"
                  value={modelConfig.self_hosted_url}
                  onChange={(e) => void updateModelConfig({ self_hosted_url: e.target.value })}
                  placeholder="http://localhost:11434"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="cc-self-model" className="block text-xs text-slate-500 mb-1">
                  Model Tag
                </label>
                <input
                  id="cc-self-model"
                  type="text"
                  value={modelConfig.self_hosted_model}
                  onChange={(e) => void updateModelConfig({ self_hosted_model: e.target.value })}
                  placeholder="qwen2.5-math:7b"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => void handleTestSelfHosted()}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-900 dark:text-white cursor-pointer"
              >
                Test Self-Hosted Connection
              </button>
              <span className="text-xs font-mono text-slate-500">
                Server API Gateway:{' '}
                {externalStatus
                  ? externalStatus.providers.some((p) => p.configured)
                    ? 'Configured (Server-Side)'
                    : 'Optional Standby'
                  : 'Offline / Standby'}
              </span>
            </div>
            {selfHostedTestMsg && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selfHostedTestMsg}
              </p>
            )}
          </div>
        </section>

        {/* Right column: Provider Circuit Breakers + Logs */}
        <div className="lg:col-span-5 space-y-5">
          {/* Provider Health & Circuit Breakers */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Provider Health &amp; Circuit Breaker Status
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {providersList.map((mode) => {
                const h = modelConfig.provider_health?.[mode];
                const isOpen = Boolean(h?.circuit_open);
                return (
                  <div key={mode} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {MODE_LABELS[mode]}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {h ? `${h.total_calls} call(s) · ${h.avg_latency_ms} ms avg · ${h.consecutive_failures} err streak` : 'Idle · Ready'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isOpen ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Halted
                          </span>
                          <button
                            type="button"
                            onClick={() => void resetProviderCircuit(mode)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Reset
                          </button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {mode === 'non_generative_qie' ? 'Always Online' : 'Standby'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Execution & Error Logs */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Execution &amp; Error History ({filteredLogs.length})
              </h3>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLogsFilter('all')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    logsFilter === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium'
                      : 'text-slate-500'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setLogsFilter('errors')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    logsFilter === 'errors'
                      ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 font-medium'
                      : 'text-slate-500'
                  }`}
                >
                  Errors ({stats.failedCalls})
                </button>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {logsFilter === 'errors'
                  ? 'No execution errors recorded.'
                  : 'No execution logs recorded yet. Run a solver in JEE Professor, Code Lab, Tool Builder, or Benchmarks.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[300px] overflow-y-auto text-xs">
                {filteredLogs.map((log) => (
                  <div key={log.id} className="py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold truncate ${
                          log.success
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {log.task}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400 shrink-0">
                        {log.duration_ms} ms
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{log.message}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {log.mode} · {log.tokens ? `${log.tokens} tok` : '0 tok'} ·{' '}
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Part D: Honest Offline vs Online / Hardware Capability Disclosure Matrix */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            Offline vs Online &amp; Hardware Capability Disclosure
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Transparent engineering boundary — Q-FORGE never claims a large language model runs natively inside a phone browser without an installed local server or optional API.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium">Capability</th>
                <th className="py-2.5 px-4 font-medium">Availability</th>
                <th className="py-2.5 px-4 font-medium">Runtime Engine</th>
                <th className="py-2.5 px-4 font-medium">Honest Engineering Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {OFFLINE_VS_ONLINE_MATRIX.map((row) => (
                <tr key={row.capability} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                    {row.capability}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap font-mono">
                    {row.mode === '100% Offline' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <HardDrive className="w-3 h-3" />
                        100% Offline
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                        <Wifi className="w-3 h-3" />
                        Optional Online / Self-Hosted
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {row.engine}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                    {row.honest_note}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Part B: 20 Modular QIE Components with Live Independent Enable / Disable Toggles */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Q-FORGE Intelligence Engine — 20 Modular Components ({enabledComponentsCount} Enabled)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enable, disable, test, or swap individual engine layers independently without breaking Q-FORGE Core.
            </p>
          </div>
          <button
            type="button"
            onClick={onRunBenchmarks}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5" />
            Verify via Benchmarks
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium">#</th>
                <th className="py-2.5 px-4 font-medium">Component</th>
                <th className="py-2.5 px-4 font-medium">System Layer</th>
                <th className="py-2.5 px-4 font-medium">Mode</th>
                <th className="py-2.5 px-4 font-medium">Responsibility</th>
                <th className="py-2.5 px-4 font-medium text-right">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {QIE_COMPONENTS.map((comp) => {
                const isEnabled = !disabledSet.has(comp.id);
                return (
                  <tr
                    key={comp.id}
                    className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/30 ${
                      isEnabled ? '' : 'opacity-60'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400">
                      {String(comp.index).padStart(2, '0')}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {comp.name}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {comp.layer}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-mono">
                      <span
                        className={
                          comp.status === 'operational'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-blue-700 dark:text-blue-400'
                        }
                      >
                        {comp.status === 'operational' ? 'Offline' : 'Hybrid Opt.'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                      {comp.responsibility}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Toggle ${comp.name}`}
                        onClick={() => void toggleComponentEnabled(comp.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer border ${
                          isEnabled
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {isEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
