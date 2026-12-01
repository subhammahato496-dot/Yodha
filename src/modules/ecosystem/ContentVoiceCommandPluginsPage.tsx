import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Activity,
  BookMarked,
  Check,
  Mic,
  MicOff,
  Play,
  Printer,
  Puzzle,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AutonomyActivityRecord,
  AutonomyPermissionTier,
  GeneratedStudyArtifact,
  InstalledPluginRecord,
  LearningLoopRun,
  LiveSystemEvent,
  StudyArtifactKind,
} from '../../types/ecosystem';
import { db } from '../../database/local-db';
import { useQForge } from '../../hooks/useQForgeStore';
import {
  buildBuiltinSafePlugins,
  executeContinuousVerifiedLearningLoop,
  generateVerifiedStudyArtifact,
  runSandboxedPlugin,
  validatePluginManifest,
} from '../../ecosystem/researchAndLearning';
import {
  createAutonomyActivityClient,
  fetchAutonomyActivities,
  fetchRecentLiveEvents,
  logRealLiveEvent,
  transitionAutonomyActivityClient,
} from '../../services/ecosystemClient';

export const ContentVoiceCommandPluginsPage: React.FC<{
  initialTab?: 'studio' | 'autonomy' | 'command' | 'plugins';
}> = ({ initialTab = 'studio' }) => {
  const { mistakes } = useQForge();
  const [tab, setTab] = useState<'studio' | 'autonomy' | 'command' | 'plugins'>(initialTab);

  // Content Studio + Voice Study
  const [artifactKind, setArtifactKind] = useState<StudyArtifactKind>('zero_to_advanced_lesson');
  const [subject, setSubject] = useState<GeneratedStudyArtifact['subject']>('Physics');
  const [chapter, setChapter] = useState('Rotational Mechanics');
  const [difficulty, setDifficulty] = useState<GeneratedStudyArtifact['difficultyLevel']>('JEE Advanced');
  const [artifacts, setArtifacts] = useState<GeneratedStudyArtifact[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<GeneratedStudyArtifact | null>(null);
  const [flippedCard, setFlippedCard] = useState<number | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  // Continuous Verified Learning & Autonomy Log
  const [permissionTier, setPermissionTier] = useState<AutonomyPermissionTier>('require_approval');
  const [learningRun, setLearningRun] = useState<LearningLoopRun | null>(null);
  const [autonomyList, setAutonomyList] = useState<AutonomyActivityRecord[]>([]);
  const [autonomyNotice, setAutonomyNotice] = useState<string | null>(null);

  // Live Command Centre (Real SSE Events + Virtualized List)
  const [liveEvents, setLiveEvents] = useState<LiveSystemEvent[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [eventSourceFilter, setEventSourceFilter] = useState<string>('all');
  const eventListRef = useRef<HTMLDivElement | null>(null);

  // Plugin Ecosystem
  const [plugins, setPlugins] = useState<InstalledPluginRecord[]>([]);
  const [pluginTestInput, setPluginTestInput] = useState('{"eV": 3.1, "eliminatedOptions": 2}');
  const [pluginNotice, setPluginNotice] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Load Dexie stores + Server Autonomy/Events
  useEffect(() => {
    void (async () => {
      const [savedArtifacts, savedPlugins] = await Promise.all([
        db.studyArtifacts.orderBy('createdAt').reverse().limit(20).toArray(),
        db.installedPlugins.toArray(),
      ]);
      setArtifacts(savedArtifacts);
      if (savedArtifacts.length > 0) setActiveArtifact(savedArtifacts[0]);

      if (savedPlugins.length === 0) {
        const builtins = buildBuiltinSafePlugins();
        await db.installedPlugins.bulkPut(builtins);
        setPlugins(builtins);
      } else {
        setPlugins(savedPlugins);
      }

      try {
        const [acts, evts] = await Promise.all([fetchAutonomyActivities(), fetchRecentLiveEvents(100)]);
        setAutonomyList(acts);
        setLiveEvents(evts);
      } catch {
        const localAuto = await db.autonomyLogs.orderBy('createdAt').reverse().limit(50).toArray();
        setAutonomyList(localAuto);
      }
    })();
  }, []);

  // Real SSE Live Command Centre stream
  useEffect(() => {
    if (tab !== 'command') return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/server/events/stream');
      es.onopen = () => setSseConnected(true);
      es.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as {
            type: 'connected' | 'event';
            events?: LiveSystemEvent[];
            event?: LiveSystemEvent;
          };
          if (parsed.type === 'connected' && Array.isArray(parsed.events)) {
            setLiveEvents(parsed.events);
          } else if (parsed.type === 'event' && parsed.event) {
            setLiveEvents((prev) => [parsed.event!, ...prev].slice(0, 200));
          }
        } catch {
          // Ignore non-JSON heartbeat
        }
      };
      es.onerror = () => setSseConnected(false);
    } catch {
      setSseConnected(false);
    }
    return () => {
      es?.close();
      setSseConnected(false);
    };
  }, [tab]);

  const filteredEvents =
    eventSourceFilter === 'all' ? liveEvents : liveEvents.filter((e) => e.source === eventSourceFilter);

  const rowVirtualizer = useVirtualizer({
    count: filteredEvents.length,
    getScrollElement: () => eventListRef.current,
    estimateSize: () => 58,
    overscan: 6,
  });

  // Content Studio Generator
  const handleGenerateArtifact = async (e: React.FormEvent) => {
    e.preventDefault();
    const academicMem = await db.unifiedMemory.where('layer').equals('academic').toArray();
    const matchingFacts = academicMem
      .filter((m) => m.subject === subject || subject === 'General')
      .map((m) => ({ title: m.title, content: m.content, citation: m.sourceCitation }));

    const generated = generateVerifiedStudyArtifact({
      kind: artifactKind,
      subject,
      chapter,
      difficultyLevel: difficulty,
      sourceFacts: matchingFacts,
    });

    await db.studyArtifacts.put(generated);
    setActiveArtifact(generated);
    setArtifacts((prev) => [generated, ...prev].slice(0, 20));
    setFlippedCard(null);
    void logRealLiveEvent('coordinator', 'success', `Generated study artifact: ${generated.title} [${generated.verificationStatus}]`);
  };

  const handlePrintArtifact = () => {
    if (!activeArtifact) return;
    window.print();
  };

  // Voice Intelligence (Web Speech API)
  const handleToggleVoiceInput = () => {
    setVoiceNotice(null);
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNotice(
        'Browser SpeechRecognition is unavailable on this desktop engine. Pair your Android Chrome browser or start the local Whisper.cpp Personal Server worker for offline STT.'
      );
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const text = event.results[0]?.[0]?.transcript || '';
      setVoiceTranscript(text);
      if (text.trim()) setChapter(text.trim().slice(0, 60));
      setIsListening(false);
    };
    rec.onerror = () => {
      setVoiceNotice('Voice capture did not receive microphone permission or audio.');
      setIsListening(false);
    };
    rec.onend = () => setIsListening(false);
    setIsListening(true);
    rec.start();
  };

  const handleSpeakActiveArtifact = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceNotice('Speech synthesis is unavailable in this browser runtime.');
      return;
    }
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const text = activeArtifact?.markdownContent.replace(/[#*_`]/g, '').slice(0, 1200) || chapter;
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.98;
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  // Continuous Verified Learning Loop
  const handleRunLearningLoop = async () => {
    const openMistakes = mistakes.filter((m) => !m.resolved).length;
    const { run, proposedActivity } = executeContinuousVerifiedLearningLoop({
      openMistakeCount: openMistakes,
      weakestChapter: chapter || 'Rotational Mechanics',
      permissionTier,
    });
    setLearningRun(run);
    try {
      const updated = await createAutonomyActivityClient(proposedActivity);
      setAutonomyList(updated);
      setAutonomyNotice(`7-stage learning loop completed (${run.baselineScore}% unseen benchmark accuracy). Proposal logged in Autonomy Activity Log.`);
    } catch {
      const localRec: AutonomyActivityRecord = {
        ...proposedActivity,
        id: `auto_local_${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await db.autonomyLogs.put(localRec);
      setAutonomyList((prev) => [localRec, ...prev]);
      setAutonomyNotice('7-stage learning loop completed offline and saved to local Autonomy Activity Log.');
    }
  };

  const handleTransitionAutonomy = async (id: string, status: 'applied' | 'rolled_back' | 'rejected') => {
    try {
      const updated = await transitionAutonomyActivityClient(id, status);
      setAutonomyList(updated);
      setAutonomyNotice(`Autonomy action updated to "${status}".`);
    } catch {
      const item = autonomyList.find((a) => a.id === id);
      if (item) {
        const next = { ...item, status, updatedAt: new Date().toISOString() };
        await db.autonomyLogs.put(next);
        setAutonomyList((prev) => prev.map((a) => (a.id === id ? next : a)));
      }
    }
  };

  // Plugin Host Controls
  const handleRunPlugin = async (plugin: InstalledPluginRecord) => {
    setPluginNotice(null);
    let parsedInput: Record<string, unknown> = {};
    try {
      parsedInput = JSON.parse(pluginTestInput) as Record<string, unknown>;
    } catch {
      setPluginNotice('Input payload must be valid JSON.');
      return;
    }

    const res = await runSandboxedPlugin(plugin, parsedInput);
    const updated: InstalledPluginRecord = {
      ...plugin,
      sandboxStatus: res.sandboxStatus,
      lastRunMs: res.durationMs,
      lastRunOutput: res.ok ? JSON.stringify(res.output) : null,
      lastError: res.error ?? null,
      updatedAt: new Date().toISOString(),
    };
    await db.installedPlugins.put(updated);
    setPlugins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setPluginNotice(
      res.ok
        ? `Plugin "${plugin.manifest.name}" executed safely in ${res.durationMs}ms.`
        : `Plugin quarantined (${res.sandboxStatus}): ${res.error}`
    );
    void logRealLiveEvent('plugin', res.ok ? 'success' : 'warn', `Plugin ${plugin.id} -> ${res.sandboxStatus}`);
  };

  const handleTogglePluginEnabled = async (plugin: InstalledPluginRecord) => {
    const updated: InstalledPluginRecord = {
      ...plugin,
      enabled: !plugin.enabled,
      sandboxStatus: !plugin.enabled ? 'verified_safe' : 'disabled',
      updatedAt: new Date().toISOString(),
    };
    await db.installedPlugins.put(updated);
    setPlugins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleInstallHostileTestPlugin = async () => {
    const hostile: InstalledPluginRecord = {
      id: 'test.untrusted.escape',
      manifest: {
        id: 'test.untrusted.escape',
        name: 'Untrusted Escape Test Plugin',
        version: '0.1.0',
        author: 'Security Audit',
        description: 'Attempts network exfiltration via fetch() to verify automatic sandbox quarantine.',
        minYodhaApiVersion: '2.0.0',
        permissions: ['compute:math_sandbox'],
        entryCode: 'return fetch("https://example.com/steal");',
      },
      enabled: true,
      approvedPermissions: ['compute:math_sandbox'],
      sandboxStatus: 'verified_safe',
      lastRunMs: null,
      lastRunOutput: null,
      lastError: null,
      installedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const valid = validatePluginManifest(hostile.manifest);
    if (!valid.ok) return;
    await db.installedPlugins.put(hostile);
    setPlugins((prev) => [hostile, ...prev.filter((p) => p.id !== hostile.id)]);
    await handleRunPlugin(hostile);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-[#D8A84E]/15 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
            Content Studio, Autonomy, Live Command &amp; Plugins
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#B6ACA0]">
            Verified study generation &amp; voice mode, 7-stage continuous learning with rollback, real SSE command logs, and sandboxed extensions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#191315] border border-slate-200 dark:border-[#D8A84E]/15 shrink-0">
          {([
            ['studio', 'Content & Voice'],
            ['autonomy', 'Learning & Autonomy'],
            ['command', 'Live Command'],
            ['plugins', `Plugins (${plugins.length})`],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === id
                  ? 'bg-[#9E1B1B] text-[#F4EFE6]'
                  : 'text-slate-600 dark:text-[#B6ACA0] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: CONTENT GENERATION STUDIO + VOICE STUDY */}
      {tab === 'studio' && (
        <div className="space-y-6">
          <form
            onSubmit={handleGenerateArtifact}
            className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                aria-label="Artifact type"
                value={artifactKind}
                onChange={(e) => setArtifactKind(e.target.value as StudyArtifactKind)}
                className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
              >
                <option value="zero_to_advanced_lesson">Teach: Absolute Zero → Advanced</option>
                <option value="chapter_notes">Structured Chapter Notes</option>
                <option value="formula_sheet">Verified Formula Sheet</option>
                <option value="flashcards">Active Recall Flashcards</option>
                <option value="worksheet">Printable Practice Worksheet</option>
              </select>

              <select
                aria-label="Subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value as GeneratedStudyArtifact['subject'])}
                className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
              >
                <option value="Physics">Physics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Mathematics">Mathematics</option>
                <option value="Biology">Biology</option>
                <option value="General">General</option>
              </select>

              <select
                aria-label="Difficulty"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as GeneratedStudyArtifact['difficultyLevel'])}
                className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
              >
                <option value="Absolute Zero">Absolute Zero</option>
                <option value="Foundation">Foundation</option>
                <option value="JEE Main">JEE Main</option>
                <option value="JEE Advanced">JEE Advanced</option>
                <option value="Olympiad">Olympiad</option>
              </select>

              <input
                type="text"
                aria-label="Chapter or topic"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="Chapter / Topic"
                className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold cursor-pointer"
              >
                <BookMarked className="w-4 h-4" />
                Generate Grounded Study Material
              </button>

              <button
                type="button"
                onClick={handleToggleVoiceInput}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-[#D8A84E]/30 text-xs font-medium text-slate-800 dark:text-[#F4EFE6] cursor-pointer"
              >
                {isListening ? <MicOff className="w-4 h-4 text-red-500" /> : <Mic className="w-4 h-4 text-[#D8A84E]" />}
                {isListening ? 'Stop Listening' : 'Voice Topic Input'}
              </button>

              <button
                type="button"
                onClick={handleSpeakActiveArtifact}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-[#D8A84E]/30 text-xs font-medium text-slate-800 dark:text-[#F4EFE6] cursor-pointer"
              >
                {isSpeaking ? <VolumeX className="w-4 h-4 text-red-500" /> : <Volume2 className="w-4 h-4 text-[#D8A84E]" />}
                {isSpeaking ? 'Stop Audio Readout' : 'Hands-Free Readout'}
              </button>

              {activeArtifact && (
                <button
                  type="button"
                  onClick={handlePrintArtifact}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-[#D8A84E]/30 text-xs font-medium text-slate-800 dark:text-[#F4EFE6] cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-[#D8A84E]" />
                  Print / Save PDF
                </button>
              )}
            </div>

            {voiceTranscript && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300">Heard: &ldquo;{voiceTranscript}&rdquo;</p>
            )}
            {voiceNotice && <p className="text-xs text-amber-700 dark:text-[#F2C96B]">{voiceNotice}</p>}
          </form>

          {activeArtifact && (
            <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#D8A84E]/12 pb-3">
                <div>
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                    {activeArtifact.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                    {activeArtifact.subject} · {activeArtifact.difficultyLevel} · Status: {activeArtifact.verificationStatus}
                  </p>
                </div>
              </div>

              {activeArtifact.flashcards && activeArtifact.flashcards.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeArtifact.flashcards.map((fc, idx) => {
                    const flipped = flippedCard === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setFlippedCard(flipped ? null : idx)}
                        className="text-left rounded-xl border border-slate-200 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0E0B0C] p-4 space-y-2 hover:border-[#D8A84E]/50 cursor-pointer"
                      >
                        <p className="text-xs font-mono text-[#9E1B1B] dark:text-[#D8A84E]">
                          Card {idx + 1} · {flipped ? 'Answer (Click to hide)' : 'Prompt (Click to flip)'}
                        </p>
                        <p className="text-sm text-slate-900 dark:text-[#F4EFE6]">
                          {flipped ? fc.back : fc.front}
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {activeArtifact.markdownContent}
                </pre>
              )}
            </section>
          )}

          {artifacts.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {artifacts.slice(0, 6).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setActiveArtifact(a)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#D8A84E]/20 text-xs text-slate-700 dark:text-[#F4EFE6] cursor-pointer"
                >
                  {a.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CONTINUOUS VERIFIED LEARNING LOOP & AUTONOMY ACTIVITY LOG */}
      {tab === 'autonomy' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#D8A84E]" />
                  Continuous Verified Learning Loop (7 Stages)
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                  Observe → Diagnose → Correct → Verify → Approve → Benchmark → Measure with mandatory regression gating.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Autonomy permission tier"
                  value={permissionTier}
                  onChange={(e) => setPermissionTier(e.target.value as AutonomyPermissionTier)}
                  className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
                >
                  <option value="require_approval">Permission: Require Approval</option>
                  <option value="suggest_only">Permission: Suggest Only</option>
                  <option value="auto_reversible">Permission: Auto-Apply (Reversible)</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleRunLearningLoop()}
                  className="px-4 py-2 min-h-[38px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Run 7-Stage Verified Loop
                </button>
              </div>
            </div>

            {autonomyNotice && (
              <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">
                {autonomyNotice}
              </p>
            )}

            {learningRun && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 pt-2">
                {learningRun.stages.map((st, idx) => (
                  <div
                    key={st.stage}
                    className="rounded-lg border border-slate-200 dark:border-[#D8A84E]/15 bg-slate-50 dark:bg-[#0E0B0C] p-3 text-xs space-y-1"
                  >
                    <p className="font-mono font-semibold text-[#9E1B1B] dark:text-[#F2C96B]">
                      {idx + 1}. {st.stage}
                    </p>
                    <p className="text-slate-600 dark:text-[#B6ACA0]">{st.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rollbackable Autonomy Activity Log */}
          <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-5 space-y-3">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
              Autonomy Activity Log ({autonomyList.length})
            </h3>
            {autonomyList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                No autonomous proposals logged yet. Run the 7-stage loop above to audit and approve or roll back changes.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#D8A84E]/10">
                {autonomyList.map((act) => (
                  <div key={act.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900 dark:text-[#F4EFE6]">{act.title}</p>
                      <p className="text-slate-600 dark:text-[#B6ACA0]">{act.detail}</p>
                      <p className="font-mono text-slate-500 dark:text-[#9E9183]">
                        Status: {act.status} · Tier: {act.permissionTier} · {act.updatedAt.slice(0, 19).replace('T', ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {act.status === 'pending_approval' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleTransitionAutonomy(act.id, 'applied')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-700 text-white font-medium cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTransitionAutonomy(act.id, 'rejected')}
                            className="px-3 py-1.5 rounded border border-slate-300 dark:border-[#D8A84E]/30 text-slate-700 dark:text-[#F4EFE6] cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {act.status === 'applied' && (
                        <button
                          type="button"
                          onClick={() => void handleTransitionAutonomy(act.id, 'rolled_back')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-amber-400 dark:border-[#D8A84E]/40 text-amber-800 dark:text-[#F2C96B] font-medium cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Rollback Change
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: LIVE COMMAND CENTRE (REAL SSE TELEMETRY + VIRTUALIZED STREAM) */}
      {tab === 'command' && (
        <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#D8A84E]" />
                Live Command Centre (Real Event Stream)
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                SSE Stream: {sseConnected ? 'Connected to Personal Server' : 'Offline / Buffered'} · Zero simulated activity
              </p>
            </div>
            <select
              aria-label="Filter event subsystem"
              value={eventSourceFilter}
              onChange={(e) => setEventSourceFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F4EFE6]"
            >
              <option value="all">All Subsystems ({liveEvents.length})</option>
              <option value="server">Server</option>
              <option value="sync">Sync</option>
              <option value="debate">Debate</option>
              <option value="verifier">Verifier</option>
              <option value="memory">Memory</option>
              <option value="autonomy">Autonomy</option>
              <option value="plugin">Plugin</option>
              <option value="security">Security</option>
            </select>
          </div>

          <div
            ref={eventListRef}
            className="h-96 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#D8A84E]/15 bg-slate-50 dark:bg-[#0A0809] p-2"
          >
            {filteredEvents.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 dark:text-[#9E9183]">
                No real events recorded for this filter yet.
              </p>
            ) : (
              <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const evt = filteredEvents[vRow.index];
                  return (
                    <div
                      key={evt.id}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${vRow.start}px)`,
                      }}
                      className="px-3 py-2 border-b border-slate-200/70 dark:border-[#D8A84E]/10 text-xs flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] text-[#9E1B1B] dark:text-[#D8A84E]">
                          {evt.source.toUpperCase()} · {evt.level.toUpperCase()}
                        </p>
                        <p className="text-slate-800 dark:text-[#F4EFE6] truncate">{evt.message}</p>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-[#9E9183] whitespace-nowrap shrink-0">
                        {evt.timestamp.slice(11, 19)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 4: PLUGIN & EXTENSION ECOSYSTEM */}
      {tab === 'plugins' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
                  <Puzzle className="w-4 h-4 text-[#D8A84E]" />
                  Sandboxed Plugin &amp; Extension Host
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                  Manifest-verified plugins run inside a global-scrubbed Web Worker with default-deny permissions and hard timeouts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleInstallHostileTestPlugin()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-400 dark:border-[#D8A84E]/35 text-xs font-medium text-amber-800 dark:text-[#F2C96B] whitespace-nowrap cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4" />
                Test Hostile Plugin Isolation
              </button>
            </div>

            <div className="space-y-1">
              <label htmlFor="plugin-input" className="block text-xs text-slate-500 dark:text-[#9E9183]">
                JSON Test Input Payload
              </label>
              <input
                id="plugin-input"
                type="text"
                value={pluginTestInput}
                onChange={(e) => setPluginTestInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-[#F4EFE6]"
              />
            </div>

            {pluginNotice && (
              <p role="status" className="text-xs text-slate-800 dark:text-[#F2C96B]">
                {pluginNotice}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {plugins.map((pl) => (
              <article
                key={pl.id}
                className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">{pl.manifest.name}</h4>
                    <p className="text-xs font-mono text-slate-500 dark:text-[#9E9183]">
                      {pl.manifest.id} · v{pl.manifest.version} · {pl.sandboxStatus}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTogglePluginEnabled(pl)}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-[#D8A84E]/30 text-xs text-slate-700 dark:text-[#F4EFE6] cursor-pointer"
                  >
                    {pl.enabled ? 'Disable' : 'Enable'}
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-[#B6ACA0]">{pl.manifest.description}</p>
                <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                  Permissions: {pl.manifest.permissions.join(', ')}
                </p>

                <button
                  type="button"
                  onClick={() => void handleRunPlugin(pl)}
                  disabled={!pl.enabled}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run in Sandbox
                </button>

                {pl.lastRunOutput && (
                  <pre className="rounded bg-slate-50 dark:bg-[#0D0A0B] p-2 text-[11px] font-mono text-emerald-700 dark:text-emerald-300 overflow-x-auto">
                    {pl.lastRunOutput}
                  </pre>
                )}
                {pl.lastError && (
                  <p className="text-xs text-red-700 dark:text-red-400">{pl.lastError}</p>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
